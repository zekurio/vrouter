// Model replies in each client protocol, whole or as an event stream, the
// way the gateway translates a provider's answer.

export type Protocol = "chat" | "responses" | "messages";
export type Answer = {
  id: string;
  model: string;
  text: string;
  input: number;
  output: number;
  created: number;
};

const chunks = (text: string) => text.match(/.{1,3}/gsu) ?? [""];
const sse = (data: unknown, event?: string) =>
  `${event === undefined ? "" : `event: ${event}\n`}data: ${JSON.stringify(data)}\n\n`;

function chatChunk(a: Answer, delta: object, finish: string | null) {
  return {
    id: `chatcmpl-${a.id}`,
    object: "chat.completion.chunk",
    created: a.created,
    model: a.model,
    choices: [{ index: 0, delta, finish_reason: finish }],
  };
}

function chatStream(a: Answer) {
  return [
    sse(chatChunk(a, { role: "assistant", content: "" }, null)),
    ...chunks(a.text).map((part) => sse(chatChunk(a, { content: part }, null))),
    sse(chatChunk(a, {}, "stop")),
    sse({
      ...chatChunk(a, {}, null),
      choices: [],
      usage: {
        prompt_tokens: a.input,
        completion_tokens: a.output,
        total_tokens: a.input + a.output,
      },
    }),
    "data: [DONE]\n\n",
  ];
}

function response(a: Answer, status: string) {
  const done = status === "completed";
  return {
    id: `resp_${a.id}`,
    object: "response",
    created_at: a.created,
    status,
    model: a.model,
    output: done
      ? [
          {
            id: `msg_${a.id}`,
            type: "message",
            status: "completed",
            role: "assistant",
            content: [{ type: "output_text", text: a.text, annotations: [] }],
          },
        ]
      : [],
    usage: done
      ? {
          input_tokens: a.input,
          output_tokens: a.output,
          total_tokens: a.input + a.output,
        }
      : null,
  };
}

function responsesStream(a: Answer) {
  const item = { id: `msg_${a.id}`, output_index: 0, content_index: 0 };
  return [
    sse(
      { type: "response.created", response: response(a, "in_progress") },
      "response.created",
    ),
    ...chunks(a.text).map((delta) =>
      sse(
        {
          type: "response.output_text.delta",
          item_id: item.id,
          output_index: 0,
          content_index: 0,
          delta,
        },
        "response.output_text.delta",
      ),
    ),
    sse(
      {
        type: "response.output_text.done",
        item_id: item.id,
        output_index: 0,
        content_index: 0,
        text: a.text,
      },
      "response.output_text.done",
    ),
    sse(
      { type: "response.completed", response: response(a, "completed") },
      "response.completed",
    ),
  ];
}

function message(a: Answer, done: boolean) {
  return {
    id: `msg_${a.id}`,
    type: "message",
    role: "assistant",
    model: a.model,
    content: done ? [{ type: "text", text: a.text }] : [],
    stop_reason: done ? "end_turn" : null,
    stop_sequence: null,
    usage: { input_tokens: a.input, output_tokens: done ? a.output : 1 },
  };
}

function messagesStream(a: Answer) {
  return [
    sse({ type: "message_start", message: message(a, false) }, "message_start"),
    sse(
      {
        type: "content_block_start",
        index: 0,
        content_block: { type: "text", text: "" },
      },
      "content_block_start",
    ),
    ...chunks(a.text).map((part) =>
      sse(
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "text_delta", text: part },
        },
        "content_block_delta",
      ),
    ),
    sse({ type: "content_block_stop", index: 0 }, "content_block_stop"),
    sse(
      {
        type: "message_delta",
        delta: { stop_reason: "end_turn", stop_sequence: null },
        usage: { output_tokens: a.output },
      },
      "message_delta",
    ),
    sse({ type: "message_stop" }, "message_stop"),
  ];
}

export function streamed(protocol: Protocol, a: Answer) {
  if (protocol === "chat") return chatStream(a);
  return protocol === "responses" ? responsesStream(a) : messagesStream(a);
}

export function whole(protocol: Protocol, a: Answer) {
  if (protocol === "responses") return response(a, "completed");
  if (protocol === "messages") return message(a, true);
  return {
    id: `chatcmpl-${a.id}`,
    object: "chat.completion",
    created: a.created,
    model: a.model,
    choices: [
      {
        index: 0,
        message: { role: "assistant", content: a.text },
        finish_reason: "stop",
      },
    ],
    usage: {
      prompt_tokens: a.input,
      completion_tokens: a.output,
      total_tokens: a.input + a.output,
    },
  };
}
