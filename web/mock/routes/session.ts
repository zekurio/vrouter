// Dashboard sign-in and the /api/state snapshot.

import { accountView } from "../accounts.ts";
import { fail, field, json, type Handler } from "../http.ts";
import { publicModels, warnings } from "../modelSettings.ts";

// The mock has no public URL, like a local instance.
export const authStatus: Handler = (_req, state) =>
  json(
    200,
    { publicUrl: "", signedIn: state.signedIn },
    { "Cache-Control": "no-store" },
  );

// Any key signs in except "wrong", which shows the refusal.
export const startSession: Handler = (req, state) => {
  const key = field(req.body, "key");
  if (req.invalid || typeof key !== "string" || key === "" || key === "wrong")
    return fail(401, "That admin key was not accepted.");
  state.signedIn = true;
  return json(200, { status: "signed in" });
};

export const endSession: Handler = (_req, state) => {
  state.signedIn = false;
  return json(200, { status: "signed out" });
};

export const stateSnapshot: Handler = (_req, state) => {
  const now = Date.now();
  return json(200, {
    observedAt: new Date(now).toISOString(),
    models: publicModels(state),
    accounts: state.accounts.map((a) => accountView(a, now)),
    warnings: warnings(state),
  });
};
