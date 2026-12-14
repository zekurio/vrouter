import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { providerLabel } from "../../lib/providers";
import {
  formatDuration,
  keyLabel,
  resultLabel,
  speedLabel,
  type RequestRecord,
} from "../../lib/telemetry";
import { cx, notice } from "../../ui/classes";
import { Dialog, keepLast } from "../../ui/Dialog";
import { Private } from "../../ui/Private";
import { number } from "./format";
import {
  hasFailure,
  ResultMark,
  usageGap,
  usageGapLabel,
} from "./requestParts";

const modelName = (model: string | undefined) =>
  model === undefined || model === "" ? "Unknown model" : model;

function Item(props: { label: string; children: JSX.Element }) {
  return (
    <div class="flex items-baseline justify-between gap-4 border-b border-border py-2.5 last:border-b-0">
      <dt class="shrink-0 text-muted">{props.label}</dt>
      <dd class="min-w-0 text-right text-text tabular-nums wrap-anywhere">
        {props.children}
      </dd>
    </div>
  );
}

function Duration(props: { record: RequestRecord }) {
  return (
    <Item label="Duration">
      {formatDuration(props.record.durationMs)}
      <span class="block text-[12px] text-muted">
        {props.record.stream
          ? props.record.firstOutputMs === undefined
            ? "Streamed"
            : `First output after ${formatDuration(props.record.firstOutputMs)}`
          : "Not streamed"}
      </span>
    </Item>
  );
}

function Tokens(props: { record: RequestRecord }) {
  const r = () => props.record;
  return (
    <Show
      when={r().usageKnown}
      fallback={
        <Item label="Tokens">
          {usageGapLabel(r())}
          <span class="block text-[12px] text-muted">{usageGap(r())}</span>
        </Item>
      }
    >
      <Item label="Input">
        {number(r().inputTokens)}
        <Show when={r().cachedTokens > 0 || (r().cacheWriteTokens ?? 0) > 0}>
          <span class="block text-[12px] text-muted">
            {[
              r().cachedTokens > 0 && `${number(r().cachedTokens)} cached`,
              (r().cacheWriteTokens ?? 0) > 0 &&
                `${number(r().cacheWriteTokens ?? 0)} written to cache`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </Show>
      </Item>
      <Item label="Output">{number(r().outputTokens)}</Item>
      <Item label="Total">{number(r().totalTokens)}</Item>
    </Show>
  );
}

// Everything the log knows about one request. A failure's message is shown
// in full here; the table cuts it to two lines.
export function RequestDetail(props: {
  record: RequestRecord | null;
  onClose: () => void;
}) {
  const shown = keepLast(() => props.record);
  return (
    <Dialog
      open={props.record !== null}
      onClose={props.onClose}
      title={modelName(shown()?.model)}
      width="sm"
    >
      <Show when={shown()}>
        {(r) => (
          <>
            <Show when={hasFailure(r())}>
              <p class={cx(notice({ inset: true }), "mt-4")}>{r().failure}</p>
            </Show>
            <dl class="mt-3 text-[13px]">
              <Item label="Time">
                {new Date(r().startedAt).toLocaleString()}
              </Item>
              <Item label="Result">
                <ResultMark record={r()} />
                <Show
                  when={
                    r().status > 0 &&
                    !resultLabel(r()).includes(String(r().status))
                  }
                >
                  <span class="block text-[12px] text-muted">
                    HTTP {r().status}
                  </span>
                </Show>
              </Item>
              <Show when={r().nativeModel && r().nativeModel !== r().model}>
                <Item label="Provider model">
                  <code>{r().nativeModel}</code>
                </Item>
              </Show>
              <Show when={r().speed}>
                {(speed) => <Item label="Speed">{speedLabel[speed()]}</Item>}
              </Show>
              <Item label="Key">{keyLabel(r())}</Item>
              <Item label="Account">
                {r().provider ? providerLabel(r().provider) : "Not routed"}
                <Show when={r().accountName}>
                  {(name) => (
                    <span class="block text-[12px] text-muted">
                      <Private peek>{name()}</Private>
                    </span>
                  )}
                </Show>
              </Item>
              <Duration record={r()} />
              <Tokens record={r()} />
            </dl>
          </>
        )}
      </Show>
    </Dialog>
  );
}
