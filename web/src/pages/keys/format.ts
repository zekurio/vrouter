// What a key row says about a key: a status worth flagging, the date that
// matters most, and its usage.
import { keyState, type APIKey } from "../../lib/keys";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// An expiry closer than this is flagged, so the admin can extend it first.
const soon = 7 * DAY;

export const number = (n: number) => n.toLocaleString();
export const day = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
const moment = (value: string) =>
  new Date(value).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? "" : "s"}`;

function remaining(ms: number) {
  if (ms >= DAY) return `in ${plural(Math.floor(ms / DAY), "day")}`;
  if (ms >= HOUR) return `in ${plural(Math.floor(ms / HOUR), "hour")}`;
  return "within the hour";
}

export type Tone = "danger" | "amber";
export type Status = { text: string; tone: Tone };

// Null for a key that plainly works: active and not about to expire.
export function keyStatus(key: APIKey, now = Date.now()): Status | null {
  const state = keyState(key, now);
  if (state === "revoked") return { text: "Revoked", tone: "danger" };
  if (state === "expired") return { text: "Expired", tone: "amber" };
  if (key.expiresAt === undefined || key.expiresAt === "") return null;
  const left = new Date(key.expiresAt).getTime() - now;
  return left < soon
    ? { text: `Expires ${remaining(left)}`, tone: "amber" }
    : null;
}

// The one date worth showing beside the prefix: when it stopped working,
// when it will, or else when it was made.
export function keyDate(key: APIKey) {
  if (key.revokedAt !== undefined && key.revokedAt !== "")
    return `Revoked ${day(key.revokedAt)}`;
  if (key.expiresAt !== undefined && key.expiresAt !== "")
    return keyState(key) === "expired"
      ? `Expired ${moment(key.expiresAt)}`
      : `Expires ${moment(key.expiresAt)}`;
  return `Created ${day(key.createdAt)}`;
}
