package gateway

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"log/slog"
	"slices"
	"time"
)

const (
	// usageBatchMax bounds the requests one transaction accounts for.
	usageBatchMax = 256
	// usageSettleDelay is how long a finished request waits for others to
	// share its commit. A process killed within it finds the request pending
	// at the next start and records it as interrupted.
	usageSettleDelay = 20 * time.Millisecond
	// usageRequestSlack is how far the request log may outgrow its retention
	// before it is trimmed. Readers never see the extra rows.
	usageRequestSlack = 200
)

var errUsageClosed = errors.New("gateway: usage accounting is closed")

// usageJob is one write for the accounting writer. A job without a write only
// waits for the ones queued before it. done is nil when nobody waits; id then
// names the request in the log if the write fails.
type usageJob struct {
	write func(*usageBatch) error
	done  chan error
	id    string
}

// usageBatch is the transaction the jobs of one commit share.
type usageBatch struct {
	tx         *sql.Tx
	statements *usageStatements
	prices     *usagePrices
	logged     int
}

func (b *usageBatch) exec(statement *sql.Stmt, args ...any) (sql.Result, error) {
	return b.tx.StmtContext(context.Background(), statement).ExecContext(context.Background(), args...) //nolint:sqlclosecheck // the transaction closes it
}

// usageStatements are compiled once, since every request runs them.
type usageStatements struct {
	pend, count, unpend, bucket, tokens, log, trim *sql.Stmt
}

