// Requests and replies as the mock's handlers see them.

import type { IncomingHttpHeaders } from "node:http";
import type { MockState } from "./state.ts";

export type MockRequest = {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: IncomingHttpHeaders;
  // The parsed JSON body. invalid is set when a body was sent but is not
  // JSON.
  body: unknown;
  invalid: boolean;
  // Path values, such as {id}.
  params: Record<string, string>;
};

export type Reply = {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  // An event stream, sent one event at a time.
  events?: string[];
  // Extra wait before answering, for slow operations.
  delay?: number;
};

export type Handler = (req: MockRequest, state: MockState) => Reply;

export const json = (
  status: number,
  body: unknown,
  headers?: Record<string, string>,
): Reply => ({ status, body, ...(headers ? { headers } : {}) });

export const fail = (status: number, message: string) =>
  json(status, { error: message });

// One property of a decoded JSON object.
export function field(value: unknown, key: string): unknown {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return undefined;
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Whether an object holds only the named keys, as a decoder that refuses
// unknown fields checks.
export const onlyKeys = (value: unknown, keys: readonly string[]) =>
  isObject(value) && Object.keys(value).every((k) => keys.includes(k));

export const text = (value: unknown) =>
  typeof value === "string" ? value : "";

export function header(req: MockRequest, name: string) {
  const value = req.headers[name.toLowerCase()];
  return (Array.isArray(value) ? value[0] : value) ?? "";
}
