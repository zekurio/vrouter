// Wording the pool summary and its chart share.

import type { Basis, PoolForecast } from "../../../lib/poolForecast";
import { dayLabel } from "../../../lib/usage";

// A duration as its two largest units, such as "2d 7h" or "15m".
export function span(ms: number) {
  const minutes = Math.max(1, Math.ceil(ms / 60000));
  const parts: [number, string][] = [
    [Math.floor(minutes / 1440), "d"],
    [Math.floor(minutes / 60) % 24, "h"],
    [minutes % 60, "m"],
  ];
  return parts
    .filter(([n]) => n > 0)
    .slice(0, 2)
    .map(([n, unit]) => `${n}${unit}`)
    .join(" ");
}

// Percent of one account's allowance per hour.
export function rate(value: number) {
  if (value > 0 && value < 0.05) return "<0.1%/h";
  return `${value.toFixed(1)}%/h`;
}

export const burnLabel: Record<Basis, string> = {
  "3h": "Burn, last 3h",
  day: "Burn, last 24h",
  window: "Burn since reset",
};

// When the projected pool runs dry, if it does before the chart ends.
export function runsOut(f: PoolForecast) {
  if (f.empty === null) return `Not by ${dayLabel(f.to)}`;
  return f.empty > f.now ? `In ${span(f.empty - f.now)}` : "Now";
}
