// A small seeded random generator, so every start of the mock draws the same
// sample data.

export type Random = {
  // A number in [0, 1).
  next: () => number;
  // An integer from min to max, both included.
  int: (min: number, max: number) => number;
  between: (min: number, max: number) => number;
  chance: (p: number) => boolean;
  pick: <T>(items: readonly T[]) => T;
  // Picks by weight. The weights need not add up to one.
  weighted: <T>(items: readonly (readonly [T, number])[]) => T;
  // URL-safe characters, as in vrouter's identifiers.
  token: (length: number) => string;
};

const alphabet =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

// Turns a text into a seed, so each fixture can draw from its own sequence.
export function hash(text: string) {
  let h = 2_166_136_261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.codePointAt(i) ?? 0;
    h = Math.imul(h, 16_777_619);
  }
  return h >>> 0;
}

// mulberry32.
export function seeded(seed: number): Random {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const pick = <T>(items: readonly T[]): T => {
    const item = items[Math.floor(next() * items.length)];
    if (item === undefined) throw new Error("pick from an empty list");
    return item;
  };
  const weighted = <T>(items: readonly (readonly [T, number])[]): T => {
    let total = 0;
    for (const [, weight] of items) total += weight;
    let roll = next() * total;
    for (const [item, weight] of items) {
      roll -= weight;
      if (roll < 0) return item;
    }
    return pick(items)[0];
  };
  return {
    next,
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    between: (min, max) => min + next() * (max - min),
    chance: (p) => next() < p,
    pick,
    weighted,
    token: (length) =>
      Array.from({ length }, () => alphabet[Math.floor(next() * 64)]).join(""),
  };
}
