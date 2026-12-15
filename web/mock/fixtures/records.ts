// Request log records of every outcome the log shows: successes, errors
// with their status and failure text, and each way a request is cut short.

import type {
  CutReason,
  RequestRecord,
  Speed,
} from "../../src/lib/telemetry.ts";
import type { Random } from "../random.ts";

// Who served a request, before the outcome decides the rest.
export type Route = {
  id: string;
  startedAt: number;
  keyId: string;
  keyName: string;
  model: string;
  nativeModel: string;
  provider: string;
  accountId: string;
  accountName: string;
};

const logSize = (random: Random, low: number, high: number) =>
  Math.round(Math.exp(random.between(Math.log(low), Math.log(high))));

function base(route: Route, durationMs: number, stream: boolean) {
  return {
    id: route.id,
    startedAt: new Date(route.startedAt).toISOString(),
    keyId: route.keyId,
    keyName: route.keyName,
    model: route.model,
    nativeModel: route.nativeModel,
    provider: route.provider,
    accountId: route.accountId,
    ...(route.accountName ? { accountName: route.accountName } : {}),
    durationMs,
    stream,
  };
}

type Tokens = {
  inputTokens: number;
  outputTokens: number;
  cachedTokens: number;
  cacheWriteTokens?: number;
  totalTokens: number;
};

function tokens(random: Random, provider: string, output?: number): Tokens {
  const input = logSize(random, 1200, 160_000);
  const cached = random.chance(0.75)
    ? Math.round(input * random.between(0.45, 0.96))
    : 0;
  const write =
    provider === "claude" && random.chance(0.45)
      ? Math.round((input - cached) * random.between(0.3, 0.9))
      : 0;
  const out = output ?? logSize(random, 30, 9000);
  return {
    inputTokens: input,
    outputTokens: out,
    cachedTokens: cached,
    ...(write > 0 ? { cacheWriteTokens: write } : {}),
    totalTokens: input + out,
  };
}

const none: Tokens = {
  inputTokens: 0,
  outputTokens: 0,
  cachedTokens: 0,
  totalTokens: 0,
};

function speed(random: Random, route: Route): Speed | undefined {
  if (route.provider === "codex") {
    if (random.chance(0.015)) return "ultrafast";
    return random.chance(0.05) ? "fast" : undefined;
  }
  return route.nativeModel.includes("opus") && random.chance(0.06)
    ? "fast"
    : undefined;
}

// A request that finished cleanly. A few report no usage.
export function success(random: Random, route: Route): RequestRecord {
  const stream = random.chance(0.85);
  const used = tokens(random, route.provider);
  const duration = Math.round(
    500 + used.outputTokens * random.between(6, 22) + used.inputTokens / 40,
  );
  const known = !random.chance(0.004);
  const tier = speed(random, route);
  return {
    ...base(route, duration, stream),
    status: 200,
    ...(stream
      ? {
          firstOutputMs: Math.round(
            random.between(350, 3500) + used.inputTokens / 90,
          ),
        }
      : {}),
    ...(known ? used : none),
    usageKnown: known,
    ...(tier ? { speed: tier } : {}),
    outcome: "success",
  };
}

type Failure = { status: number; failure: string; dispatched: boolean };

const failures: Record<string, (readonly [Failure, number])[]> = {
  codex: [
    [
      {
        status: 429,
        failure:
          "Account usage limits reached; no usable reset was confirmed. Usage will be checked again automatically.",
        dispatched: false,
      },
      5,
    ],
    [
      {
        status: 500,
        failure:
          "server_error: An error occurred while processing your request.",
        dispatched: true,
      },
      3,
    ],
    [
      {
        status: 400,
        failure:
          "context_length_exceeded: Your input exceeds the context window of this model.",
        dispatched: true,
      },
      2,
    ],
    [
      {
        status: 502,
        failure: "The provider closed the connection before it answered.",
        dispatched: true,
      },
      2,
    ],
    [
      {
        status: 200,
        failure: "server_error: The response failed partway through.",
        dispatched: true,
      },
      1.5,
    ],
  ],
  claude: [
    [
      {
        status: 529,
        failure: "overloaded_error: Overloaded",
        dispatched: true,
      },
      4,
    ],
    [
      {
        status: 429,
        failure:
          "rate_limit_error: This request would exceed your account's rate limit. Please try again later.",
        dispatched: true,
      },
      3,
    ],
    [
      {
        status: 400,
        failure:
          "invalid_request_error: prompt is too long: 1042311 tokens > 1000000 maximum",
        dispatched: true,
      },
      2,
    ],
    [
      {
        status: 504,
        failure: "The provider did not answer in time.",
        dispatched: true,
      },
      1,
    ],
    [
      {
        status: 200,
        failure: "api_error: Internal server error",
        dispatched: true,
      },
      1.5,
    ],
  ],
};

// A failed request. A refusal before routing names no account.
export function failed(random: Random, route: Route): RequestRecord {
  const choice = random.weighted(failures[route.provider] ?? []);
  const stream = choice.status === 200 || random.chance(0.8);
  const routed = choice.dispatched
    ? route
    : { ...route, accountId: "", accountName: "" };
  return {
    ...base(
      routed,
      Math.round(random.between(90, choice.status === 200 ? 40_000 : 4000)),
      stream,
    ),
    status: choice.status,
    ...none,
    usageKnown: false,
    outcome: "error",
    failure: choice.failure,
  };
}

// A model no account advertises, refused before any provider was chosen.
export function unknownModel(random: Random, route: Route): RequestRecord {
  const model = random.pick(["gpt-4o", "claude-3-5-sonnet-latest", "o3-pro"]);
  return {
    ...base(
      {
        ...route,
        model,
        nativeModel: "",
        provider: "",
        accountId: "",
        accountName: "",
      },
      random.int(2, 30),
      random.chance(0.7),
    ),
    status: 404,
    ...none,
    usageKnown: false,
    outcome: "error",
    failure:
      "model_not_found: No enabled account advertises this public model. Check disabled models and public aliases.",
  };
}

// Reasons in turn, so any stretch of the log shows each of them. Output
// limits and disconnects are the common ones.
const reasons: CutReason[] = [
  "output_limit",
  "client_closed",
  "provider_stopped",
  "output_limit",
  "upstream_ended",
  "client_closed",
  "partial_tool",
  "output_limit",
  "content_filter",
  "client_closed",
  "restart",
  "output_limit",
];
let turn = 0;

// Reasons the provider reported with a complete usage report.
const reported = new Set<CutReason>([
  "output_limit",
  "content_filter",
  "provider_stopped",
]);

// A request that stopped early. Only the provider's own stops carry a
// trustworthy usage report; the rest have partial counts or none.
export function incomplete(random: Random, route: Route): RequestRecord {
  const reason = reasons[turn++ % reasons.length] ?? "output_limit";
  const stream = reason !== "output_limit" || random.chance(0.8);
  const cap = random.pick([4096, 8192, 16_384, 32_000]);
  const used = tokens(
    random,
    route.provider,
    reason === "output_limit" ? cap : undefined,
  );
  const known = reported.has(reason);
  const partial = !known && reason !== "restart";
  return {
    ...base(route, Math.round(random.between(2000, 180_000)), stream),
    status: 200,
    ...(stream ? { firstOutputMs: random.int(400, 5000) } : {}),
    ...(known || partial ? used : none),
    usageKnown: known,
    ...(partial ? { usagePartial: true } : {}),
    outcome: "incomplete",
    reason,
  };
}
