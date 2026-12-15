import { ChevronRight } from "@lucide/solid";
import { Show } from "solid-js";
import { providerLabel } from "../../lib/providers";
import {
  formatDuration,
  keyLabel,
  speedLabel,
  type RequestRecord,
} from "../../lib/telemetry";
import { compact } from "../../lib/usage";
import { cx } from "../../ui/classes";
import { Private } from "../../ui/Private";
import { number } from "./format";
import {
  hasFailure,
  ResultMark,
  usageGap,
  usageGapLabel,
  when,
} from "./requestParts";

// Cells align to the top, so rows with a second line stay level. The time in
// the first column stays on one line, and stays in view while the table
// scrolls sideways in a narrow window.
const cell = (numeric = false, muted = false) =>
  cx(
    "border-b border-border pt-2.75 pr-4.5 pb-2.75 align-top leading-[1.5] wrap-anywhere group-last:border-b-0 last:pr-0 max-md:hidden",
    numeric && "text-right whitespace-nowrap tabular-nums",
    muted ? "text-muted" : "text-subtle",
  );
const timeCell = cx(
  cell(false, true),
  "sticky left-0 z-1 bg-surface whitespace-nowrap",
);
const subLine = "block text-[12px] text-muted";
// A second line in a cell that wraps rather than widening the column.
const nameLine = "block text-[12px] text-muted";

// One request: a table row in a wide window, two lines on a phone. Either
// way the model opens its details.
export function RequestRow(props: {
  record: RequestRecord;
  onOpen: () => void;
}) {
  const r = () => props.record;
  return (
    <tr class="group max-md:block max-md:border-b max-md:border-border max-md:last:border-b-0">
      <td class={timeCell} title={new Date(r().startedAt).toLocaleString()}>
        {when(r().startedAt)}
      </td>
      <td class={cell()}>
        <button
          type="button"
          class="text-left font-medium text-text underline-offset-2 hover:underline"
          aria-haspopup="dialog"
          onClick={() => props.onOpen()}
        >
          {r().model || "Unknown model"}
        </button>
        <Show when={r().nativeModel && r().nativeModel !== r().model}>
          <code class={subLine}>{r().nativeModel}</code>
        </Show>
        <Show when={r().speed}>
          {(speed) => <span class={subLine}>{speedLabel[speed()]}</span>}
        </Show>
      </td>
      <td class={cell()}>{keyLabel(r())}</td>
      <td class={cell()}>
        {r().provider ? providerLabel(r().provider) : "Not routed"}
        <Show when={r().accountName}>
          {(name) => (
            <span class={nameLine}>
              <Private peek>{name()}</Private>
            </span>
          )}
        </Show>
      </td>
      <td class={cell()}>
        <ResultMark record={r()} />
        <Show when={hasFailure(r())}>
          <span class="line-clamp-2 max-w-[260px] text-[12px] text-muted">
            {r().failure}
          </span>
        </Show>
      </td>
      <DurationCell record={r()} />
      <Show
        when={r().usageKnown}
        fallback={
          <td class={cell(true, true)} colspan={3} title={usageGap(r())}>
            {usageGapLabel(r())}
          </td>
        }
      >
        <td class={cell(true)}>
          {number(r().inputTokens)}
          <Show when={r().cachedTokens > 0}>
            <span class={subLine}>{number(r().cachedTokens)} cached</span>
          </Show>
        </td>
        <td class={cell(true)}>{number(r().outputTokens)}</td>
        <td class={cell(true)}>{number(r().totalTokens)}</td>
      </Show>
      <td class="hidden max-md:block">
        <PhoneLines record={r()} onOpen={props.onOpen} />
      </td>
    </tr>
  );
}

// Streaming is the usual case, so only a buffered response is labelled.
function DurationCell(props: { record: RequestRecord }) {
  return (
    <td class={cell(true)}>
      {formatDuration(props.record.durationMs)}
      <Show
        when={props.record.stream}
        fallback={<span class={subLine}>Not streamed</span>}
      >
        <Show when={props.record.firstOutputMs}>
          {(ms) => (
            <span class={subLine} title="Time to first output">
              First output {formatDuration(ms())}
            </span>
          )}
        </Show>
      </Show>
    </td>
  );
}

// A phone's row: the model and the time, then the key, the tokens and the
// result. The whole row opens the details.
function PhoneLines(props: { record: RequestRecord; onOpen: () => void }) {
  const r = () => props.record;
  const tokens = () =>
    r().usageKnown ? `${compact(r().totalTokens)} tokens` : "No usage";
  return (
    <button
      type="button"
      class="grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 py-2.5 text-left"
      aria-haspopup="dialog"
      onClick={() => props.onOpen()}
    >
      <span class="flex min-w-0 items-baseline justify-between gap-3">
        <span class="truncate text-[13px] font-medium text-text">
          {r().model || "Unknown model"}
        </span>
        <span class="shrink-0 text-[12px] text-muted tabular-nums">
          {when(r().startedAt)}
        </span>
      </span>
      <ChevronRight
        size={15}
        class="row-span-2 text-muted"
        aria-hidden="true"
      />
      <span class="flex min-w-0 items-center gap-x-2.5 text-[12px] text-muted">
        <span class="min-w-0 truncate">{keyLabel(r())}</span>
        <span class="shrink-0 tabular-nums">{tokens()}</span>
        <span class="ml-auto shrink-0 text-subtle">
          <ResultMark record={r()} />
        </span>
      </span>
    </button>
  );
}
