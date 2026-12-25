package gateway

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite" // Registers the pure-Go SQLite driver.
)

const usageMetaSchema = `CREATE TABLE IF NOT EXISTS usage_meta (id INTEGER PRIMARY KEY CHECK(id=1), version INTEGER NOT NULL);`

// usage_buckets holds running totals for five minutes of one provider, model,
// key, and speed. Costs are nanodollars by the kind of token billed. Rows sit
// in key order, so the history reads oldest first without a sort.
// usage_requests is the bounded log behind the Requests view. quota_history
// holds each account's reported quota windows; see quota_history.go.
// price_catalog holds the last list prices read from models.dev; see
// price_catalog.go.
const usageSchema = `
CREATE TABLE IF NOT EXISTS usage_pending (id TEXT PRIMARY KEY, key_id TEXT NOT NULL, key_name TEXT NOT NULL, model TEXT NOT NULL, provider TEXT NOT NULL, started INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS usage_keys (key_id TEXT PRIMARY KEY, requests INTEGER NOT NULL, tokens INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS usage_buckets (
 bucket INTEGER NOT NULL, provider TEXT NOT NULL, model TEXT NOT NULL, key_id TEXT NOT NULL, speed TEXT NOT NULL,
 key_name TEXT NOT NULL,
 requests INTEGER NOT NULL, measured INTEGER NOT NULL, unpriced INTEGER NOT NULL,
 input_tokens INTEGER NOT NULL, output_tokens INTEGER NOT NULL, cached_tokens INTEGER NOT NULL,
 cost_input INTEGER NOT NULL, cost_read INTEGER NOT NULL, cost_write INTEGER NOT NULL, cost_output INTEGER NOT NULL, cost_saved INTEGER NOT NULL,
 PRIMARY KEY(bucket,provider,model,key_id,speed)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS usage_requests (id TEXT PRIMARY KEY, finished INTEGER NOT NULL, record TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS usage_requests_finished ON usage_requests(finished DESC);
CREATE TABLE IF NOT EXISTS quota_history (account_id TEXT NOT NULL, window_id TEXT NOT NULL, since INTEGER NOT NULL, until INTEGER NOT NULL, remaining REAL NOT NULL, reset_at INTEGER NOT NULL, PRIMARY KEY(account_id,window_id,since)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS quota_history_until ON quota_history(until);
CREATE TABLE IF NOT EXISTS price_catalog (id INTEGER PRIMARY KEY CHECK(id=1), source TEXT NOT NULL, etag TEXT NOT NULL, checked INTEGER NOT NULL, body TEXT NOT NULL);
`

const (
	usageVersion          = 4
	usageBucketSeconds    = int64(300)
	usageRequestRetention = 1000
	// usageRequestTrim drops the logged requests beyond the newest ones.
	usageRequestTrim = `DELETE FROM usage_requests WHERE id NOT IN (SELECT id FROM usage_requests ORDER BY finished DESC,id DESC LIMIT ?)`
	// Counters stop here instead of overflowing. It equals maxTokenCount.
	usageCounterCap = "4611686018427387904"
)

type usageStore struct {
	// db holds the one connection that writes. Reports read through reader,
	// so a long history cannot hold up a request.
	db, reader *sql.DB
	prices     *usagePrices
	statements usageStatements
	past       usagePast
	// logged counts the rows of the request log. Only the writer uses it.
	logged int
	jobs   chan usageJob
	// closing stops the writer, which closes stopped once the queue is empty.
	closing, stopped chan struct{}
}

func openUsageStore(dir string) (*usageStore, error) {
	path := filepath.Join(dir, "usage.sqlite")
	for _, suffix := range []string{"", "-wal", "-shm"} {
		if err := storeRefuseSymlink(path + suffix); err != nil {
			return nil, err
		}
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0o600) //nolint:gosec // fixed filename in the private data directory
	if err != nil {
		return nil, err
	}
	if err := errors.Join(f.Chmod(0o600), f.Close()); err != nil {
		return nil, err
	}
	abs, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	db, err := openUsageDB(abs, "synchronous(FULL)")
	if err != nil {
		return nil, err
	}
	reader, err := openUsageDB(abs, "query_only(1)")
	if err != nil {
		_ = db.Close()
		return nil, err
	}
	// Nobody reads usage while the dashboard is closed.
	reader.SetConnMaxIdleTime(time.Minute)
	s := &usageStore{db: db, reader: reader, prices: newUsagePrices(), jobs: make(chan usageJob, usageBatchMax), closing: make(chan struct{}), stopped: make(chan struct{})}
	if err := s.initialize(); err != nil {
		_ = errors.Join(reader.Close(), db.Close())
		return nil, err
	}
	go s.runWriter()
	return s, nil
}

func openUsageDB(path, pragma string) (*sql.DB, error) {
	dsn := url.URL{Scheme: "file", Path: path}
	options := url.Values{"_pragma": {"busy_timeout(5000)", pragma}}
	dsn.RawQuery = options.Encode()
	db, err := sql.Open("sqlite", dsn.String())
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(1)
	return db, nil
}

// flush waits until every request that finished before it is stored, so a
// report never misses one.
func (s *usageStore) flush() error { return s.wait(nil) }

