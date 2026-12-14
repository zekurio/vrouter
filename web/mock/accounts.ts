// Provider accounts as the mock keeps them, and the dashboard rows the
// gateway would build from them.

import type { Account, AccountReset } from "../src/lib/types.ts";
import { iso } from "./time.ts";

export type MockWindow = {
  id: string;
  label: string;
  seconds: number;
  remaining: number;
  resetAt: number;
};
export type MockReset = {
  id: string;
  kind: string;
  label?: string;
  left: number;
  expiresAt?: number;
  usable: boolean;
  note?: string;
};
export type MockAccount = {
  id: string;
  // The label, which is the email for Claude and the user's name for Codex.
  name: string;
  provider: "codex" | "claude";
  authMode: string;
  plan: string;
  email: string;
  createdAt: number;
  disabled: boolean;
  // The connection lost its credentials and needs a new sign-in.
  signedOut: boolean;
  windows: MockWindow[];
  // When a usage read last confirmed the windows.
  quotaUpdatedAt: number;
  quotaError?: string;
  quotaRetryAt?: number;
  resets: MockReset[];
  // Requests stopped reaching the account here, for the sample traffic.
  servedUntil?: number;
};

const signInAgain = "Sign in again to renew this connection.";

// Windows whose reset has passed start over full.
export function roll(windows: MockWindow[], now: number) {
  for (const w of windows) {
    if (w.resetAt > now) continue;
    const length = w.seconds * 1000;
    w.resetAt += Math.ceil((now - w.resetAt + 1) / length) * length;
    w.remaining = 100;
  }
}

// The window an account leads with: the weekly one, or the first.
export const headline = (windows: readonly MockWindow[]) =>
  windows.find((w) => w.id === "weekly") ?? windows[0];

// A held reset. A usable one counts at least one, since Claude offers a
// grant it counts as spent while a claim is unsettled.
const resetView = (r: MockReset): AccountReset => ({
  id: r.id,
  kind: r.kind,
  ...(r.label === undefined ? {} : { label: r.label }),
  left: r.usable ? Math.max(r.left, 1) : r.left,
  ...(r.expiresAt === undefined ? {} : { expiresAt: iso(r.expiresAt) }),
  usable: r.usable,
  ...(r.usable || r.note === undefined ? {} : { note: r.note }),
});

// The resets the account still holds. Spent and expired grants are left out.
function resetsView(a: MockAccount, now: number): AccountReset[] {
  return a.resets
    .filter(
      (r) =>
        (r.expiresAt === undefined || r.expiresAt > now) &&
        (r.left > 0 || r.usable),
    )
    .map((r) => resetView(r));
}

// The quota part of a row, as applyAccountQuota fills it in.
function quotaView(a: MockAccount, now: number): Partial<Account> {
  if (a.signedOut)
    // The usage read fails without credentials and nothing was read before.
    return {
      quotaError: "Provider usage unavailable. Refresh to retry.",
      quotaRetryAt: iso(now + 30e3),
    };
  roll(a.windows, now);
  const lead = headline(a.windows);
  const resets = resetsView(a, now);
  return {
    windows: a.windows.map((w) => ({
      id: w.id,
      label: w.label,
      remaining: w.remaining,
      resetAt: iso(w.resetAt),
      seconds: w.seconds,
    })),
    quotaUpdatedAt: iso(a.quotaUpdatedAt),
    ...(a.quotaError === undefined
      ? {}
      : {
          quotaError: a.quotaError,
          quotaRetryAt: iso(Math.max(a.quotaRetryAt ?? 0, now + 5e3)),
        }),
    ...(resets.length > 0 ? { resets } : {}),
    ...(lead ? { window: lead.label, remaining: lead.remaining } : {}),
  };
}

// The dashboard row of an account. Disabled accounts are not asked for
// their usage.
export function accountView(a: MockAccount, now: number): Account {
  const status = a.disabled
    ? "disabled"
    : a.signedOut
      ? "unavailable"
      : "connected";
  const row: Account = {
    id: a.id,
    name: a.name,
    provider: a.provider,
    authMode: a.authMode,
    status,
    plan: a.plan,
    remaining: null,
    window: "Allowance not reported",
    email: a.email,
    ...(status === "unavailable" ? { statusMessage: signInAgain } : {}),
    createdAt: iso(a.createdAt),
    reconnectable: true,
  };
  if (a.disabled) return row;
  return { ...row, ...quotaView(a, now) };
}

const everything = () => true;
const kindWindows: Record<string, (id: string) => boolean> = {
  credit: everything,
  session: (id) => id === "five-hour",
  weekly: (id) => id !== "five-hour" && id !== "fable",
  fable: (id) => id === "five-hour" || id === "fable",
  full: (id) => id !== "fable",
};

// Spends a reset and refills the windows it covers. Returns the status and
// message of a refusal, or null.
export function spendReset(
  a: MockAccount,
  grantId: string,
  now: number,
): { status: number; error: string } | null {
  const gone =
    "This account no longer holds that reset. Refresh and try again.";
  if (a.disabled)
    return { status: 409, error: "Enable the account before using a reset." };
  const reset = a.resets.find(
    (r) =>
      r.id === grantId &&
      r.left > 0 &&
      (r.expiresAt === undefined || r.expiresAt > now),
  );
  if (!reset) return { status: 409, error: gone };
  if (!reset.usable)
    return {
      status: 409,
      error: reset.note ?? "Claude does not offer this reset right now.",
    };
  reset.left -= 1;
  if (reset.left === 0) reset.usable = false;
  const covers = kindWindows[reset.kind] ?? everything;
  for (const w of a.windows) {
    if (!covers(w.id)) continue;
    w.remaining = 100;
    w.resetAt = now + w.seconds * 1000;
  }
  a.quotaUpdatedAt = now;
  return null;
}
