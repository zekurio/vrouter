// Small pieces the request log's rows and its detail dialog share.
import { CircleX, TriangleAlert } from "@lucide/solid";
import { Show } from "solid-js";
import { resultLabel, type RequestRecord } from "../../lib/telemetry";
import { dayLabel } from "../../lib/usage";
import { number } from "./format";

// The time of day for today's requests, with the date before it otherwise.
export function when(value: string) {
  const date = new Date(value);
  const time = date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${dayLabel(date.getTime())}, ${time}`;
}

const resultTone: Record<RequestRecord["outcome"], string> = {
  success: "",
  error: "text-danger",
  incomplete: "text-amber",
};

// The result, led by an icon when the request failed or was cut short, so
// the difference does not rest on colour alone.
export function ResultMark(props: { record: RequestRecord }) {
  return (
    <span
      class={[
        "inline-flex items-center gap-1 whitespace-nowrap",
        resultTone[props.record.outcome],
      ]}
    >
      <Show when={props.record.outcome === "error"}>
        <CircleX size={13} aria-hidden="true" />
      </Show>
      <Show when={props.record.outcome === "incomplete"}>
        <TriangleAlert size={13} aria-hidden="true" />
      </Show>
      {resultLabel(props.record)}
    </span>
  );
}

// Why a request has no token counts. The log's totals leave it out.
export const usageGap = (r: RequestRecord) =>
  r.usagePartial === true
    ? "The response ended without complete accounting. Partial counts are excluded from totals."
    : "The provider sent no usable usage report. This is not a count of zero.";
export const usageGapLabel = (r: RequestRecord) =>
  r.usagePartial === true
    ? `Incomplete usage (${number(r.totalTokens)} tokens observed)`
    : "Usage not reported";

export const hasFailure = (r: RequestRecord) =>
  r.failure !== undefined && r.failure !== "";
