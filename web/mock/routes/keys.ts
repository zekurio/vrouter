// /api/keys: list, create, update and delete client API keys.

import type { APIKey } from "../../src/lib/keys.ts";
import type { MockKey } from "../fixtures/keys.ts";
import {
  fail,
  field,
  isObject,
  json,
  onlyKeys,
  type Handler,
} from "../http.ts";
import type { MockState } from "../state.ts";
import { iso } from "../time.ts";
import { keyUsage } from "../usage.ts";

const nameMax = 64;
const nameMessage = `Key names must be 1 to ${nameMax} characters`;
const formatMessage =
  "Expiry must be an RFC 3339 timestamp, or null for a key that never expires";
const pastMessage = "Expiry must be in the future";
const rfc3339 =
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/iu;

function view(key: MockKey, usage: ReturnType<typeof keyUsage>): APIKey {
  const used = usage.get(key.id);
  return {
    id: key.id,
    name: key.name,
    prefix: key.prefix,
    createdAt: iso(key.createdAt),
    ...(key.revokedAt === undefined ? {} : { revokedAt: iso(key.revokedAt) }),
    ...(key.expiresAt === undefined ? {} : { expiresAt: iso(key.expiresAt) }),
    usedRequests: used?.requests ?? 0,
    usedTokens: used?.tokens ?? 0,
  };
}

// An optional expiry: null when absent or null, undefined when unreadable.
function expiry(value: unknown): number | null | undefined {
  if (value === undefined || value === null) return null;
  if (typeof value !== "string" || !rfc3339.test(value)) return undefined;
  const time = Date.parse(value);
  return Number.isNaN(time) ? undefined : time;
}

const validName = (value: unknown) => {
  const name = typeof value === "string" ? value.trim() : "";
  return name !== "" && name.length <= nameMax ? name : null;
};

export const listKeys: Handler = (_req, state) => {
  const usage = keyUsage(state.traffic);
  const keys = state.keys
    .map((k) => view(k, usage))
    .toSorted(
      (a, b) =>
        a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
    );
  return json(200, { keys });
};

export const createKey: Handler = (req, state) => {
  if (req.invalid || !onlyKeys(req.body, ["name", "expiresAt"]))
    return fail(400, "Enter a key name and an optional expiry");
  const name = validName(field(req.body, "name"));
  if (name === null) return fail(400, nameMessage);
  const expiresAt = expiry(field(req.body, "expiresAt"));
  if (expiresAt === undefined) return fail(400, formatMessage);
  const now = Date.now();
  if (expiresAt !== null && expiresAt <= now) return fail(400, pastMessage);
  const secret = `vr_${state.random.token(43)}`;
  const key: MockKey = {
    id: state.random.token(22),
    name,
    prefix: secret.slice(0, 11),
    createdAt: now,
    ...(expiresAt === null ? {} : { expiresAt }),
    secret,
    weight: 0,
  };
  state.keys.push(key);
  return json(201, { key: view(key, new Map()), secret });
};

// Applies a validated update. Returns the message of a refusal, or "".
function patch(key: MockKey, body: Record<string, unknown>, now: number) {
  if (body["revoked"] === true) {
    key.revokedAt ??= now;
    return "";
  }
  if ("name" in body) {
    const name = validName(body["name"]);
    if (name === null) return nameMessage;
    key.name = name;
  }
  if (!("expiresAt" in body)) return "";
  const expiresAt = expiry(body["expiresAt"]);
  if (expiresAt === undefined) return formatMessage;
  // The dashboard resends the stored expiry, so only a change must lie ahead.
  if (expiresAt === (key.expiresAt ?? null)) return "";
  if (expiresAt !== null && expiresAt <= now) return pastMessage;
  if (expiresAt === null) delete key.expiresAt;
  else key.expiresAt = expiresAt;
  return "";
}

const findKey = (state: MockState, id: string | undefined) =>
  state.keys.find((k) => k.id === id);

export const patchKey: Handler = (req, state) => {
  const { body } = req;
  if (
    req.invalid ||
    !isObject(body) ||
    !onlyKeys(body, ["revoked", "name", "expiresAt"])
  )
    return fail(400, "Invalid key update");
  if (Object.keys(body).length === 0) return fail(400, "Nothing to update");
  if (body["revoked"] === false)
    return fail(400, "Revocation cannot be undone");
  if (body["revoked"] !== undefined && typeof body["revoked"] !== "boolean")
    return fail(400, "Invalid key update");
  const key = findKey(state, req.params["id"]);
  if (!key) return fail(404, "Key not found");
  const draft = structuredClone(key);
  const refusal = patch(draft, body, Date.now());
  if (refusal) return fail(400, refusal);
  Object.assign(key, draft);
  if (draft.expiresAt === undefined) delete key.expiresAt;
  return json(200, { key: view(key, keyUsage(state.traffic)) });
};

export const deleteKey: Handler = (req, state) => {
  const index = state.keys.findIndex((k) => k.id === req.params["id"]);
  if (index < 0) return fail(404, "Key not found");
  state.keys.splice(index, 1);
  return json(200, { ok: true });
};
