// The /v1 client API: the key check, /v1/models, and short replies to the
// three chat protocols, so the dashboard's connection test passes. Every
// call that gets past the key check lands in the request log.

import type { Model } from "../../src/lib/models.ts";
import type { RequestRecord } from "../../src/lib/telemetry.ts";
import { headline } from "../accounts.ts";
import { traffic } from "../cost.ts";
import { capabilities } from "../fixtures/models.ts";
import {
  fail,
  field,
  header,
  json,
  type Handler,
  type MockRequest,
  type Reply,
} from "../http.ts";
import { publicModels } from "../modelSettings.ts";
import { streamed, whole, type Protocol } from "../replies.ts";
import type { MockState } from "../state.ts";

const paths: Record<string, Protocol> = {
  "/v1/chat/completions": "chat",
  "/v1/responses": "responses",
  "/v1/messages": "messages",
};
const images = new Set(["/v1/images/generations", "/v1/images/edits"]);

const inferenceError = (status: number, message: string) => {
  const [type, code] =
    status === 404
      ? ["not_found_error", "model_not_found"]
      : ["invalid_request_error", "invalid_request"];
  return json(status, { error: { type, code, message } });
};

// The key a request carries, or the refusal.
function authorize(req: MockRequest, state: MockState) {
  const auth = header(req, "authorization");
  let key = header(req, "x-api-key");
  if (auth) {
    if (!auth.startsWith("Bearer ")) return fail(401, "Invalid client API key");
    const bearer = auth.slice(7);
    if (key && key !== bearer)
      return fail(401, "Conflicting client credentials");
    key = bearer;
  }
  if (req.query.has("key") || header(req, "x-goog-api-key") || !key)
    return fail(401, "A valid vrouter client API key is required");
  const found = state.keys.find(
    (k) => k.secret === key && k.revokedAt === undefined,
  );
  if (found)
    return found.expiresAt !== undefined && found.expiresAt <= Date.now()
      ? fail(401, "This vrouter client API key has expired")
      : found;
  if (state.keys.length === 0)
    return fail(503, "Create a vrouter API key to enable client requests");
  return fail(401, "A valid vrouter client API key is required");
}

const nonEmpty = (value: string | undefined) =>
  value !== undefined && value !== "";

// One /v1/models row, with OpenAI's and Anthropic's field names side by side.
function listed(m: Model) {
  const created = m.created ?? 0;
  const output = m.maxOutput ?? 0;
  return {
    ...(m.reasoning === undefined
      ? {}
      : {
          supported_reasoning_levels: m.reasoning.map((effort) => ({ effort })),
        }),
    id: m.id,
    object: "model",
    type: "model",
    owned_by: m.provider,
    ...(created > 0
      ? {
          created_at: new Date(created * 1000)
            .toISOString()
            .replace(".000Z", "Z"),
        }
      : {}),
    display_name: m.name,
    ...(nonEmpty(m.description) ? { description: m.description } : {}),
    ...(nonEmpty(m.defaultReasoning)
      ? { default_reasoning_level: m.defaultReasoning }
      : {}),
    ...(m.inputs === undefined ? {} : { input_modalities: m.inputs }),
    ...(m.provider === "claude" ? { capabilities: capabilities(m) } : {}),
    created,
    context_window: m.context,
    max_input_tokens: m.context,
    ...(output > 0 ? { max_output_tokens: output, max_tokens: output } : {}),
  };
}

function listModels(state: MockState): Reply {
  const data = publicModels(state).map((m) => listed(m));
  return json(200, {
    object: "list",
    data,
    has_more: false,
    first_id: data[0]?.id ?? null,
    last_id: data.at(-1)?.id ?? null,
  });
}

type Call = { state: MockState; record: RequestRecord; started: number };

