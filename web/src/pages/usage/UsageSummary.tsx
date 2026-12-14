import { For, Show } from "solid-js";
import { providerLabel } from "../../lib/providers";
import {
  compact,
  money,
  share,
  type Group,
  type Tally,
  type Usage,
} from "../../lib/usage";
import { cx, panelFrame } from "../../ui/classes";
import { ProviderBrand } from "../../ui/ProviderBrand";
import { CostChart } from "./CostChart";
import { series, seriesKey } from "./ChartMarks";
import { number, plural } from "./format";

const caption = "text-[13px] leading-[1.6] text-muted";
// Each usage panel after the first sits 12px below the one before. Callers
// set the padding.
export const nextPanel = `${panelFrame} mt-3`;

// One provider's spend. A phone keeps it to the line with the cost and a
// quiet second line that never wraps.
function ProviderRow(props: { group: Group; total: number }) {
  const part = () => share(props.group.cost, props.total);
  return (
    <li
      class="grid grid-cols-[auto_auto_auto_1fr_auto] items-center gap-x-2.25 text-[14px] max-sm:grid-cols-[auto_auto_1fr_auto]"
      style={series(props.group.provider)}
    >
      <span class={seriesKey} aria-hidden="true" />
      <ProviderBrand provider={props.group.provider} small />
      <strong class="font-[550]">{providerLabel(props.group.provider)}</strong>
      <span class="text-[12px] text-muted max-sm:hidden">
        {plural(props.group.requests, "request")}
      </span>
      <b class="font-[550] tabular-nums">{money(props.group.cost)}</b>
      <p class="col-span-full mt-1.25 truncate text-[12px] text-muted">
        {[
          part() && `${part()} of cost`,
          `${compact(props.group.tokens)} tokens`,
        ]
          .filter(Boolean)
          .join(" · ")}
        <span class="sm:hidden">
          {` · ${plural(props.group.requests, "request")}`}
        </span>
      </p>
    </li>
  );
}

// The total at list price, its split by provider, and the chart.
export function UsageSummary(props: { usage: Usage; total: Tally }) {
  return (
    <section
      aria-label="Cost"
      class={cx(
        panelFrame,
        "grid grid-cols-[minmax(0,320px)_minmax(0,1fr)] gap-x-14 gap-y-7 px-6 pt-6 pb-5.5 max-lg:grid-cols-[minmax(0,1fr)] max-sm:px-4.5 max-sm:pt-5",
      )}
    >
      <div>
        <p class="text-[52px] leading-[1.05] font-semibold tracking-[-1.8px] max-sm:text-[40px]">
          {money(props.total.cost)}
        </p>
        <p class={cx(caption, "mt-2.5")}>
          {plural(props.total.requests, "request")} at API list price
          <Show when={props.total.unpriced > 0}>
            <span class="block">{number(props.total.unpriced)} unpriced</span>
          </Show>
        </p>
        <ul class="mt-7 grid gap-4.5 border-t border-border pt-5.5 max-sm:mt-5 max-sm:gap-3.5 max-sm:pt-4.5">
          <For each={props.usage.providers} keyed={(p) => p.name}>
            {(p) => <ProviderRow group={p()} total={props.total.cost} />}
          </For>
        </ul>
      </div>
      <CostChart usage={props.usage} />
    </section>
  );
}

// The five token and savings totals. Five columns where they fit; on a
// phone one row each, label and figure, so none is left alone and no label
// wraps.
export function UsageTotals(props: { total: Tally }) {
  const totals = () => [
    ["Tokens", compact(props.total.tokens)],
    ["Cached input", compact(props.total.cached)],
    ["Uncached input", compact(props.total.uncached)],
    ["Output", compact(props.total.output)],
    ["Cache savings", money(props.total.saved)],
  ];
  return (
    <dl
      class={cx(
        nextPanel,
        "grid grid-cols-5 gap-5 px-6 py-5.5 max-sm:grid-cols-1 max-sm:gap-0 max-sm:px-4.5 max-sm:py-2",
      )}
    >
      <For each={totals()} keyed={false}>
        {(item, i) => (
          <div
            class={cx(
              i > 0 && "border-l border-border pl-5",
              "max-sm:flex max-sm:min-h-11 max-sm:items-baseline max-sm:justify-between max-sm:gap-4 max-sm:border-l-0 max-sm:py-2.5 max-sm:pl-0",
              i > 0 && "max-sm:border-t",
            )}
          >
            <dt class="text-[13px] whitespace-nowrap text-muted">
              {item()[0]}
            </dt>
            <dd class="mt-2 text-[24px] font-semibold tracking-[-0.6px] max-sm:mt-0 max-sm:text-[17px] max-sm:tracking-[-0.2px]">
              {item()[1]}
            </dd>
          </div>
        )}
      </For>
    </dl>
  );
}
