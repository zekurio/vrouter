// The provider sign-in flow under /api/oauth. A dashboard on a loopback
// address gets the loopback flow; a hosted one gets Codex's device flow or
// Claude's pasted code, as the gateway picks. VROUTER_MOCK_HOSTED=1 picks the
// hosted flows on localhost too. Nothing reaches a provider: a pending
// sign-in connects after a few status polls, or when a callback is pasted.

import { newAccount } from "../fixtures/accounts.ts";
import {
  fail,
  field,
  header,
  json,
  text,
  type Handler,
  type MockRequest,
} from "../http.ts";
import type { MockState, OAuthSession } from "../state.ts";
import { MINUTE } from "../time.ts";

// Status polls before a sign-in the user would finish elsewhere connects.
const pollsToConnect = 3;

const authorizeUrl = {
  codex: "https://auth.openai.com/oauth/authorize",
  claude: "https://claude.ai/oauth/authorize",
} as const;
const loopback = {
  codex: "http://127.0.0.1:1455/auth/callback",
  claude: "http://localhost:54545/callback",
} as const;
const claudeCodeRedirect = "https://platform.claude.com/oauth/code/callback";
const deviceUrl = "https://auth.openai.com/codex/device";

function hosted(req: MockRequest) {
  if (process.env["VROUTER_MOCK_HOSTED"] === "1") return true;
  const host = header(req, "host")
    .replace(/:\d+$/u, "")
    .replaceAll(/^\[|\]$/gu, "");
  return !(host === "localhost" || host === "::1" || host.startsWith("127."));
}

function sweep(state: MockState, now: number) {
  for (const [id, s] of state.oauth)
    if (s.expires <= now) state.oauth.delete(id);
}

// The saved account a reconnect names, or the refusal.
function reconnectTarget(
  state: MockState,
  provider: "codex" | "claude",
  id: string,
) {
  const found = state.accounts.find(
    (a) => a.id === id && a.provider === provider,
  );
  return found
    ? null
    : fail(
        404,
        `Saved ${provider === "codex" ? "Codex" : "Claude"} registration not found`,
      );
}

function connection(id: string, s: OAuthSession) {
  const base = {
    id,
    provider: s.provider,
    flow: s.flow,
    expiresAt: new Date(s.expires).toISOString(),
  };
  if (s.flow === "device")
    return {
      ...base,
      url: deviceUrl,
      userCode: `${s.state.slice(0, 4)}-${s.state.slice(4, 9)}`.toUpperCase(),
    };
  const query = new URLSearchParams({
    client_id: "mock-client",
    response_type: "code",
    redirect_uri: s.redirectUri,
    scope:
      s.provider === "claude"
        ? "user:profile user:inference"
        : "openid profile email offline_access",
    state: s.state,
    code_challenge_method: "S256",
    code_challenge: "mock-challenge",
  });
  return {
    ...base,
    url: `${authorizeUrl[s.provider]}?${query.toString()}`,
    redirectUri: s.redirectUri,
  };
}

export const startOAuth: Handler = (req, state) => {
  const provider = req.params["provider"];
  if (provider !== "codex" && provider !== "claude")
    return fail(400, "Choose Codex or Claude");
  if (req.invalid) return fail(400, "Invalid sign-in request");
  const authMode = text(field(req.body, "authMode")).trim().toLowerCase();
  if (authMode && provider !== "codex")
    return fail(400, "This sign-in method is not supported for Claude");
  if (authMode && authMode !== "codex")
    return fail(400, "Unsupported sign-in method. Use Codex sign-in.");
  const now = Date.now();
  sweep(state, now);
  if (state.oauth.size >= 16)
    return fail(
      429,
      "Too many sign-in sessions. Cancel one or wait for expiry.",
    );
  const accountId = text(field(req.body, "accountId"));
  const refusal = accountId
    ? reconnectTarget(state, provider, accountId)
    : null;
  if (refusal) return refusal;
  const away = hosted(req);
  const flow = away ? (provider === "codex" ? "device" : "code") : "loopback";
  const session: OAuthSession = {
    provider,
    flow,
    state: state.random.token(43),
    redirectUri: flow === "code" ? claudeCodeRedirect : loopback[provider],
    expires: now + (flow === "device" ? 15 : 5) * MINUTE,
    accountId,
    polls: 0,
    submitted: false,
    completed: false,
    error: "",
  };
  const id = state.random.token(43);
  state.oauth.set(id, session);
  return json(200, connection(id, session));
};