// Logs a finished call and returns its reply.
function settle(
  call: Call,
  reply: Reply,
  patch: Partial<RequestRecord>,
): Reply {
  const durationMs = Date.now() - call.started + (reply.delay ?? 0) + 300;
  const record = { ...call.record, ...patch, status: reply.status, durationMs };
  call.state.traffic.push(traffic(record, call.started + durationMs));
  return reply;
}

function answer(call: Call, req: MockRequest, protocol: Protocol): Reply {
  const { state } = call;
  const model = field(req.body, "model");
  if (typeof model !== "string" || model === "")
    return inferenceError(400, "Choose a model");
  const stream = field(req.body, "stream") ?? false;
  if (typeof stream !== "boolean")
    return inferenceError(400, "stream must be a boolean");
  call.record = { ...call.record, model, stream };
  const found = publicModels(state).find((m) => m.id === model);
  if (!found)
    return settle(
      call,
      inferenceError(
        404,
        "No enabled account advertises this public model. Check disabled models and public aliases.",
      ),
      {
        failure:
          "model_not_found: No enabled account advertises this public model. Check disabled models and public aliases.",
      },
    );
  const native =
    state.policy.aliases[found.provider]?.find((a) => a.alias === model)
      ?.name ?? model;
  // Requests rotate across the accounts with allowance left.
  const pool = state.accounts.filter(
    (a) =>
      a.provider === found.provider &&
      !a.disabled &&
      !a.signedOut &&
      (headline(a.windows)?.remaining ?? 100) > 0,
  );
  const account = pool.length > 0 ? state.random.pick(pool) : undefined;
  const routed = { provider: found.provider, nativeModel: native };
  if (!account) {
    const message =
      "Account usage limits reached; no usable reset was confirmed. Usage will be checked again automatically.";
    return settle(
      call,
      { ...fail(429, message), headers: { "Retry-After": "60" } },
      { ...routed, failure: message },
    );
  }
  const id = state.random.token(24);
  const a = {
    id,
    model,
    text: "OK",
    input: Math.ceil(JSON.stringify(req.body).length / 4) + 8,
    output: 2,
    created: Math.floor(Date.now() / 1000),
  };
  const headers = { "x-request-id": `req_${id}` };
  const reply: Reply = stream
    ? {
        status: 200,
        events: streamed(protocol, a),
        headers: {
          ...headers,
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-cache",
        },
      }
    : json(200, whole(protocol, a), headers);
  return settle(call, reply, {
    ...routed,
    accountId: account.id,
    accountName: account.email || account.name,
    ...(stream ? { firstOutputMs: 420 } : {}),
    inputTokens: a.input,
    outputTokens: a.output,
    totalTokens: a.input + a.output,
    usageKnown: true,
    outcome: "success",
  });
}

export const serveInference: Handler = (req, state) => {
  const key = authorize(req, state);
  if ("status" in key) return key;
  const protocol = paths[req.path];
  if (req.method === "GET" && req.path === "/v1/models")
    return listModels(state);
  if (!protocol && !images.has(req.path))
    return fail(
      404,
      "Supported endpoints are /v1/models, /v1/responses, /v1/messages, /v1/chat/completions, /v1/images/generations and /v1/images/edits",
    );
  if (req.method !== "POST")
    return {
      ...fail(405, "Use POST for inference"),
      headers: { Allow: "POST" },
    };
  if (!protocol)
    return inferenceError(400, "The mock does not generate images");
  if (req.invalid || typeof req.body !== "object" || req.body === null)
    return inferenceError(400, "Expected a JSON inference request");
  const started = Date.now();
  const record: RequestRecord = {
    id: state.random.token(22),
    startedAt: new Date(started).toISOString(),
    keyId: key.id,
    keyName: key.name,
    model: "",
    nativeModel: "",
    provider: "",
    accountId: "",
    status: 0,
    durationMs: 0,
    inputTokens: 0,
    outputTokens: 0,
    cachedTokens: 0,
    totalTokens: 0,
    usageKnown: false,
    stream: false,
    outcome: "error",
  };
  return answer({ state, record, started }, req, protocol);
};
