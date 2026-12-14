import { createMemo, For, Show } from "solid-js";
import type { QuotaWindow } from "../../lib/types";
import { span } from "./pools/format";

// A provider-tinted bar, and its filled part.
const track =
  "relative mt-2 h-1.5 overflow-hidden rounded-[3px] bg-[color-mix(in_srgb,var(--color-provider)_16%,var(--color-surface))]";
const fill = "block h-full rounded-[3px] bg-provider";

// Pace as CodexBar works it out: usage so far against the share of the window
// that has passed, and when the quota runs out. That takes `rate`, in percent
// per hour, where the caller has one, so the row agrees with its pool, and
// the average since the reset otherwise. Null without a length and a reset
// time, for an empty window, and in the first 3% of a window, which is too
// little to go on.
function pace(window: QuotaWindow, now: number, rate?: number | null) {
  const { seconds, resetAt } = window;
  if (
    seconds === undefined ||
    seconds === 0 ||
    resetAt === undefined ||
    resetAt === "" ||
    window.remaining <= 0
  )
    return null;
  const length = seconds * 1000;
  const left = new Date(resetAt).getTime() - now;
  if (!(left > 0 && left <= length)) return null;
  const elapsed = length - left;
  if (elapsed < length * 0.03) return null;
  const used = 100 - window.remaining;
  // Infinite when nothing is spent.
  const emptyIn =
    rate === undefined || rate === null
      ? (window.remaining / used) * elapsed
      : (window.remaining / rate) * 3600e3;
  return {
    // Remaining with even spending, where the bar marks the pace.
    even: (left / length) * 100,
    // Points used beyond even spending. Negative is quota in reserve.
    delta: used - (elapsed / length) * 100,
    emptyIn: emptyIn < left ? emptyIn : null,
  };
}

// The mark for even spending, by which side of it usage is.
const marks = { deficit: "bg-danger", reserve: "bg-green" };

// What one window shows: the pace, which side of even spending usage is
// (within 2 points counts as on pace, with no mark), and the time to reset.
function cellView(w: QuotaWindow, rate: number | null | undefined) {
  const now = Date.now();
  const p = pace(w, now, rate);
  const off =
    p && Math.abs(p.delta) > 2
      ? p.delta > 0
        ? ("deficit" as const)
        : ("reserve" as const)
      : null;
  const resetAt = w.resetAt ?? "";
  const reset = resetAt === "" ? 0 : new Date(resetAt).getTime() - now;
  // The pace line only speaks up when there is something to act on: usage
  // ahead of even spending, or a quota that runs out before it resets.
  const warn = p !== null && (off === "deficit" || p.emptyIn !== null);
  const line =
    p && warn
      ? `${off ? `${Math.round(Math.abs(p.delta))}% in ${off}` : "On pace"} · ${
          p.emptyIn === null
            ? "Lasts until reset"
            : `Runs out in ${span(p.emptyIn)}`
        }`
      : "";
  return {
    mark: p && off ? { at: p.even, kind: off } : null,
    line,
    resetAt,
    resetText: reset > 0 ? `Resets in ${span(reset)}` : "Reset due",
  };
}

function QuotaCell(props: {
  window: QuotaWindow;
  rate: number | null | undefined;
}) {
  const view = createMemo(() => cellView(props.window, props.rate));
  return (
    <div>
      {/* One line, so the bars of a grid row line up. A long label gives way
          first. */}
      <div class="flex items-baseline gap-1.5 text-[12px] whitespace-nowrap text-muted">
        <span class="min-w-0 truncate">{props.window.label}</span>
        <strong class="font-[550] text-text tabular-nums">
          {props.window.remaining}% left
        </strong>
        <Show when={view().resetAt}>
          {(at) => (
            <time class="ml-auto pl-1.5 tabular-nums" datetime={at()}>
              {view().resetText}
            </time>
          )}
        </Show>
      </div>
      <div class={track}>
        <span class={fill} style={{ width: `${props.window.remaining}%` }} />
        {/* Even spending, marked when usage is off it. The surface ring cuts
            it out of the bar. */}
        <Show when={view().mark}>
          {(mark) => (
            <i
              class={[
                "absolute top-0 bottom-0 -ml-px w-0.5 shadow-[0_0_0_1.5px_var(--color-surface)]",
                marks[mark().kind],
              ]}
              style={{ left: `${mark().at}%` }}
            />
          )}
        </Show>
      </div>
      <Show when={view().line}>
        <p class="mt-2 text-[12px] leading-normal text-muted">{view().line}</p>
      </Show>
    </div>
  );
}

// Each window as the amount left and the reset, a bar, and the pace where it
// matters. Cells share columns and fill them in order from the first, so the
// windows of every row start at the same x. `rates` holds the spending rate
// by window id, for the time each runs out.
export function QuotaWindows(props: {
  windows: QuotaWindow[];
  rates: Map<string, number | null> | undefined;
}) {
  return (
    <div class="grid grid-cols-[repeat(auto-fill,minmax(min(240px,100%),1fr))] gap-x-7 gap-y-4">
      <For each={props.windows} keyed={(w) => w.id}>
        {(w) => <QuotaCell window={w()} rate={props.rates?.get(w().id)} />}
      </For>
    </div>
  );
}
