import { createMemo, createSignal, For, Show } from "solid-js";
import {
  filterRequests,
  keyLabel,
  type OutcomeFilter,
  type RequestRecord,
} from "../../lib/telemetry";
import { Button } from "../../ui/Button";
import { cx, tableScroll } from "../../ui/classes";
import { Empty } from "../../ui/Feedback";
import { Segmented } from "../../ui/Segmented";
import { Select } from "../../ui/Select";
import { number, plural } from "./format";
import { RequestDetail } from "./RequestDetail";
import { RequestRow } from "./RequestRow";

const head = (numeric = false) =>
  cx(
    "border-b border-border pr-4.5 pb-2.75 text-[12px] font-[450] whitespace-nowrap text-muted last:pr-0",
    numeric ? "text-right tabular-nums" : "text-left",
  );
// Requests drawn at first, and added by each "Show more".
const pageSize = 100;
const outcomes: { value: OutcomeFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "error", label: "Errors" },
  { value: "incomplete", label: "Cut short" },
];
const columns = [
  ["Time", false],
  ["Model", false],
  ["Key", false],
  ["Account", false],
  ["Result", false],
  ["Duration", true],
  ["Input", true],
  ["Output", true],
  ["Total", true],
] as const;

// The newest requests, filtered by result and key. Each opens its details.
export function RequestLog(props: {
  requests: RequestRecord[];
  // Every request the totals count; the log keeps only the newest.
  total: number;
}) {
  const [outcome, setOutcome] = createSignal<OutcomeFilter>("all");
  const [key, setKey] = createSignal("");
  const [limit, setLimit] = createSignal(pageSize);
  const [open, setOpen] = createSignal<RequestRecord | null>(null);
  // Kept while the names stay the same, so a reload does not rebuild the
  // key filter's options.
  const keyNames = createMemo(
    () => [...new Set(props.requests.map((r) => keyLabel(r)))].toSorted(),
    {
      equals: (a, b) => a.length === b.length && a.every((k, i) => k === b[i]),
    },
  );
  const selectedKey = () => (keyNames().includes(key()) ? key() : "");
  const rows = createMemo(() =>
    filterRequests(props.requests, outcome(), selectedKey()),
  );
  const keyOptions = createMemo(() => [
    { value: "", label: "All keys" },
    ...keyNames().map((k) => ({ value: k, label: k })),
  ]);
  return (
    <>
      <div class="mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <Segmented
          label="Filter by result"
          inset
          value={outcome()}
          options={outcomes}
          onChange={(value) => {
            setOutcome(value);
          }}
        />
        <Show when={keyNames().length > 1}>
          <Select
            label="Filter by key"
            value={selectedKey()}
            options={keyOptions()}
            onChange={(value) => {
              setKey(value);
            }}
          />
        </Show>
      </div>
      <Show
        when={rows().length > 0}
        fallback={
          <Empty
            class="mt-6 mb-3"
            action={{
              label: "Show all",
              run: () => {
                setOutcome("all");
                setKey("");
              },
            }}
          >
            No matching requests
          </Empty>
        }
      >
        <div class={tableScroll}>
          <table class="w-full min-w-[880px] border-collapse text-[12px] max-md:block max-md:min-w-0">
            <thead class="max-md:hidden">
              <tr>
                <For each={columns}>
                  {([label, numeric]) => (
                    <th
                      scope="col"
                      class={cx(
                        head(numeric),
                        label === "Time" && "sticky left-0 z-1 bg-surface",
                        // A set width, so hiding or showing addresses does
                        // not resize the columns.
                        label === "Account" && "w-[190px]",
                        // Room for a model name, which otherwise breaks at
                        // each hyphen beside an empty Result column.
                        label === "Model" && "w-[170px]",
                      )}
                    >
                      {label}
                    </th>
                  )}
                </For>
              </tr>
            </thead>
            <tbody class="max-md:block">
              <For each={rows().slice(0, limit())} keyed={(r) => r.id}>
                {(r) => (
                  <RequestRow
                    record={r()}
                    onOpen={() => {
                      setOpen(r());
                    }}
                  />
                )}
              </For>
            </tbody>
          </table>
        </div>
        <Show when={rows().length > limit()}>
          <Button
            class="mt-3.5"
            onClick={() => {
              setLimit((n) => n + pageSize);
            }}
          >
            Show {Math.min(pageSize, rows().length - limit())} more
          </Button>
        </Show>
      </Show>
      <Show when={props.total > props.requests.length}>
        <p class="mt-3 mb-2 text-[13px] leading-[1.6] text-muted">
          The latest {number(props.requests.length)} of{" "}
          {plural(props.total, "request")}
        </p>
      </Show>
      <RequestDetail
        record={open()}
        onClose={() => {
          setOpen(null);
        }}
      />
    </>
  );
}