// Saves the account a finished sign-in verified. A reconnect renews the
// account it names.
function complete(state: MockState, s: OAuthSession) {
  s.submitted = true;
  s.completed = true;
  const now = Date.now();
  const renewed = state.accounts.find((a) => a.id === s.accountId);
  if (renewed) {
    renewed.signedOut = false;
    delete renewed.quotaError;
    delete renewed.quotaRetryAt;
    if (renewed.windows.length === 0)
      renewed.windows = newAccount(s.provider, 0, now).windows;
    renewed.quotaUpdatedAt = now;
    return;
  }
  const added = state.added[s.provider] ?? 0;
  state.added[s.provider] = added + 1;
  state.accounts.push(newAccount(s.provider, added, now));
  state.accounts.sort((a, b) =>
    a.name < b.name ? -1 : a.name > b.name ? 1 : 0,
  );
}

function live(req: MockRequest, state: MockState) {
  const s = state.oauth.get(req.params["id"] ?? "");
  if (!s || s.expires <= Date.now()) {
    sweep(state, Date.now());
    return null;
  }
  return s;
}
const expired = () => fail(410, "Sign-in expired. Start a new connection.");

// The browser tab finishes a loopback sign-in, and the user approves a
// device code, after a few polls. Claude's pasted code needs the callback.
export const oauthStatus: Handler = (req, state) => {
  const s = live(req, state);
  if (!s) return expired();
  if (!s.completed && !s.error && s.flow !== "code") {
    s.polls += 1;
    if (s.polls >= pollsToConnect) complete(state, s);
  }
  const status = s.completed ? "connected" : s.error ? "error" : "pending";
  return json(200, { status, error: s.error });
};

// What a pasted Claude code says: "" when it reads as code#state.
function pastedCode(body: unknown) {
  const [code = "", given = "", extra] = text(field(body, "code"))
    .trim()
    .split("#");
  return code === "" ||
    given === "" ||
    extra !== undefined ||
    /\s/u.test(code + given)
    ? "Paste the complete authorization code from Claude, including # and the text after it"
    : "";
}

// What a pasted loopback address says: "" when it carries a code for this
// sign-in, otherwise the message of a refusal.
function pastedUrl(s: OAuthSession, body: unknown) {
  let url: URL;
  try {
    url = new URL(text(field(body, "redirectUrl")).trim());
  } catch {
    return "Callback address does not match this sign-in";
  }
  const expected = new URL(s.redirectUri);
  if (
    url.username !== "" ||
    url.hash !== "" ||
    url.origin !== expected.origin ||
    url.pathname !== expected.pathname
  )
    return "Callback address does not match this sign-in";
  const query = url.searchParams;
  if (query.getAll("state").length !== 1)
    return "Callback does not match this sign-in";
  if ((query.get("error") ?? "") !== "")
    return "Sign-in was not approved. Start again to grant access.";
  return (query.get("code") ?? "") === ""
    ? "Callback has no authorization result"
    : "";
}

const pasted = (s: OAuthSession, body: unknown) =>
  s.flow === "code" ? pastedCode(body) : pastedUrl(s, body);

export const oauthCallback: Handler = (req, state) => {
  if (req.invalid) return fail(400, "Enter the full callback URL");
  const s = live(req, state);
  if (!s) return expired();
  if (s.flow === "device")
    return fail(
      400,
      "Finish device sign-in with the provider. No callback is needed.",
    );
  if (s.submitted || s.completed)
    return fail(400, "Callback already submitted");
  const refusal = pasted(s, req.body);
  // A refused approval spends the sign-in, as the gateway's does.
  if (refusal.startsWith("Sign-in was not approved")) {
    s.submitted = true;
    s.error = refusal;
  }
  if (refusal) return fail(400, refusal);
  complete(state, s);
  return json(200, { status: "connected" });
};

export const cancelOAuth: Handler = (req, state) => {
  state.oauth.delete(req.params["id"] ?? "");
  return json(200, { status: "cancelled" });
};
