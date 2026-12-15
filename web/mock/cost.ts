// What a request adds to the usage totals, priced as the gateway prices it.

import type { RequestRecord } from "../src/lib/telemetry.ts";
import { priceOf } from "./fixtures/models.ts";

// Nanodollars by the kind of token billed. saved is what the cache reads
// would have added at the full input rate.
export type Cost = {
  input: number;
  read: number;
  write: number;
  output: number;
  saved: number;
};

// One finished request: its log record, when it finished, and its cost. The
// cost is null for a request without a usage report or without a price.
export type Traffic = { at: number; record: RequestRecord; cost: Cost | null };

const multiplier = { fast: 2, ultrafast: 6 } as const;

// Dollars per million tokens times tokens, in nanodollars.
const nanos = (tokens: number, perMillion: number) =>
  Math.round(tokens * perMillion * 1000);

export function priceRecord(record: RequestRecord): Cost | null {
  if (!record.usageKnown) return null;
  const price = priceOf(record.nativeModel || record.model);
  if (!price) return null;
  const scale = record.speed ? multiplier[record.speed] : 1;
  const read = Math.min(record.cachedTokens, record.inputTokens);
  const write = Math.min(
    record.cacheWriteTokens ?? 0,
    record.inputTokens - read,
  );
  return {
    input: nanos(record.inputTokens - read - write, price.input * scale),
    read: nanos(read, price.read * scale),
    write: nanos(write, price.write * scale),
    output: nanos(record.outputTokens, price.output * scale),
    saved: nanos(read, (price.input - price.read) * scale),
  };
}

export const costTotal = (c: Cost) => c.input + c.read + c.write + c.output;

export const traffic = (record: RequestRecord, at: number): Traffic => ({
  at,
  record,
  cost: priceRecord(record),
});
