package gateway

import (
	"context"
	"database/sql"
	"maps"
	"math"
	"slices"
	"sync"
	"time"
)

// usagePastDays is how many whole days before today a report still reads from
// the database. It has to reach past usageHourlySpan.
const usagePastDays = 3

// usagePast keeps the sums of the days that are over, so a report reads only
// the last few days instead of every bucket since the first request. Requests
// count toward the bucket they finish in, so only repricing changes an
// earlier one.
type usagePast struct {
	mu sync.Mutex
	// Counts the repricings. Sums read before one are out of date after it.
	repriced int64
	// The sums for the time zone asked for last, and the count they were read
	// at. Never changed once here.
	fold *usageFold
	at   int64
}

func (p *usagePast) forget() {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.repriced++
	p.fold = nil
}

// load returns the sums kept for a time zone, or nil, and the count to store
// newer ones with. It has to run before the transaction that reads those.
func (p *usagePast) load(loc *time.Location) (*usageFold, int64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if p.fold == nil || p.at != p.repriced || p.fold.loc.String() != loc.String() {
		return nil, p.repriced
	}
	return p.fold, p.repriced
}

func (p *usagePast) store(fold *usageFold, at int64) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if at == p.repriced {
		p.fold, p.at = fold, at
	}
}

// foldUsage sums every bucket.
func (s *usageStore) foldUsage(ctx context.Context, tx *sql.Tx, loc *time.Location, past *usageFold, at int64) (*usageFold, error) {
	year, month, day := time.Now().In(loc).Date()
	until := time.Date(year, month, day-usagePastDays, 0, 0, 0, 0, loc).Unix()
	// A clock set back would leave buckets on both sides of the line.
	if past == nil || past.until > until {
		past = newUsageFold(loc)
	}
	if past.until < until {
		past = past.clone()
		if err := readUsageRows(ctx, tx, past, until); err != nil {
			return nil, err
		}
		s.past.store(past, at)
	}
	fold := past.clone()
	return fold, readUsageRows(ctx, tx, fold, math.MaxInt64)
}

// clone copies what adding later rows changes. The days so far are complete,
// so the copy shares their maps.
func (f *usageFold) clone() *usageFold {
	next := *f
	next.hourly = newUsageFold(f.loc).hourly
	next.tiers = make(map[string]map[string]int64, len(f.tiers))
	for tier, costs := range f.tiers {
		next.tiers[tier] = maps.Clone(costs)
	}
	next.providers, next.models, next.keys = cloneUsageGroups(f.providers), cloneUsageGroups(f.models), cloneUsageGroups(f.keys)
	next.days, next.hours = slices.Clone(f.days), slices.Clone(f.hours)
	return &next
}

func cloneUsageGroups(groups map[string]*usageGroupSum) map[string]*usageGroupSum {
	next := make(map[string]*usageGroupSum, len(groups))
	for id, group := range groups {
		sum := *group
		next[id] = &sum
	}
	return next
}
