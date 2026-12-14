// GET and PUT /api/model-settings.

import { fail, field, json, onlyKeys, type Handler } from "../http.ts";
import {
  applyChanges,
  readSettings,
  revision,
  type Change,
} from "../modelSettings.ts";

export const getModelSettings: Handler = (_req, state) =>
  json(200, readSettings(state));

// A missing string reads as empty. Undefined means the value is not a string.
function optionalText(value: unknown) {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value : undefined;
}

type Draft = Omit<Change, "enabled"> & { enabled: boolean | null };

// One change, or null when it does not decode.
function decodeChange(raw: unknown): Draft | null {
  if (!onlyKeys(raw, ["id", "provider", "enabled", "alias"])) return null;
  const id = optionalText(field(raw, "id"));
  const provider = optionalText(field(raw, "provider"));
  const alias = optionalText(field(raw, "alias"));
  const enabled = field(raw, "enabled") ?? null;
  if (id === undefined || provider === undefined || alias === undefined)
    return null;
  if (enabled !== null && typeof enabled !== "boolean") return null;
  return { id, provider, alias, enabled };
}

// The changes of a PUT body, or null when the body is not a valid list.
function decode(body: unknown): { revision: string; changes: Draft[] } | null {
  const models: unknown = field(body, "models");
  const rev = optionalText(field(body, "revision"));
  if (!onlyKeys(body, ["revision", "models"]) || rev === undefined) return null;
  if (!Array.isArray(models) || models.length === 0 || models.length > 1000)
    return null;
  const list: unknown[] = models;
  const changes = list.map((raw) => decodeChange(raw));
  if (changes.some((c) => c === null)) return null;
  return { revision: rev, changes: changes.filter((c) => c !== null) };
}

export const putModelSettings: Handler = (req, state) => {
  const input = req.invalid ? null : decode(req.body);
  if (!input) return fail(400, "Invalid model changes");
  if (input.revision !== revision(state.policy))
    return fail(409, "Model settings changed. Reload before saving.");
  const changes: Change[] = [];
  for (const c of input.changes) {
    if (c.enabled === null)
      return fail(
        400,
        `Unknown, duplicate, or incomplete model change: ${c.id}`,
      );
    changes.push({ ...c, enabled: c.enabled });
  }
  const next = applyChanges(state, changes);
  if (typeof next === "string") return fail(400, next);
  state.policy = next;
  return json(200, readSettings(state));
};
