// The usage report, folded from the sample traffic the way the gateway folds
// its five-minute buckets: totals, groups, days and hours in the reader's
// time zone, and the newest requests.

import type { RequestRecord } from "../src/lib/telemetry.ts";
import type { Group, Period, Tally, UsageReport } from "../src/lib/usage.ts";
import { costTotal, type Cost, type Traffic } from "./cost.ts";
import { dayStart, HOUR, hourStart, zone } from "./time.ts";

export const retentionLimit = 1000;
// The hourly chart covers two days, plus a margin so the first hour is whole.
const hourlySpan = 50 * HOUR;
const BUCKET = 5 * 60e3;

type Sum = {
  requests: number;
  measured: number;
  unpriced: number;
  input: number;
  output: number;
  cached: number;
  cost: Cost;
};
const emptySum = (): Sum => ({
  requests: 0,
  measured: 0,
  unpriced: 0,
  input: 0,
  output: 0,
  cached: 0,
  cost: { input: 0, read: 0, write: 0, output: 0, saved: 0 },
});

function add(sum: Sum, t: Traffic) {
  const r = t.record;
  sum.requests += 1;
  if (!r.usageKnown) return;
  sum.measured += 1;
  if (!t.cost) sum.unpriced += 1;
  sum.input += r.inputTokens;
  sum.output += r.outputTokens;
  sum.cached += Math.min(r.cachedTokens, r.inputTokens);
  if (!t.cost) return;
  sum.cost.input += t.cost.input;
  sum.cost.read += t.cost.read;
  sum.cost.write += t.cost.write;
  sum.cost.output += t.cost.output;
  sum.cost.saved += t.cost.saved;
}

const dollars = (nanos: number) => nanos / 1e9;
const tally = (s: Sum) => ({
  requests: s.requests,
  measured: s.measured,
  unpriced: s.unpriced,
  cost: dollars(costTotal(s.cost)),
  tokens: s.input + s.output,
});

type GroupSum = Sum & { name: string; provider: string };
type PeriodSum = Sum & { start: number; byProvider: Map<string, number> };

function groupFor(
  groups: Map<string, GroupSum>,
  id: string,
  name: string,
  provider: string,
) {
  let group = groups.get(id);
  if (!group) {
    group = { ...emptySum(), name, provider };
    groups.set(id, group);
  }
  group.name = name;
  if (!group.provider) group.provider = provider;
  return group;
}

const keyLabel = (r: RequestRecord) =>
  r.keyName || (r.keyId ? "Unnamed key" : "Server key");

const groupView = (g: GroupSum): Group => ({
  ...tally(g),
  name: g.name,
  provider: g.provider,
});

function ranked(groups: Map<string, GroupSum>): Group[] {
  return [...groups.values()]
    .map((g) => groupView(g))
    .toSorted(
      (a, b) =>
        b.cost - a.cost ||
        b.tokens - a.tokens ||
        b.requests - a.requests ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
    );
}

function periodFor(periods: PeriodSum[], start: number) {
  let last = periods.at(-1);
  if (last?.start !== start) {
    last = { ...emptySum(), start, byProvider: new Map() };
    periods.push(last);
  }
  return last;
}

function count(period: PeriodSum, t: Traffic) {
  add(period, t);
  const cost = t.cost ? costTotal(t.cost) : 0;
  const { provider } = t.record;
  if (provider && cost > 0)
    period.byProvider.set(
      provider,
      (period.byProvider.get(provider) ?? 0) + cost,
    );
}

const periods = (sums: PeriodSum[]): Period[] =>
  sums.map((p) => ({
    ...tally(p),
    start: p.start,
    byProvider: Object.fromEntries(
      [...p.byProvider].map(([name, nanos]) => [name, dollars(nanos)]),
    ),
  }));

type Fold = {
  total: Sum;
  tiers: Record<"standard" | "fast" | "ultrafast", Map<string, number>>;
  providers: Map<string, GroupSum>;
  models: Map<string, GroupSum>;
  keys: Map<string, GroupSum>;
  days: PeriodSum[];
  hours: PeriodSum[];
};

function fold(
  t: Traffic,
  f: Fold,
  offset: ReturnType<typeof zone>,
  hourly: number,
) {
  const r = t.record;
  // The gateway counts a request in the bucket it finished in.
  const bucket = Math.floor(t.at / BUCKET) * BUCKET;
  add(f.total, t);
  const cost = t.cost ? costTotal(t.cost) : 0;
  if (r.provider) {
    add(groupFor(f.providers, r.provider, r.provider, r.provider), t);
    const tier = f.tiers[r.speed ?? "standard"];
    if (cost > 0) tier.set(r.provider, (tier.get(r.provider) ?? 0) + cost);
  }
  const model = r.model || "Unknown model";
  add(groupFor(f.models, model, model, r.provider), t);
  add(groupFor(f.keys, r.keyId, keyLabel(r), ""), t);
  count(periodFor(f.days, dayStart(bucket, offset)), t);
  if (bucket >= hourly) count(periodFor(f.hours, hourStart(bucket, offset)), t);
}

const costs = (nanos: Map<string, number>) =>
  Object.fromEntries([...nanos].map(([name, value]) => [name, dollars(value)]));

// The report for a reader in the named zone. Traffic is oldest first.
export function usageReport(
  all: readonly Traffic[],
  tz: string,
  now: number,
): UsageReport {
  const offset = zone(tz);
  const f: Fold = {
    total: emptySum(),
    tiers: { standard: new Map(), fast: new Map(), ultrafast: new Map() },
    providers: new Map(),
    models: new Map(),
    keys: new Map(),
    days: [],
    hours: [],
  };
  const hourly = now - hourlySpan;
  for (const t of all) fold(t, f, offset, hourly);
  const first = all[0];
  const total: Tally = {
    ...tally(f.total),
    byType: {
      input: dollars(f.total.cost.input),
      read: dollars(f.total.cost.read),
      write: dollars(f.total.cost.write),
      output: dollars(f.total.cost.output),
    },
    byTier: {
      standard: costs(f.tiers.standard),
      fast: costs(f.tiers.fast),
      ultrafast: costs(f.tiers.ultrafast),
    },
    saved: dollars(f.total.cost.saved),
    uncached: f.total.input - f.total.cached,
    cached: f.total.cached,
    output: f.total.output,
  };
  return {
    total,
    providers: ranked(f.providers),
    models: ranked(f.models),
    keys: ranked(f.keys),
    days: periods(f.days),
    hours: periods(f.hours),
    first: first ? Math.floor(first.at / BUCKET) * BUCKET : 0,
    requests: all
      .slice(-retentionLimit)
      .toReversed()
      .map((t) => t.record),
    retentionLimit,
  };
}

// Requests and tokens each key has used, as /api/keys reports them. Tokens
// count only requests a provider answered with a usage report.
export function keyUsage(all: readonly Traffic[]) {
  const usage = new Map<string, { requests: number; tokens: number }>();
  for (const { record: r } of all) {
    const used = usage.get(r.keyId) ?? { requests: 0, tokens: 0 };
    used.requests += 1;
    const accepted =
      r.provider !== "" && r.status >= 200 && r.status < 300 && r.usageKnown;
    if (accepted) used.tokens += r.totalTokens;
    usage.set(r.keyId, used);
  }
  return usage;
}
