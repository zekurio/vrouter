// What the Accounts page reads off an account, apart from its quota windows.

import { providerLabel } from "../../lib/providers";
import { usePrivateLabel } from "../../ui/Private";
import type { Account, AccountReset } from "../../lib/types";

export function accountLabel(account: Account) {
  const email = account.email ?? "";
  return email || `${providerLabel(account.provider)} account`;
}

// The account lost its sign-in and can be renewed in place. An unavailable
// account that is not reconnectable used a sign-in vrouter no longer
// supports; its message says to add it again.
export const needsSignIn = (account: Account) =>
  account.status === "unavailable" && account.reconnectable === true;

// A window is used up, so requests skip the account until it resets.
export const outOfQuota = (account: Account) =>
  (account.windows ?? []).some((w) => w.remaining <= 0);

export const usableResets = (account: Account) =>
  (account.resets ?? []).filter((r) => r.usable && r.left > 0);

// Each kind's name at the start of a line and after a count, and what using
// one does.
export type ResetKind = { name: string; phrase: string; effect: string };
const credit: ResetKind = {
  name: "Usage reset",
  phrase: "usage reset",
  effect: "Resets the account's usage limits.",
};
const kinds: Partial<Record<string, ResetKind>> = {
  session: {
    name: "5-hour reset",
    phrase: "5-hour reset",
    effect: "Refills the 5-hour limit.",
  },
  weekly: {
    name: "Weekly reset",
    phrase: "weekly reset",
    effect: "Refills the weekly limits.",
  },
  fable: {
    name: "Fable reset",
    phrase: "Fable reset",
    effect:
      "Gives back the weekly usage spent on Fable models and refills the 5-hour limit.",
  },
  full: {
    name: "Full reset",
    phrase: "full reset",
    effect: "Refills the 5-hour and weekly limits.",
  },
  credit,
};
export const kindOf = (reset: AccountReset) => kinds[reset.kind] ?? credit;

// Which reset of an account: the Claude grant id, or the kind for Codex,
// whose resets share the empty id.
export const resetKey = (r: AccountReset) => `${r.id}|${r.kind}`;

// What a row asks the page to do with its account.
export type RowHandlers = {
  onRemove: (account: Account) => void;
  // Opens the reset dialog, on one reset's confirmation when start is set.
  onReset: (account: Account, start?: string) => void;
};

// The account's name for labels, toasts and tooltips: a stand-in such as
// "Codex account 2" while the address it holds is hidden.
export function useAccountName(
  account: () => Account,
  index: () => number,
): () => string {
  const privateLabel = usePrivateLabel();
  return () =>
    privateLabel(
      accountLabel(account()),
      `${providerLabel(account().provider)} account ${index() + 1}`,
    );
}
