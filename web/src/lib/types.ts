// The management API's JSON shapes that several pages share. They mirror the
// Go handlers' types and are kept in sync by hand.

import type { Model } from "./models";

export type QuotaWindow = {
  id: string;
  label: string;
  remaining: number;
  resetAt?: string;
  // Window length. The pace needs it together with resetAt.
  seconds?: number;
};

// One kind of usage reset an account holds.
export type AccountReset = {
  // The Claude grant to redeem. Empty for Codex, which has one pool.
  id: string;
  kind: string;
  label?: string;
  left: number;
  expiresAt?: string;
  // The provider accepts the reset now. note says why not.
  usable: boolean;
  note?: string;
};

export type Account = {
  id: string;
  name: string;
  provider: string;
  status: string;
  plan: string;
  // Copied from the weekly window, or the first one. Null without windows.
  remaining: number | null;
  window: string;
  email?: string;
  statusMessage?: string;
  createdAt?: string;
  reconnectable?: boolean;
  authMode?: string;
  windows?: QuotaWindow[];
  quotaUpdatedAt?: string;
  quotaError?: string;
  // When vrouter next reads usage after quotaError.
  quotaRetryAt?: string;
  // The usage resets the account holds, usable or not.
  resets?: AccountReset[];
};

// What /api/state answers with.
export type State = {
  observedAt: string;
  models: Model[];
  accounts: Account[];
  warnings: string[];
};

// A provider sign-in in progress, from /api/oauth.
export type Connection = {
  id: string;
  provider: string;
  url: string;
  expiresAt: string;
  redirectUri?: string;
  flow: "loopback" | "code" | "device";
  userCode?: string;
};
