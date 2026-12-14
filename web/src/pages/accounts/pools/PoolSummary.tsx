import { createMemo, For, Show } from "solid-js";
import type { PoolForecast } from "../../../lib/poolForecast";
import { providerLabel, providerStyle } from "../../../lib/providers";
import type { Account } from "../../../lib/types";
import { PoolChart } from "./PoolChart";
import { burnLabel, rate, runsOut, span } from "./format";

type Stat = { label: string; value: string };

// When the headline window resets, led by what the projection gains there.
function nextReset(f: PoolForecast | null, reset: number, until: number) {
  const gain = Math.round(f?.jumps.find((j) => j.t === reset)?.gain ?? 0);
  if (until <= 0) return gain > 0 ? `+${gain}% due` : "Due";
  return gain > 0 ? `+${gain}% in ${span(until)}` : `In ${span(until)}`;
}

// The soonest reset of the accounts' headline windows, and the pool's other
// windows summed like the headline figure.
function windowsOf(accounts: Account[]) {
  const others = new Map<string, Stat & { left: number }>();
  let reset = Infinity;
  for (const a of accounts) {
    for (const w of a.windows ?? []) {
      if (w.label === a.window) {
        const at = new Date(w.resetAt ?? "").getTime();
        if (at < reset) reset = at;
        continue;
      }
      const pooled = others.get(w.id) ?? { label: w.label, value: "", left: 0 };
      pooled.left += w.remaining;
      others.set(w.id, pooled);
    }
  }
  return {
    reset,
    others: [...others.values()].map((w) => ({
      label: w.label,
      value: `${Math.round(w.left)}%`,
    })),
  };
}

// When the pool runs dry, when it next refills and by how much, and how fast
// it is spent. The chart shows the trend; these say when to act.
function poolStats(f: PoolForecast | null, reset: number) {
  const stats: Stat[] = [];
  if (f) stats.push({ label: "Pool empty", value: runsOut(f) });
  const until = reset - Date.now();
  if (Number.isFinite(until))
    stats.push({ label: "Next reset", value: nextReset(f, reset, until) });
  if (f) stats.push({ label: burnLabel[f.basis], value: rate(f.rate) });
  return stats;
}

// How much of the pool is left, as a share of one account's allowance per
// account that reports one.
function Headline(props: { accounts: Account[] }) {
  const known = createMemo(() =>
    props.accounts.filter((a) => a.remaining !== null),
  );
  const left = () => known().reduce((sum, a) => sum + (a.remaining ?? 0), 0);
  const weekly = () => known().every((a) => a.window === "Weekly window");
  return (
    <p class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 leading-none">
      <span class="text-[40px] font-semibold tracking-[-1.4px] tabular-nums max-sm:text-[36px]">
        {Math.round(left())}
        <small class="ml-0.5 text-[22px] font-medium tracking-[-0.5px] text-muted">
          %
        </small>
      </span>
      <span class="text-[14px] leading-[1.4] text-muted">
        of {known().length * 100}%{weekly() ? " weekly" : ""}
        {/* The sum covers only the accounts that report an allowance. */}
        <Show when={known().length < props.accounts.length}>
          {` · ${known().length} of ${props.accounts.length} accounts report`}
        </Show>
      </span>
    </p>
  );
}

// The top of a provider's panel: how much of the pool is left, when it runs
// dry and refills, and its chart. The panel's heading names the provider
// above it. Side by side when the panel is wide, stacked when it is not.
export function PoolSummary(props: {
  provider: string;
  accounts: Account[];
  forecast: PoolForecast | null;
}) {
  const reports = () => props.accounts.some((a) => a.remaining !== null);
  const windows = createMemo(() => windowsOf(props.accounts));
  const stats = createMemo(() => poolStats(props.forecast, windows().reset));
  return (
    <div class="@container" style={providerStyle(props.provider)}>
      <Show
        when={reports()}
        fallback={<p class="text-[13px] text-muted">Allowance not reported</p>}
      >
        <div class="grid gap-5 @min-[48rem]:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] @min-[48rem]:gap-10">
          <div class="min-w-0">
            <Headline accounts={props.accounts} />
            <Show when={stats().length > 0}>
              <dl class="mt-4.5 flex flex-wrap gap-x-7 gap-y-3">
                <For each={stats()} keyed={(s) => s.label}>
                  {(s) => (
                    <div>
                      <dt class="text-[12.5px] whitespace-nowrap text-muted">
                        {s().label}
                      </dt>
                      <dd class="mt-1 text-[15px] font-[550] whitespace-nowrap tabular-nums">
                        {s().value}
                      </dd>
                    </div>
                  )}
                </For>
              </dl>
            </Show>
            <Show when={windows().others.length > 0}>
              <p class="mt-3.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[12.5px] text-muted">
                <For each={windows().others} keyed={(w) => w.label}>
                  {(w) => (
                    <span class="whitespace-nowrap">
                      {w().label}{" "}
                      <span class="font-[550] text-subtle tabular-nums">
                        {w().value} left
                      </span>
                    </span>
                  )}
                </For>
              </p>
            </Show>
          </div>
          <Show when={props.forecast}>
            {(f) => (
              <PoolChart forecast={f()} label={providerLabel(props.provider)} />
            )}
          </Show>
        </div>
      </Show>
    </div>
  );
}
