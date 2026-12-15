// The pool chart's geometry: scales, line paths, time ticks and labels. Pure,
// so the chart's parts compute from the forecast and the measured width.

import {
  DAY,
  HOUR,
  type Point,
  type PoolForecast,
} from "../../../lib/poolForecast";
import { hourLabel } from "../../../lib/usage";

export const SIZE = { height: 168, left: 40, right: 10, top: 26, bottom: 24 };
// Rises smaller than this get no label.
const labelledGain = 1;

const weekday = (time: number) =>
  new Date(time).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
  });
export const moment = (time: number) =>
  new Date(time).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

export function chartScale(f: PoolForecast, width: number) {
  const inner = Math.max(width - SIZE.left - SIZE.right, 1);
  const plot = SIZE.height - SIZE.top - SIZE.bottom;
  const x = (t: number) => SIZE.left + ((t - f.from) / (f.to - f.from)) * inner;
  const y = (v: number) => SIZE.top + plot * (1 - v / f.top);
  return { x, y, inner, plot, width };
}
export type Scale = ReturnType<typeof chartScale>;

export const linePath = (points: Point[], s: Scale) =>
  points
    .map(
      (p, i) => `${i ? "L" : "M"}${s.x(p.t).toFixed(1)},${s.y(p.v).toFixed(1)}`,
    )
    .join("");
export function areaPath(points: Point[], s: Scale) {
  const first = points[0];
  if (!first || points.length < 2) return "";
  return `${linePath(points, s)}V${s.y(0)}H${s.x(first.t)}Z`;
}

type Ticks = { lines: number[]; labels: { t: number; text: string }[] };

// Day boundaries, with the days that fit labelled at noon.
function dayTicks(f: PoolForecast, perHour: number): Ticks {
  const ticks: Ticks = { lines: [], labels: [] };
  const every = Math.max(1, Math.ceil(64 / (perHour * 24)));
  const at = new Date(f.from);
  at.setHours(0, 0, 0, 0);
  while (at.getTime() <= f.to) {
    const start = at.getTime();
    if (start > f.from) ticks.lines.push(start);
    at.setHours(12);
    const noon = at.getTime();
    if (noon > f.from && noon < f.to && Math.round(start / DAY) % every === 0)
      ticks.labels.push({ t: noon, text: weekday(start) });
    at.setDate(at.getDate() + 1);
    at.setHours(0);
  }
  return ticks;
}

// Hours, as many as fit, for spans of two days or less.
function hourTicks(f: PoolForecast, perHour: number): Ticks {
  const ticks: Ticks = { lines: [], labels: [] };
  const every = [1, 2, 3, 6, 12].find((h) => h * perHour >= 60) ?? 24;
  const at = new Date(f.from);
  at.setMinutes(0, 0, 0);
  while (at.getTime() <= f.to) {
    const t = at.getTime();
    if (t > f.from && at.getHours() % every === 0) {
      ticks.lines.push(t);
      ticks.labels.push({ t, text: hourLabel(t) });
    }
    at.setHours(at.getHours() + 1);
  }
  return ticks;
}

export function timeTicks(f: PoolForecast, s: Scale) {
  const span = f.to - f.from;
  const perHour = (s.inner / span) * HOUR;
  return span > 2 * DAY ? dayTicks(f, perHour) : hourTicks(f, perHour);
}

// The +n% labels on rises that have room, away from the Now label.
export function jumpLabels(f: PoolForecast, s: Scale) {
  let last = -Infinity;
  return f.jumps.filter((j) => {
    const x = s.x(j.t);
    if (j.gain < labelledGain || j.t < f.from || j.t > f.to) return false;
    if (x - last < 34 || Math.abs(x - s.x(f.now)) < 24) return false;
    last = x;
    return true;
  });
}

// How far the keyboard moves the chart's cursor: an hour, or ten minutes on
// a chart of two days or less; a day or an hour with Shift or Page keys.
export function cursorSteps(f: PoolForecast) {
  const long = f.to - f.from > 2 * DAY;
  return { step: long ? HOUR : 10 * 60e3, large: long ? DAY : HOUR };
}
