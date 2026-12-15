// PATCH and DELETE /api/accounts, and POST /api/accounts/{id}/resets.

import { spendReset } from "../accounts.ts";
import { fail, field, json, type Handler } from "../http.ts";
import type { MockState } from "../state.ts";

function changeAccount(remove: boolean): Handler {
  return (req, state) => {
    const id = field(req.body, "id");
    const enabled = field(req.body, "enabled");
    if (
      req.invalid ||
      typeof id !== "string" ||
      id === "" ||
      (!remove && typeof enabled !== "boolean")
    )
      return fail(
        400,
        remove
          ? "Choose an account to remove"
          : "Choose an account and its enabled state",
      );
    const index = state.accounts.findIndex((a) => a.id === id);
    const account = state.accounts[index];
    if (!account) return fail(404, "Could not update the saved account");
    if (remove) {
      state.accounts.splice(index, 1);
      return json(200, { id, status: "removed" });
    }
    account.disabled = enabled === false;
    return json(200, { id, enabled });
  };
}

export const updateAccount = changeAccount(false);
export const removeAccount = changeAccount(true);

const find = (state: MockState, id: string) =>
  state.accounts.find((a) => a.id === id);

// A reset takes the provider a moment to confirm.
export const useReset: Handler = (req, state) => {
  const grantId = field(req.body, "grantId") ?? "";
  if (req.invalid || typeof grantId !== "string")
    return fail(400, "Choose a reset to use");
  const account = find(state, req.params["id"] ?? "");
  if (!account) return fail(404, "Account not found");
  const refusal = spendReset(account, grantId, Date.now());
  if (refusal) return fail(refusal.status, refusal.error);
  return { ...json(200, { id: account.id, status: "reset" }), delay: 1200 };
};