// close stores what is still queued and closes the database.
func (s *usageStore) close() error {
	close(s.closing)
	<-s.stopped
	return errors.Join(s.reader.Close(), s.db.Close())
}

func (s *usageStore) initialize() error {
	ctx := context.Background()
	if _, err := s.db.ExecContext(ctx, `PRAGMA journal_mode=WAL;`); err != nil {
		return err
	}
	if err := s.migrate(ctx); err != nil {
		return err
	}
	if _, err := s.db.ExecContext(ctx, usageSchema); err != nil {
		return err
	}
	if err := s.prepare(ctx); err != nil {
		return err
	}
	return s.recoverPending(ctx)
}

// migrate brings an older database to the current schema in one transaction.
// Version 1 came from an unreleased build that kept less about each request,
// so its history cannot be carried over.
func (s *usageStore) migrate(ctx context.Context) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback() //nolint:errcheck // rollback after commit is harmless
	if _, err := tx.ExecContext(ctx, usageMetaSchema); err != nil {
		return err
	}
	var version int
	err = tx.QueryRowContext(ctx, `SELECT version FROM usage_meta WHERE id=1`).Scan(&version)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		_, err = tx.ExecContext(ctx, `INSERT INTO usage_meta (id,version) VALUES (1,0)`)
	case err != nil:
		return err
	case version == usageVersion:
		return nil
	case version == 2 || version == 3:
		err = usageUpgrade(ctx, tx)
	case version == 1:
		slog.Warn("usage history from an unreleased build was reset")
		_, err = tx.ExecContext(ctx, `DROP TABLE IF EXISTS usage_pending; DROP TABLE IF EXISTS usage_keys; DROP TABLE IF EXISTS usage_buckets; DROP TABLE IF EXISTS usage_errors; DROP TABLE IF EXISTS usage_requests;`)
	default:
		return errors.New("gateway: unsupported usage database version")
	}
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE usage_meta SET version=? WHERE id=1`, usageVersion); err != nil {
		return err
	}
	return tx.Commit()
}

// usageUpgrade merges history that version 2 split by gateway, and version 3
// by user and account owner, into one set of totals. Both kept the columns
// the current schema reads under the same names. Sign-in sessions moved out
// of the database with version 4.
func usageUpgrade(ctx context.Context, tx *sql.Tx) error {
	sums := make([]string, 0, len(usageColumns()))
	for _, column := range usageColumns() {
		sums = append(sums, "MIN(SUM("+column+"),"+usageCounterCap+")")
	}
	// The old indexes go first: they would keep their names on the renamed
	// tables and stop the new ones from being created.
	//nolint:gosec // every part is a fixed schema string
	script := `
DROP INDEX IF EXISTS usage_requests_user;
DROP INDEX IF EXISTS usage_requests_finished;
DROP TABLE IF EXISTS sessions;
ALTER TABLE usage_pending RENAME TO usage_pending_old;
ALTER TABLE usage_keys RENAME TO usage_keys_old;
ALTER TABLE usage_buckets RENAME TO usage_buckets_old;
ALTER TABLE usage_requests RENAME TO usage_requests_old;
` + usageSchema + `
INSERT INTO usage_pending SELECT id,key_id,key_name,model,provider,started FROM usage_pending_old;
INSERT INTO usage_keys SELECT key_id,MIN(SUM(requests),` + usageCounterCap + `),MIN(SUM(tokens),` + usageCounterCap + `) FROM usage_keys_old GROUP BY key_id;
INSERT INTO usage_buckets SELECT bucket,provider,model,key_id,speed,MAX(key_name),` + strings.Join(sums, ",") + ` FROM usage_buckets_old GROUP BY bucket,provider,model,key_id,speed;
INSERT INTO usage_requests SELECT id,finished,record FROM usage_requests_old;
DROP TABLE usage_pending_old;
DROP TABLE usage_keys_old;
DROP TABLE usage_buckets_old;
DROP TABLE usage_requests_old;
`
	if _, err := tx.ExecContext(ctx, script); err != nil {
		return err
	}
	// Each user had a log of their own, so the merged one can be too long.
	_, err := tx.ExecContext(ctx, usageRequestTrim, usageRequestRetention)
	return err
}

// A process that stops mid-response cannot claim success or known token usage.
func (s *usageStore) recoverPending(ctx context.Context) error {
	pending, err := s.pending(ctx)
	if err != nil {
		return err
	}
	jobs := make([]usageJob, 0, len(pending))
	for _, r := range pending {
		if err := validateTelemetryRecord(r); err != nil {
			return err
		}
		jobs = append(jobs, usageJob{write: func(b *usageBatch) error { return b.settle(r, false) }})
	}
	return s.apply(jobs)
}

func (s *usageStore) pending(ctx context.Context) ([]telemetryRecord, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id,key_id,key_name,model,provider,started FROM usage_pending`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var pending []telemetryRecord
	for rows.Next() {
		var r telemetryRecord
		var started int64
		if err := rows.Scan(&r.ID, &r.KeyID, &r.KeyName, &r.Model, &r.Provider, &started); err != nil {
			return nil, err
		}
		r.StartedAt = time.UnixMilli(started).UTC()
		r.Outcome = outcomeIncomplete
		r.Reason = reasonRestart
		pending = append(pending, r)
	}
	return pending, rows.Err()
}
