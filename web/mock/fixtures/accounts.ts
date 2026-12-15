// The sample accounts: a Codex pool and a Claude pool, both of subscription
// sign-ins, in every state the accounts page draws.

import type { MockAccount, MockReset, MockWindow } from "../accounts.ts";
import { seeded } from "../random.ts";
import { DAY, HOUR, MINUTE, WEEK } from "../time.ts";

const FIVE_HOURS = 5 * HOUR;

type Spec = {
  name: string;
  email: string;
  plan: string;
  age: number;
  // Remaining share and time to reset of each window, by window id.
  windows?: Record<string, readonly [number, number]>;
  resets?: MockReset[];
  disabled?: boolean;
  signedOut?: boolean;
  stale?: boolean;
  servedUntil?: number;
};

const windowMeta: Record<string, { label: string; length: number }> = {
  "five-hour": { label: "5-hour window", length: FIVE_HOURS },
  weekly: { label: "Weekly window", length: WEEK },
  opus: { label: "Opus weekly", length: WEEK },
  sonnet: { label: "Sonnet weekly", length: WEEK },
  fable: { label: "Fable weekly", length: WEEK },
};

function windows(spec: Spec["windows"], now: number): MockWindow[] {
  return Object.entries(spec ?? {}).map(([id, [remaining, resetIn]]) => {
    const meta = windowMeta[id] ?? { label: id, length: WEEK };
    return {
      id,
      label: meta.label,
      seconds: meta.length / 1000,
      remaining,
      resetAt: now + resetIn,
    };
  });
}

function account(
  provider: MockAccount["provider"],
  spec: Spec,
  now: number,
  id: string,
): MockAccount {
  return {
    id,
    name: provider === "claude" ? spec.email : spec.name,
    provider,
    authMode: provider === "claude" ? "oauth" : "codex",
    plan: spec.plan,
    email: spec.email,
    createdAt: now - spec.age,
    disabled: spec.disabled ?? false,
    signedOut: spec.signedOut ?? false,
    windows: windows(spec.windows, now),
    quotaUpdatedAt: now - (spec.stale === true ? 22 * MINUTE : 40e3),
    ...(spec.stale === true
      ? {
          quotaError:
            "The provider is rate limiting usage requests (HTTP 429).",
          quotaRetryAt: now + 3 * MINUTE,
        }
      : {}),
    resets: spec.resets ?? [],
    ...(spec.servedUntil === undefined
      ? {}
      : { servedUntil: now - spec.servedUntil }),
  };
}

const codexSpecs: Spec[] = [
  {
    name: "Avery Lin",
    email: "avery.lin@example.com",
    plan: "Pro 200",
    age: 58 * DAY,
    windows: {
      "five-hour": [64, 2 * HOUR + 10 * MINUTE],
      weekly: [71, 3 * DAY + 4 * HOUR],
    },
    resets: [{ id: "", kind: "credit", left: 2, usable: true }],
  },
  {
    name: "Jordan Pike",
    email: "jordan.pike@example.com",
    plan: "Plus",
    age: 41 * DAY,
    windows: {
      "five-hour": [4, HOUR + 25 * MINUTE],
      weekly: [9, DAY + 6 * HOUR],
    },
  },
  {
    name: "Sam Okafor",
    email: "sam.okafor@example.com",
    plan: "Plus",
    age: 33 * DAY,
    windows: {
      "five-hour": [0, 38 * MINUTE],
      weekly: [0, 2 * HOUR + 15 * MINUTE],
    },
    resets: [{ id: "", kind: "credit", left: 1, usable: true }],
  },
  {
    name: "Riley Chen",
    email: "riley.chen@example.com",
    plan: "Team",
    age: 90 * DAY,
    // Shown once the account is enabled again.
    windows: {
      "five-hour": [100, 5 * HOUR],
      weekly: [88, 4 * DAY + 11 * HOUR],
    },
    disabled: true,
    servedUntil: 9 * DAY,
  },
];

function claudeSpecs(now: number): Spec[] {
  return [
    {
      name: "",
      email: "morgan.reyes@example.com",
      plan: "Ultra",
      age: 52 * DAY,
      windows: {
        "five-hour": [82, 4 * HOUR],
        weekly: [58, 2 * DAY + 7 * HOUR],
        sonnet: [74, 2 * DAY + 7 * HOUR],
        fable: [41, 2 * DAY + 7 * HOUR],
      },
    },
    {
      name: "",
      email: "dev-team@example.com",
      plan: "Max",
      age: 47 * DAY,
      windows: {
        "five-hour": [33, HOUR + 50 * MINUTE],
        weekly: [47, 5 * DAY + 2 * HOUR],
        fable: [63, 5 * DAY + 2 * HOUR],
      },
      resets: [
        { id: "grant_s1", kind: "session", left: 1, usable: true },
        {
          id: "grant_w1",
          kind: "weekly",
          left: 1,
          usable: false,
          note: "Usable once the account reaches a limit it refills.",
        },
        {
          id: "grant_f1",
          kind: "fable",
          label: "Fable launch week",
          left: 1,
          usable: true,
          expiresAt: now + 2 * DAY + 5 * HOUR,
        },
      ],
    },
    {
      name: "",
      email: "casey.north@example.com",
      plan: "Pro",
      age: 64 * DAY,
      signedOut: true,
      servedUntil: 3 * DAY,
    },
    {
      name: "",
      email: "taylor.brook@example.com",
      plan: "Max",
      age: 21 * DAY,
      windows: {
        "five-hour": [51, 3 * HOUR + 5 * MINUTE],
        weekly: [66, 4 * DAY + 9 * HOUR],
        fable: [80, 4 * DAY + 9 * HOUR],
      },
      stale: true,
    },
  ];
}

// The sample accounts, sorted by name as the gateway lists them.
export function sampleAccounts(now: number): MockAccount[] {
  const random = seeded(7);
  return [
    ...codexSpecs.map((s) => account("codex", s, now, random.token(43))),
    ...claudeSpecs(now).map((s) => account("claude", s, now, random.token(43))),
  ].toSorted((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
}

// The identities new sign-ins connect, in turn.
const newcomers = {
  codex: [
    ["Quinn Harper", "quinn.harper@example.com", "Plus"],
    ["Drew Alvarez", "drew.alvarez@example.com", "Pro 100"],
    ["Jamie Ito", "jamie.ito@example.com", "Plus"],
  ],
  claude: [
    ["", "alex.morgan@example.com", "Pro"],
    ["", "research@example.com", "Max"],
    ["", "blake.summers@example.com", "Team"],
  ],
} as const;

// A freshly connected account, with full windows.
export function newAccount(
  provider: MockAccount["provider"],
  count: number,
  now: number,
): MockAccount {
  const list = newcomers[provider];
  const [name, email, plan] = list[count % list.length] ?? list[0];
  const suffix =
    count >= list.length ? String(Math.floor(count / list.length) + 1) : "";
  const address = suffix ? email.replace("@", `+${suffix}@`) : email;
  const ids =
    provider === "claude"
      ? ["five-hour", "weekly", "fable"]
      : ["five-hour", "weekly"];
  const spec: Spec = {
    name: name + (suffix ? ` ${suffix}` : ""),
    email: address,
    plan,
    age: 0,
    windows: Object.fromEntries(
      ids.map((id) => [id, [100, windowMeta[id]?.length ?? WEEK] as const]),
    ),
  };
  return account(provider, spec, now, seeded(count + 99).token(43));
}
