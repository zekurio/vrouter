package gateway

import (
	"context"
	"strings"
)

// Every counter is nonnegative and saturates, including when a provider sends
// implausibly large counts. SQLite's integer addition cannot overflow here.
func usageColumns() []string {
	return []string{"requests", "measured", "unpriced", "input_tokens", "output_tokens", "cached_tokens", "cost_input", "cost_read", "cost_write", "cost_output", "cost_saved"}
}

// usageCounts is what one request adds to its bucket, in usageColumns order.
// A request without a trustworthy usage report adds no tokens and no cost.
func usageCounts(r telemetryRecord, prices *usagePrices) []any {
	if !r.UsageKnown {
		return []any{1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0}
	}
	cost, priced := prices.price(r)
	unpriced := 1
	if priced {
		unpriced = 0
	}
	return []any{1, 1, unpriced, r.InputTokens, r.OutputTokens, min(r.CachedTokens, r.InputTokens), cost.input, cost.read, cost.write, cost.output, cost.saved}
}

func usageUpsert() string {
	return `INSERT INTO usage_buckets VALUES (?,?,?,?,?,?` + strings.Repeat(",?", len(usageColumns())) + `) ` + usageMerge()
}

// usageMerge adds a row to the bucket it lands in. The key's name follows its
// latest request, so a rename shows up.
func usageMerge() string {
	updates := make([]string, 0, len(usageColumns())+1)
	updates = append(updates, "key_name=excluded.key_name")
	for _, column := range usageColumns() {
		updates = append(updates, column+"=MIN("+column+"+excluded."+column+","+usageCounterCap+")")
	}
	return `ON CONFLICT(bucket,provider,model,key_id,speed) DO UPDATE SET ` + strings.Join(updates, ",")
}

type keyUsage struct{ requests, tokens int64 }

func (s *usageStore) keys(ctx context.Context) (map[string]keyUsage, error) {
	if err := s.flush(); err != nil {
		return nil, err
	}
	rows, err := s.reader.QueryContext(ctx, `SELECT key_id,requests,tokens FROM usage_keys`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := map[string]keyUsage{}
	for rows.Next() {
		var id string
		var counts keyUsage
		if err := rows.Scan(&id, &counts.requests, &counts.tokens); err != nil {
			return nil, err
		}
		result[id] = counts
	}
	return result, rows.Err()
}
