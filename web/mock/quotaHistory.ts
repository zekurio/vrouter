// Quota history shaped like real use: each window spends during working
// hours, holds still at night, jumps back to full at each reset, and ends at
// what the account reports now, so the forecast lines meet the cards.

import type { QuotaHistory, QuotaRun } from "../src/lib/poolForecast.ts";
import { roll, type MockAccount, type MockWindow } from "./accounts.ts";
import { hash, seeded, type Random } from "./random.ts";
import { activity, HOUR, MINUTE, weekdayFactor } from "./time.ts";

const STEP = 15 * MINUTE;

// How busy the instance was between two times, in activity hours.
function work(from: number, to: number) {
  let total = 0;
  for (
    let t = from;
    t < to;
    t = Math.min(to, Math.floor(t / HOUR) * HOUR + HOUR)
  )
    total +=
      (activity(t) *
        weekdayFactor(t) *
        (Math.min(to, Math.floor(t / HOUR) * HOUR + HOUR) - t)) /
      HOUR;
  return total;
}

// What a window spends per activity hour, in percent.
const rate = (w: MockWindow) => (w.seconds <= 5 * 3600 ? 18 : 1.1);

type Period = { start: number; end: number; spent: number; resetAt: number };

// The window's periods that overlap the span, oldest first. The current one
// ends now at the reported share.
function periods(w: MockWindow, from: number, now: number, random: Random) {
  const length = w.seconds * 1000;
  const found: Period[] = [];
  for (let end = w.resetAt - length; end > from; end -= length) {
    const start = end - length;
    const busy = work(start, end);
    const spent = Math.min(100, rate(w) * busy * random.between(0.6, 1.3));
    found.push({ start, end, spent, resetAt: end });
  }
  found.reverse();
  found.push({
    start: w.resetAt - length,
    end: now,
    spent: 100 - w.remaining,
    resetAt: w.resetAt,
  });
  return found;
}

// The share left at t within a period.
function valueAt(p: Period, t: number) {
  const whole = work(p.start, p.end);
  const share =
    whole > 0.01 ? work(p.start, t) / whole : (t - p.start) / (p.end - p.start);
  return Math.round((100 - p.spent * share) * 10) / 10;
}

// Adds a report, extending the last run when nothing changed.
function record(
  runs: QuotaRun[],
  t: number,
  remaining: number,
  resetAt: number,
) {
  const last = runs.at(-1);
  if (last?.remaining === remaining && last.resetAt === resetAt) {
    last.until = t;
    return;
  }
  runs.push({ since: t, until: t, remaining, resetAt });
}

function windowRuns(w: MockWindow, from: number, now: number, seed: string) {
  const random = seeded(hash(seed));
  const runs: QuotaRun[] = [];
  for (const p of periods(w, from, now, random)) {
    for (
      let t = Math.max(p.start, Math.ceil(from / STEP) * STEP);
      t < p.end;
      t += STEP
    )
      record(runs, t, valueAt(p, t), p.resetAt);
  }
  record(runs, now, w.remaining, w.resetAt);
  return runs;
}

const order = (h: QuotaHistory) => `${h.accountId}\u0000${h.window}`;

// The history of the named windows over the last days. Accounts that report
// no windows have none.
export function quotaHistory(
  accounts: readonly MockAccount[],
  windows: readonly string[],
  days: number,
  now: number,
): QuotaHistory[] {
  const from = now - days * 24 * HOUR;
  const history: QuotaHistory[] = [];
  for (const a of accounts) {
    if (a.disabled || a.signedOut) continue;
    roll(a.windows, now);
    for (const w of a.windows)
      if (windows.includes(w.id))
        history.push({
          accountId: a.id,
          window: w.id,
          runs: windowRuns(
            w,
            Math.max(from, a.createdAt),
            now,
            `${a.id}/${w.id}`,
          ),
        });
  }
  return history.toSorted((a, b) =>
    order(a) < order(b) ? -1 : order(a) > order(b) ? 1 : 0,
  );
}
