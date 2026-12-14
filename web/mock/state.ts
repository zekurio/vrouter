// Everything the mock remembers until the dev server restarts.

import type { MockAccount } from "./accounts.ts";
import type { Traffic } from "./cost.ts";
import { sampleAccounts } from "./fixtures/accounts.ts";
import { sampleKeys, type MockKey } from "./fixtures/keys.ts";
import { sampleTraffic } from "./fixtures/traffic.ts";
import { seeded, type Random } from "./random.ts";

export type Alias = { name: string; alias: string };
// Model settings as the gateway stores them, by provider.
export type Policy = {
  excluded: Record<string, string[]>;
  aliases: Record<string, Alias[]>;
};

export type OAuthSession = {
  provider: "codex" | "claude";
  flow: "loopback" | "code" | "device";
  state: string;
  redirectUri: string;
  expires: number;
  // The account a reconnect renews.
  accountId: string;
  polls: number;
  submitted: boolean;
  completed: boolean;
  error: string;
};

export type MockState = {
  signedIn: boolean;
  accounts: MockAccount[];
  keys: MockKey[];
  policy: Policy;
  traffic: Traffic[];
  oauth: Map<string, OAuthSession>;
  // How many accounts each provider's sign-in has added.
  added: Record<string, number>;
  random: Random;
};

const samplePolicy = (): Policy => ({
  excluded: { codex: ["gpt-5-codex", "gpt-5.2"], claude: ["claude-*-4-*"] },
  aliases: {
    codex: [{ name: "gpt-6.1-codex", alias: "codex" }],
    claude: [
      { name: "claude-opus-5-5", alias: "opus" },
      { name: "claude-sonnet-5-5", alias: "sonnet" },
    ],
  },
});

// The public name of each aliased model.
export function aliasMap(policy: Policy) {
  return new Map(
    Object.values(policy.aliases)
      .flat()
      .map((a) => [a.name, a.alias]),
  );
}

// "empty" is a fresh instance; anything else is a busy one.
export function createState(mode: string, now = Date.now()): MockState {
  const base = {
    signedIn: true,
    oauth: new Map<string, OAuthSession>(),
    added: { codex: 0, claude: 0 },
    random: seeded(now),
  };
  if (mode === "empty")
    return {
      ...base,
      accounts: [],
      keys: [],
      policy: { excluded: {}, aliases: {} },
      traffic: [],
    };
  const accounts = sampleAccounts(now);
  const keys = sampleKeys(now);
  const policy = samplePolicy();
  return {
    ...base,
    accounts,
    keys,
    policy,
    traffic: sampleTraffic(accounts, keys, aliasMap(policy), now),
  };
}
