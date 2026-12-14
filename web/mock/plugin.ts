// A Vite dev-server plugin that answers the dashboard's /api and /v1 calls
// from sample data, so the UI runs without a gateway or credentials. mode
// "empty" serves a fresh instance; any other value a busy one. State lives
// in memory until the dev server restarts.

import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import type { MockRequest, Reply } from "./http.ts";
import { dispatch } from "./router.ts";
import { createState } from "./state.ts";

const wait = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

const bodyLimit = 1 << 20;

async function readBody(req: IncomingMessage) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    size += part.length;
    if (size > bodyLimit) break;
    parts.push(part);
  }
  return Buffer.concat(parts).toString("utf8");
}

function parse(raw: string) {
  if (raw.trim() === "") return { body: undefined, invalid: false };
  try {
    return { body: JSON.parse(raw) as unknown, invalid: false };
  } catch {
    return { body: undefined, invalid: true };
  }
}

async function request(req: IncomingMessage): Promise<MockRequest> {
  const url = new URL(req.url ?? "/", "http://mock.invalid");
  return {
    method: req.method ?? "GET",
    path: url.pathname,
    query: url.searchParams,
    headers: req.headers,
    ...parse(await readBody(req)),
    params: {},
  };
}

// Sends a reply: JSON as the gateway writes it, or an event stream one
// event at a time.
async function send(res: ServerResponse, reply: Reply) {
  const headers: Record<string, string> = {
    "X-Content-Type-Options": "nosniff",
    ...(reply.events ? {} : { "Content-Type": "application/json" }),
    ...reply.headers,
  };
  res.writeHead(reply.status, headers);
  if (!reply.events) {
    res.end(`${JSON.stringify(reply.body ?? null)}\n`);
    return;
  }
  for (const event of reply.events) {
    if (res.destroyed) return;
    res.write(event);
    // oxlint-disable-next-line eslint/no-await-in-loop -- events go out one at a time
    await wait(35);
  }
  res.end();
}

export function mockApi(mode: string): Plugin {
  const state = createState(mode);
  return {
    name: "vrouter-mock-api",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = req.url ?? "";
        if (!path.startsWith("/api/") && !path.startsWith("/v1/")) {
          next();
          return;
        }
        const answer = async () => {
          const reply = dispatch(await request(req), state);
          // Long enough to see loading states, short enough not to drag.
          await wait(150 + Math.random() * 250 + (reply.delay ?? 0));
          await send(res, reply);
        };
        answer().catch((error: unknown) => {
          server.config.logger.error(`vrouter mock: ${String(error)}`);
          if (!res.headersSent)
            res.writeHead(500, { "Content-Type": "application/json" });
          res.end(`${JSON.stringify({ error: "The mock API failed" })}\n`);
        });
      });
      server.config.logger.info(
        `  vrouter mock API: ${mode === "empty" ? "fresh instance" : "sample instance"}, signed in`,
      );
    },
  };
}
