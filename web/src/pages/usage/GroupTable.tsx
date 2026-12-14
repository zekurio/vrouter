import { For, Show } from "solid-js";
import { compact, money, share, type Group } from "../../lib/usage";
import { cx } from "../../ui/classes";
import { ProviderBrand } from "../../ui/ProviderBrand";
import { series } from "./ChartMarks";
import { number, plural } from "./format";

// What a breakdown table groups the usage by.
export type GroupView = "model" | "key";
const groupHeading: Record<GroupView, string> = {
  model: "Model",
  key: "Key",
};

// Columns after the first are spaced on their left.
const head = (numeric: boolean) =>
  cx(
    "border-b border-border pb-2.75 pl-5.5 text-[12px] font-[450] whitespace-nowrap text-muted first:pl-0",
    numeric ? "text-right tabular-nums" : "text-left",
  );
const cell = (cost = false) =>
  cx(
    "pt-3.25 pb-2.75 pl-5.5 text-right whitespace-nowrap tabular-nums",
    cost ? "font-[550] text-text" : "text-subtle",
  );
// A phone restacks each row: the name and the cost, the bar, then the
// share, requests and tokens on one quiet line.
const wide = "max-sm:hidden";
const narrow = "hidden max-sm:block";

const unpriced = (g: Group) => g.measured > 0 && g.unpriced === g.measured;

// The quiet line under a row on a phone.
function counts(g: Group, total: number) {
  const part = unpriced(g) ? "" : share(g.cost, total);
  return [
    part,
    plural(g.requests, "request"),
    g.measured > 0 ? `${compact(g.tokens)} tokens` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

function GroupRow(props: {
  group: Group;
  view: GroupView;
  peak: number;
  total: number;
}) {
  const g = () => props.group;
  return (
    <tr
      class="border-b border-border last:border-b-0 max-sm:flex max-sm:flex-wrap max-sm:items-start max-sm:gap-x-4 max-sm:py-3"
      style={series(g().provider)}
    >
      <th
        scope="row"
        class="w-[55%] pt-3.25 pb-2.75 text-left font-medium max-sm:w-auto max-sm:min-w-0 max-sm:flex-1 max-sm:p-0"
      >
        <span class="flex items-center gap-2 wrap-anywhere">
          <Show when={props.view === "model"}>
            <ProviderBrand provider={g().provider} small />
          </Show>
          {g().name}
        </span>
        <Show when={props.peak > 0 && g().cost > 0}>
          <span
            class="mt-2.25 block h-0.75 min-w-0.75 rounded-[2px] bg-provider"
            style={{ width: `${(g().cost / props.peak) * 100}%` }}
          />
        </Show>
      </th>
      <td class={cx(cell(!unpriced(g())), "max-sm:p-0")}>
        {unpriced(g()) ? "Unpriced" : g().measured > 0 ? money(g().cost) : ""}
      </td>
      <td class={cx(cell(), wide)}>
        {unpriced(g()) ? "" : share(g().cost, props.total)}
      </td>
      <td class={cx(cell(), wide)}>{number(g().requests)}</td>
      <td class={cx(cell(), wide)}>
        {g().measured > 0 ? compact(g().tokens) : ""}
      </td>
      <td class={cx(narrow, "mt-1.5 basis-full text-[12px] text-muted")}>
        {counts(g(), props.total)}
      </td>
    </tr>
  );
}

// One breakdown of the usage, largest cost first, with a bar for each row.
export function GroupTable(props: {
  view: GroupView;
  groups: Group[];
  total: number;
}) {
  const peak = () => Math.max(...props.groups.map((g) => g.cost), 0);
  return (
    <table class="w-full border-collapse text-[13px] max-sm:block">
      <thead class="max-sm:hidden">
        <tr>
          <th scope="col" class={head(false)}>
            {groupHeading[props.view]}
          </th>
          <th scope="col" class={head(true)}>
            Cost
          </th>
          <th scope="col" class={head(true)}>
            Share
          </th>
          <th scope="col" class={head(true)}>
            Requests
          </th>
          <th scope="col" class={head(true)}>
            Tokens
          </th>
        </tr>
      </thead>
      <tbody class="max-sm:block">
        <For each={props.groups} keyed={(g) => `${g.provider}/${g.name}`}>
          {(g) => (
            <GroupRow
              group={g()}
              view={props.view}
              peak={peak()}
              total={props.total}
            />
          )}
        </For>
      </tbody>
    </table>
  );
}
