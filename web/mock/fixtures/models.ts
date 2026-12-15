// The provider catalogs the sample accounts advertise, and list prices for
// the usage estimate. The Codex catalog names no release dates or output
// limits; the Claude catalog does, and reports reasoning as effort levels
// without a default.

import type { Model } from "../../src/lib/models.ts";

// Dollars per million tokens.
export type Price = {
  input: number;
  output: number;
  read: number;
  write: number;
};

type Entry = { model: Model; price?: Price };

const codexEfforts = ["low", "medium", "high", "xhigh"];
const claudeEfforts = ["low", "medium", "high", "xhigh", "max"];

function codex(
  id: string,
  name: string,
  description: string,
  extra: { context?: number; efforts?: string[]; price?: Price },
): Entry {
  const reasoning = extra.efforts ?? codexEfforts;
  return {
    model: {
      id,
      name,
      description,
      provider: "codex",
      context: extra.context ?? 400_000,
      inputs: ["text", "image"],
      reasoning,
      defaultReasoning: "medium",
      reasoningSupported: true,
    },
    ...(extra.price ? { price: extra.price } : {}),
  };
}

function claude(
  id: string,
  name: string,
  released: string,
  extra: {
    context: number;
    maxOutput: number;
    efforts?: string[];
    price: Price;
  },
): Entry {
  const reasoning = extra.efforts ?? claudeEfforts;
  return {
    model: {
      id,
      name,
      provider: "claude",
      context: extra.context,
      maxOutput: extra.maxOutput,
      created: Math.floor(Date.parse(released) / 1000),
      inputs: ["text", "image"],
      // The gateway leaves an empty list out.
      ...(reasoning.length > 0 ? { reasoning } : {}),
      reasoningSupported: true,
    },
    price: extra.price,
  };
}

const price = (input: number, output: number, write = 0): Price => ({
  input,
  output,
  read: input / 10,
  write,
});

const entries: Entry[] = [
  // Too new for the price catalog, so its requests count as unpriced.
  codex(
    "gpt-6.1-codex",
    "GPT-6.1-Codex",
    "Latest frontier agentic coding model.",
    {},
  ),
  codex("gpt-6.1", "GPT-6.1", "Latest frontier model for everyday work.", {
    price: price(2.5, 20),
  }),
  codex("gpt-6-codex", "GPT-6-Codex", "Agentic coding model.", {
    price: price(1.75, 14),
  }),
  codex("gpt-6", "GPT-6", "Broad world knowledge with strong reasoning.", {
    price: price(1.75, 14),
  }),
  codex(
    "gpt-6-codex-mini",
    "GPT-6-Codex-Mini",
    "Smaller, faster and cheaper coding model.",
    { efforts: ["medium", "high"], price: price(0.3, 2.4) },
  ),
  codex("gpt-5.5-codex", "GPT-5.5-Codex", "Previous coding model.", {
    price: price(1.25, 10),
  }),
  codex("gpt-5.5", "GPT-5.5", "Previous general model.", {
    context: 272_000,
    price: price(1.25, 10),
  }),
  codex("gpt-5.2", "GPT-5.2", "Older general model.", {
    context: 272_000,
    price: price(1.25, 10),
  }),
  codex(
    "gpt-5.1-codex-max",
    "GPT-5.1-Codex-Max",
    "Long-running coding model.",
    { context: 272_000, price: price(1.25, 10) },
  ),
  codex(
    "gpt-5.1-codex-mini",
    "GPT-5.1-Codex-Mini",
    "Older small coding model.",
    { context: 272_000, efforts: ["medium", "high"], price: price(0.25, 2) },
  ),
  claude("claude-fable-5-2", "Claude Fable 5.2", "2026-11-18T00:00:00Z", {
    context: 1_000_000,
    maxOutput: 128_000,
    price: price(15, 75, 18.75),
  }),
  claude("claude-opus-5-5", "Claude Opus 5.5", "2026-10-07T00:00:00Z", {
    context: 1_000_000,
    maxOutput: 128_000,
    price: price(5, 25, 6.25),
  }),
  claude("claude-sonnet-5-5", "Claude Sonnet 5.5", "2026-10-07T00:00:00Z", {
    context: 1_000_000,
    maxOutput: 64_000,
    price: price(3, 15, 3.75),
  }),
  claude("claude-haiku-5-5", "Claude Haiku 5.5", "2026-10-21T00:00:00Z", {
    context: 200_000,
    maxOutput: 64_000,
    efforts: ["low", "medium", "high"],
    price: price(1, 5, 1.25),
  }),
  claude("claude-opus-5-1", "Claude Opus 5.1", "2026-07-15T00:00:00Z", {
    context: 1_000_000,
    maxOutput: 128_000,
    price: price(5, 25, 6.25),
  }),
  claude("claude-sonnet-5", "Claude Sonnet 5", "2026-05-20T00:00:00Z", {
    context: 1_000_000,
    maxOutput: 64_000,
    price: price(3, 15, 3.75),
  }),
  claude("claude-opus-4-8", "Claude Opus 4.8", "2026-02-24T00:00:00Z", {
    context: 200_000,
    maxOutput: 64_000,
    price: price(5, 25, 6.25),
  }),
  claude("claude-sonnet-4-6", "Claude Sonnet 4.6", "2026-01-13T00:00:00Z", {
    context: 1_000_000,
    maxOutput: 64_000,
    price: price(3, 15, 3.75),
  }),
  claude("claude-haiku-4-5", "Claude Haiku 4.5", "2025-10-15T00:00:00Z", {
    context: 200_000,
    maxOutput: 64_000,
    efforts: [],
    price: price(1, 5, 1.25),
  }),
  claude("claude-opus-4-1", "Claude Opus 4.1", "2025-08-05T00:00:00Z", {
    context: 200_000,
    maxOutput: 32_000,
    efforts: [],
    price: price(15, 75, 18.75),
  }),
];

// Every model of a provider's catalog.
export const catalog = (provider: string): Model[] =>
  entries.filter((e) => e.model.provider === provider).map((e) => e.model);

const prices = new Map(entries.map((e) => [e.model.id, e.price]));
// The list price of a native model, if the price catalog has one.
export const priceOf = (id: string) => prices.get(id);

// Anthropic's capability tree, which /v1/models passes on for Claude models.
export function capabilities(model: Model) {
  if (model.provider !== "claude") return undefined;
  const effort: Record<string, unknown> = {
    supported: (model.reasoning ?? []).length > 0,
  };
  for (const level of model.reasoning ?? [])
    effort[level] = { supported: true };
  return {
    effort,
    image_input: { supported: true },
    thinking: { supported: true },
  };
}
