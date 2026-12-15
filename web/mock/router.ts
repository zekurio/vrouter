// The routes of the management API, as internal/gateway/server.go lists
// them, and the dispatch that admits only a signed-in dashboard.

import { fail, type Handler, type MockRequest, type Reply } from "./http.ts";
import { removeAccount, updateAccount, useReset } from "./routes/accounts.ts";
import { serveInference } from "./routes/inference.ts";
import { createKey, deleteKey, listKeys, patchKey } from "./routes/keys.ts";
import { getModelSettings, putModelSettings } from "./routes/models.ts";
import {
  cancelOAuth,
  oauthCallback,
  oauthStatus,
  startOAuth,
} from "./routes/oauth.ts";
import {
  authStatus,
  endSession,
  startSession,
  stateSnapshot,
} from "./routes/session.ts";
import { history, usage } from "./routes/usage.ts";
import type { MockState } from "./state.ts";

type Route = { method: string; pattern: string[]; handler: Handler };

const route = (spec: string, handler: Handler): Route => {
  const [method = "", path = ""] = spec.split(" ");
  return { method, pattern: path.split("/"), handler };
};

const open = [
  route("GET /api/auth", authStatus),
  route("POST /api/auth/session", startSession),
  route("DELETE /api/auth/session", endSession),
];

const management = [
  route("GET /api/state", stateSnapshot),
  route("GET /api/model-settings", getModelSettings),
  route("PUT /api/model-settings", putModelSettings),
  route("PATCH /api/accounts", updateAccount),
  route("DELETE /api/accounts", removeAccount),
  route("POST /api/accounts/{id}/resets", useReset),
  route("POST /api/oauth/{provider}", startOAuth),
  route("GET /api/oauth/sessions/{id}", oauthStatus),
  route("POST /api/oauth/sessions/{id}/callback", oauthCallback),
  route("DELETE /api/oauth/sessions/{id}", cancelOAuth),
  route("GET /api/keys", listKeys),
  route("POST /api/keys", createKey),
  route("PATCH /api/keys/{id}", patchKey),
  route("DELETE /api/keys/{id}", deleteKey),
  route("GET /api/usage", usage),
  route("GET /api/quota-history", history),
];

// The path values of a match, or null when the path does not match.
function match(pattern: string[], path: string) {
  const parts = path.split("/");
  if (parts.length !== pattern.length) return null;
  const params: Record<string, string> = {};
  for (const [i, part] of pattern.entries()) {
    const value = parts[i] ?? "";
    if (part.startsWith("{")) {
      if (!value) return null;
      params[part.slice(1, -1)] = decodeURIComponent(value);
    } else if (part !== value) return null;
  }
  return params;
}

// A route for the method and path. A HEAD matches a GET. Another method
// falls through to the catch-all, as in the gateway's mux.
function find(routes: Route[], req: MockRequest) {
  const method = req.method === "HEAD" ? "GET" : req.method;
  for (const r of routes) {
    const params = r.method === method ? match(r.pattern, req.path) : null;
    if (params) return { route: r, params };
  }
  return null;
}

const noStore = (reply: Reply): Reply => ({
  ...reply,
  headers: { "Cache-Control": "no-store", ...reply.headers },
});

export function dispatch(req: MockRequest, state: MockState): Reply {
  if (req.path.startsWith("/v1/")) return serveInference(req, state);
  for (const [routes, guarded] of [
    [open, false],
    [management, true],
  ] as const) {
    const found = find(routes, req);
    if (!found) continue;
    if (guarded && !state.signedIn)
      return noStore(fail(401, "Sign in with the vrouter admin key"));
    const reply = found.route.handler({ ...req, params: found.params }, state);
    return guarded ? noStore(reply) : reply;
  }
  return fail(404, "Unknown management endpoint");
}