func (s *usageStore) prepare(ctx context.Context) error {
	for _, statement := range []struct {
		into  **sql.Stmt
		query string
	}{
		{&s.statements.pend, `INSERT INTO usage_pending VALUES (?,?,?,?,?,?)`},
		{&s.statements.count, `INSERT INTO usage_keys VALUES (?,1,0) ON CONFLICT(key_id) DO UPDATE SET requests=MIN(requests+1,` + usageCounterCap + `)`},
		{&s.statements.unpend, `DELETE FROM usage_pending WHERE id=?`},
		{&s.statements.bucket, usageUpsert()},
		{&s.statements.tokens, `UPDATE usage_keys SET tokens=MIN(tokens+?,` + usageCounterCap + `) WHERE key_id=?`},
		{&s.statements.log, `INSERT INTO usage_requests VALUES (?,?,?)`},
		{&s.statements.trim, usageRequestTrim},
	} {
		prepared, err := s.db.PrepareContext(ctx, statement.query) //nolint:sqlclosecheck // closed with the database
		if err != nil {
			return err
		}
		*statement.into = prepared
	}
	return s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM usage_requests`).Scan(&s.logged)
}

// runWriter commits accounting jobs until the store closes. Requests that
// arrive while a commit syncs to disk share the next one, so a busy gateway
// syncs once per batch rather than several times per request.
func (s *usageStore) runWriter() {
	defer close(s.stopped)
	batch := make([]usageJob, 0, usageBatchMax)
	for {
		select {
		case job := <-s.jobs:
			batch = s.gather(append(batch, job))
			s.commit(batch)
			clear(batch)
			batch = batch[:0]
		case <-s.closing:
			// Requests that finished before the store closed still count.
			for len(s.jobs) > 0 {
				s.commit([]usageJob{<-s.jobs})
			}
			return
		}
	}
}

// gather adds the jobs already queued. While nobody waits for the batch it
// allows usageSettleDelay for more.
func (s *usageStore) gather(batch []usageJob) []usageJob {
	waiting := batch[0].done != nil
	var delay <-chan time.Time
	for len(batch) < usageBatchMax {
		select {
		case job := <-s.jobs:
			batch, waiting = append(batch, job), waiting || job.done != nil
			continue
		default:
		}
		if waiting {
			return batch
		}
		if delay == nil {
			delay = time.After(usageSettleDelay)
		}
		select {
		case job := <-s.jobs:
			batch, waiting = append(batch, job), job.done != nil
		case <-delay:
			return batch
		case <-s.closing:
			return batch
		}
	}
	return batch
}

// commit applies a batch and answers whoever waits for it. When the batch
// fails, each job gets a transaction of its own, so one refused write cannot
// take the others with it.
func (s *usageStore) commit(batch []usageJob) {
	err := s.apply(batch)
	for i, job := range batch {
		jobErr := err
		if err != nil && len(batch) > 1 {
			jobErr = s.apply(batch[i : i+1])
		}
		if job.done != nil {
			job.done <- jobErr
		} else if jobErr != nil {
			slog.Error("request usage not saved", "request", job.id, "error", jobErr)
		}
	}
}

func (s *usageStore) apply(jobs []usageJob) error {
	if !slices.ContainsFunc(jobs, func(job usageJob) bool { return job.write != nil }) {
		return nil
	}
	tx, err := s.db.BeginTx(context.Background(), nil)
	if err != nil {
		return err
	}
	defer tx.Rollback() //nolint:errcheck // rollback after commit is harmless
	batch := &usageBatch{tx: tx, statements: &s.statements, prices: s.prices, logged: s.logged}
	for _, job := range jobs {
		if job.write == nil {
			continue
		}
		if err := job.write(batch); err != nil {
			return err
		}
	}
	if batch.logged > usageRequestRetention+usageRequestSlack {
		if _, err := batch.exec(s.statements.trim, usageRequestRetention); err != nil {
			return err
		}
		batch.logged = usageRequestRetention
	}
	if err := tx.Commit(); err != nil {
		return err
	}
	s.logged = batch.logged
	return nil
}

// enqueue hands a job to the writer. It blocks while the queue is full, so
// accounting that falls behind slows requests down instead of growing.
func (s *usageStore) enqueue(job usageJob) error {
	select {
	case <-s.closing:
		return errUsageClosed
	default:
	}
	select {
	case s.jobs <- job:
		return nil
	case <-s.closing:
		return errUsageClosed
	}
}

// wait enqueues a write and returns once it is durable. A nil write waits for
// everything queued so far.
func (s *usageStore) wait(write func(*usageBatch) error) error {
	job := usageJob{write: write, done: make(chan error, 1)}
	if err := s.enqueue(job); err != nil {
		return err
	}
	select {
	case err := <-job.done:
		return err
	case <-s.stopped:
	}
	select {
	case err := <-job.done:
		return err
	default:
		return errUsageClosed
	}
}

// begin records a request before it goes to a provider. The row stays until
// the request settles, so one the process did not live to finish is found at
// the next start.
func (s *usageStore) begin(r telemetryRecord) error {
	return s.wait(func(b *usageBatch) error {
		if _, err := b.exec(b.statements.pend, r.ID, r.KeyID, r.KeyName, r.Model, r.Provider, r.StartedAt.UnixMilli()); err != nil {
			return err
		}
		return b.count(r)
	})
}

// settle queues the outcome of a request that began. It does not wait for the
// commit.
func (s *usageStore) settle(r telemetryRecord, accepted bool) error {
	if err := validateTelemetryRecord(r); err != nil {
		return err
	}
	return s.enqueue(usageJob{id: r.ID, write: func(b *usageBatch) error { return b.settle(r, accepted) }})
}

// refuse queues the outcome of a request that never went to a provider.
func (s *usageStore) refuse(r telemetryRecord) error {
	if err := validateTelemetryRecord(r); err != nil {
		return err
	}
	return s.enqueue(usageJob{id: r.ID, write: func(b *usageBatch) error {
		if err := b.count(r); err != nil {
			return err
		}
		return b.account(r, false)
	}})
}

// count adds the request to its key.
func (b *usageBatch) count(r telemetryRecord) error {
	if r.KeyID == "" {
		return nil
	}
	_, err := b.exec(b.statements.count, r.KeyID)
	return err
}

// settle deletes the pending row in the same transaction as adding the
// totals. A repeated settlement cannot count twice.
func (b *usageBatch) settle(r telemetryRecord, accepted bool) error {
	result, err := b.exec(b.statements.unpend, r.ID)
	if err != nil {
		return err
	}
	if n, err := result.RowsAffected(); err != nil || n == 0 {
		return err
	}
	return b.account(r, accepted)
}

// account adds the request to the totals and the Requests view. The totals
// already hold what a request added when the log drops it.
func (b *usageBatch) account(r telemetryRecord, accepted bool) error {
	now := time.Now().UTC()
	bucket := []any{now.Unix() / usageBucketSeconds * usageBucketSeconds, r.Provider, r.Model, r.KeyID, r.Speed, r.KeyName}
	if _, err := b.exec(b.statements.bucket, append(bucket, usageCounts(r, b.prices)...)...); err != nil {
		return err
	}
	if accepted && r.KeyID != "" {
		if _, err := b.exec(b.statements.tokens, r.TotalTokens, r.KeyID); err != nil {
			return err
		}
	}
	raw, err := json.Marshal(r)
	if err != nil {
		return err
	}
	if _, err := b.exec(b.statements.log, r.ID, now.UnixMilli(), string(raw)); err != nil {
		return err
	}
	b.logged++
	return nil
}
