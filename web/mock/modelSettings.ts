// Model settings: which catalog models are enabled and under what alias,
// with the revision check that keeps two editors from overwriting each other.

import { createHash } from "node:crypto";
import type { ManagedModel, Model, ModelSettings } from "../src/lib/models.ts";
import { catalog } from "./fixtures/models.ts";
import type { Alias, MockState, Policy } from "./state.ts";

const providers = ["codex", "claude"] as const;
const byId = (a: { id: string }, b: { id: string }) =>
  a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

// The native models of the usable accounts. An account that lost its sign-in
// cannot load its catalog.
export function rawModels(state: MockState): Model[] {
  return providers
    .filter((p) =>
      state.accounts.some(
        (a) => a.provider === p && !a.disabled && !a.signedOut,
      ),
    )
    .flatMap((p) => catalog(p))
    .toSorted(byId);
}

export function warnings(state: MockState) {
  const failed = state.accounts.some((a) => !a.disabled && a.signedOut);
  return failed
    ? [
        "Some provider model catalogs could not be loaded. Reconnect expired accounts or refresh to retry.",
      ]
    : [];
}

function wildcard(pattern: string, id: string) {
  const quoted = pattern
    .trim()
    .toLowerCase()
    .replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`)
    .replaceAll(String.raw`\*`, ".*");
  return new RegExp(`^${quoted}$`, "u").test(id.toLowerCase());
}

function excluded(policy: Policy, provider: string, id: string) {
  const patterns = (policy.excluded[provider] ?? []).filter((p) =>
    wildcard(p, id),
  );
  return {
    blocked: patterns.length > 0,
    wild: patterns.some((p) => p.includes("*")),
  };
}

const aliasOf = (policy: Policy, provider: string, id: string) =>
  (policy.aliases[provider] ?? []).findLast((a) => a.name === id)?.alias ?? "";

const renamed = (m: Model, id: string): Model => ({ ...m, id });

// The models requests can use: enabled ones, under their alias.
export function publicModels(state: MockState): Model[] {
  return rawModels(state)
    .filter((m) => !excluded(state.policy, m.provider, m.id).blocked)
    .map((m) => renamed(m, aliasOf(state.policy, m.provider, m.id) || m.id));
}

export function revision(policy: Policy) {
  return createHash("sha256").update(JSON.stringify(policy)).digest("hex");
}

function managed(policy: Policy, m: Model): ManagedModel {
  const { blocked, wild } = excluded(policy, m.provider, m.id);
  return {
    ...m,
    enabled: !blocked,
    alias: aliasOf(policy, m.provider, m.id),
    ...(wild ? { readOnly: "Excluded by a wildcard policy" } : {}),
  };
}

// Every catalog model, plus the excluded and aliased ids no account
// advertises, which stay editable.
export function readSettings(state: MockState): ModelSettings {
  const { policy } = state;
  const rows = new Map<string, Model>();
  for (const m of rawModels(state)) rows.set(`${m.provider}\u0000${m.id}`, m);
  for (const provider of providers) {
    const ids = [
      ...(policy.excluded[provider] ?? []),
      ...(policy.aliases[provider] ?? []).map((a) => a.name),
    ];
    for (const id of ids) {
      const key = `${provider}\u0000${id}`;
      if (!rows.has(key)) rows.set(key, { id, name: id, provider, context: 0 });
    }
  }
  const models = [...rows]
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, m]) => managed(policy, m));
  return { models, revision: revision(policy) };
}

export type Change = {
  id: string;
  provider: string;
  enabled: boolean;
  alias: string;
};

const aliasPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/u;

// Replaces a model's exclusion and alias in the policy.
function setModel(policy: Policy, row: ManagedModel) {
  const { provider } = row;
  const same = (id: string) => id.toLowerCase() === row.id.toLowerCase();
  policy.excluded[provider] = [
    ...(policy.excluded[provider] ?? []).filter((id) => !same(id)),
    ...(row.enabled ? [] : [row.id]),
  ];
  const aliases: Alias[] = (policy.aliases[provider] ?? []).filter(
    (a) => !same(a.name),
  );
  if (row.alias) aliases.push({ name: row.id, alias: row.alias });
  policy.aliases[provider] = aliases;
}

// An alias must never shadow another model or alias.
function aliasConflict(rows: ManagedModel[]) {
  const owners = new Map(rows.map((m) => [m.id.toLowerCase(), m.id]));
  for (const m of rows) {
    if (!m.alias) continue;
    const owner = owners.get(m.alias.toLowerCase());
    if (owner !== undefined && owner !== m.id)
      return `Alias ${JSON.stringify(m.alias)} conflicts with another model ID or alias.`;
    owners.set(m.alias.toLowerCase(), m.id);
  }
  return "";
}

// Applies changes to a copy of the policy. Returns the new policy, or the
// message of a refusal.
export function applyChanges(
  state: MockState,
  changes: Change[],
): Policy | string {
  const settings = readSettings(state);
  const next: Policy = structuredClone(state.policy);
  const rows = settings.models;
  const seen = new Set<string>();
  for (const change of changes) {
    const key = `${change.provider}\u0000${change.id}`;
    const row = rows.find(
      (m) => m.provider === change.provider && m.id === change.id,
    );
    if (!row || seen.has(key))
      return `Unknown, duplicate, or incomplete model change: ${change.id}`;
    seen.add(key);
    if (row.readOnly !== undefined) return `${row.id}: ${row.readOnly}`;
    let alias = change.alias.trim();
    if (alias === row.id) alias = "";
    if (alias && !aliasPattern.test(alias))
      return "Aliases must start with a letter or number, use letters, numbers, dots, dashes or underscores, and be at most 128 characters.";
    row.enabled = change.enabled;
    row.alias = alias;
    setModel(next, row);
  }
  return aliasConflict(rows) || next;
}
