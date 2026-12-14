// The sample client API keys. Their secrets are unknown, as they would be
// after creation; a key made through the mock keeps its secret so the /v1
// probes can use it.

import { seeded, type Random } from "../random.ts";
import { DAY, HOUR } from "../time.ts";

export type MockKey = {
  id: string;
  name: string;
  prefix: string;
  createdAt: number;
  revokedAt?: number;
  expiresAt?: number;
  secret?: string;
  // How much of the sample traffic the key carries.
  weight: number;
};

type Spec = {
  name: string;
  age: number;
  weight: number;
  revoked?: number;
  expires?: number;
};

const specs: Spec[] = [
  { name: "Laptop · Claude Code", age: 62 * DAY, weight: 5 },
  {
    name: "CI pipeline",
    age: 50 * DAY,
    weight: 3,
    expires: 3 * DAY + 7 * HOUR,
  },
  {
    name: "Shared research notebook for the data science team (staging)",
    age: 31 * DAY,
    weight: 1.5,
  },
  { name: "Old build agent", age: 75 * DAY, weight: 2, revoked: -12 * DAY },
  { name: "Contractor trial", age: 40 * DAY, weight: 1, expires: -5 * DAY },
  { name: "Home server", age: 20 * DAY, weight: 0.4, expires: 90 * DAY },
  { name: "Raycast", age: 2 * DAY, weight: 0 },
];

function key(s: Spec, random: Random, now: number): MockKey {
  return {
    id: random.token(22),
    name: s.name,
    prefix: `vr_${random.token(8)}`,
    createdAt: now - s.age,
    ...(s.revoked === undefined ? {} : { revokedAt: now + s.revoked }),
    ...(s.expires === undefined ? {} : { expiresAt: now + s.expires }),
    weight: s.weight,
  };
}

export function sampleKeys(now: number): MockKey[] {
  const random = seeded(11);
  return specs.map((s) => key(s, random, now));
}
