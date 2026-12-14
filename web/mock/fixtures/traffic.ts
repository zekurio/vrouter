// About 45 days of requests: busier on weekdays and in working hours,
// growing over time, with a couple of quiet days.

import type { MockAccount } from "../accounts.ts";
import { traffic, type Traffic } from "../cost.ts";
import { seeded, type Random } from "../random.ts";
import { activity, DAY, HOUR, weekdayFactor } from "../time.ts";
import type { MockKey } from "./keys.ts";
import { catalog } from "./models.ts";
import {
  failed,
  incomplete,
  success,
  unknownModel,
  type Route,
} from "./records.ts";

const days = 45;
// Days back from today with almost no traffic.
const quietDays = new Set([17, 31]);

// Native models by share of requests, and the alias clients call them by.
const models: (readonly [string, number])[] = [
  ["claude-opus-5-5", 30],
  ["claude-sonnet-5-5", 24],
  ["claude-fable-5-2", 8],
  ["claude-haiku-5-5", 6],
  ["claude-opus-5-1", 2],
  ["gpt-6-codex", 14],
  ["gpt-6.1-codex", 4],
  ["gpt-6-codex-mini", 6],
  ["gpt-6.1", 5],
  ["gpt-6", 3],
  ["gpt-5.5-codex", 2],
];

const released = new Map(
  [...catalog("codex"), ...catalog("claude")].map((m) => [
    m.id,
    { provider: m.provider, created: (m.created ?? 0) * 1000 },
  ]),
);

type Context = {
  random: Random;
  accounts: MockAccount[];
  keys: MockKey[];
  aliases: Map<string, string>;
};

const live = (from: number, until: number | undefined, at: number) =>
  from <= at && (until === undefined || until > at);

// Who would have served a request at a time, or null when nobody could.
function route(ctx: Context, at: number): Route | null {
  const { random } = ctx;
  const keys = ctx.keys.filter(
    (k) => k.weight > 0 && live(k.createdAt, k.revokedAt ?? k.expiresAt, at),
  );
  const nativeModel = random.weighted(models);
  const model = released.get(nativeModel);
  if (keys.length === 0 || !model || model.created > at) return null;
  const pool = ctx.accounts.filter(
    (a) =>
      a.provider === model.provider && live(a.createdAt, a.servedUntil, at),
  );
  if (pool.length === 0) return null;
  const key = random.weighted(keys.map((k) => [k, k.weight] as const));
  const account = random.pick(pool);
  return {
    id: random.token(22),
    startedAt: at,
    keyId: key.id,
    keyName: key.name,
    model: ctx.aliases.get(nativeModel) ?? nativeModel,
    nativeModel,
    provider: model.provider,
    accountId: account.id,
    accountName: account.email || account.name,
  };
}

function request(ctx: Context, at: number): Traffic | null {
  const served = route(ctx, at);
  if (!served) return null;
  const roll = ctx.random.next();
  const record =
    roll < 0.035
      ? failed(ctx.random, served)
      : roll < 0.04
        ? unknownModel(ctx.random, served)
        : roll < 0.065
          ? incomplete(ctx.random, served)
          : success(ctx.random, served);
  const finished = at + record.durationMs;
  return { ...traffic(record, finished), at: finished };
}

// Requests in one hour.
function hour(ctx: Context, start: number, daysBack: number) {
  const growth = 260 + ((days - daysBack) / days) * 820;
  const quiet = quietDays.has(daysBack) ? 0.06 : 1;
  const expected =
    (growth * weekdayFactor(start) * quiet * activity(start)) / 11.5;
  const count = Math.round(expected * ctx.random.between(0.75, 1.25));
  const found: Traffic[] = [];
  for (let i = 0; i < count; i++) {
    const made = request(ctx, start + ctx.random.next() * HOUR);
    if (made) found.push(made);
  }
  return found;
}

// The sample traffic up to now, oldest first.
export function sampleTraffic(
  accounts: MockAccount[],
  keys: MockKey[],
  aliases: Map<string, string>,
  now: number,
): Traffic[] {
  const ctx: Context = { random: seeded(23), accounts, keys, aliases };
  const today = Math.floor(now / DAY) * DAY;
  const all: Traffic[] = [];
  for (let back = days - 1; back >= 0; back--)
    for (let h = 0; h < 24; h++) {
      const start = today - back * DAY + h * HOUR;
      if (start <= now) all.push(...hour(ctx, start, back));
    }
  return all.filter((t) => t.at <= now).toSorted((a, b) => a.at - b.at);
}
