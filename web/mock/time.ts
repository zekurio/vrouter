// Time constants and the reader's time zone arithmetic the usage report needs.

export const MINUTE = 60e3;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const WEEK = 7 * DAY;

export const iso = (ms: number) => new Date(ms).toISOString();

// How far a zone's wall clock is ahead of UTC at an instant.
export type Zone = (t: number) => number;

const zones = new Map<string, Zone>();
const QUARTER = 15 * MINUTE;

function offsetFor(format: Intl.DateTimeFormat, t: number) {
  const parts: Record<string, number> = {};
  for (const part of format.formatToParts(new Date(t)))
    if (part.type !== "literal") parts[part.type] = Number(part.value);
  const wall = Date.UTC(
    parts["year"] ?? 1970,
    (parts["month"] ?? 1) - 1,
    parts["day"] ?? 1,
    parts["hour"] ?? 0,
    parts["minute"] ?? 0,
    parts["second"] ?? 0,
  );
  return wall - Math.floor(t / 1000) * 1000;
}

// The zone a name gives. An unknown name reads as UTC, as the gateway reads
// it. Offsets change at most every quarter hour, so they are cached by that.
export function zone(name: string): Zone {
  const known = zones.get(name);
  if (known) return known;
  let format: Intl.DateTimeFormat;
  try {
    if (!name || name.length > 64) throw new RangeError("no zone");
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: name,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
  } catch {
    return () => 0;
  }
  const cache = new Map<number, number>();
  const offset: Zone = (t) => {
    const slot = Math.floor(t / QUARTER);
    let value = cache.get(slot);
    if (value === undefined) {
      value = offsetFor(format, slot * QUARTER);
      cache.set(slot, value);
    }
    return value;
  };
  zones.set(name, offset);
  return offset;
}

// The instant the local day of t started.
export function dayStart(t: number, offset: Zone) {
  const wall = Math.floor((t + offset(t)) / DAY) * DAY;
  return wall - offset(wall - offset(t));
}

// The instant the local hour of t started.
export function hourStart(t: number, offset: Zone) {
  const local = t + offset(t);
  return t - (((local % HOUR) + HOUR) % HOUR);
}

// How busy a typical hour of the day is, from 0 to 1, by UTC hour. The
// sample instance's users work European hours.
const hourly = [
  0.02, 0.01, 0.01, 0.01, 0.02, 0.05, 0.25, 0.55, 0.85, 1, 0.95, 0.9, 0.7, 0.85,
  0.95, 0.9, 0.8, 0.6, 0.4, 0.3, 0.25, 0.2, 0.08, 0.04,
];
export const activity = (t: number) => hourly[new Date(t).getUTCHours()] ?? 0;

// Weekends are quiet.
export function weekdayFactor(t: number) {
  const day = new Date(t).getUTCDay();
  return day === 0 || day === 6 ? 0.3 : 1;
}
