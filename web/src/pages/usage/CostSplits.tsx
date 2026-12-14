// The cost split by type and by tier.
import type { JSX } from "@solidjs/web";
import { createMemo, For } from "solid-js";
import { providerLabel } from "../../lib/providers";
import { speedLabel, speeds } from "../../lib/telemetry";
import {
  costTypeLabel,
  costTypes,
  money,
  type Tally,
  type Usage,
} from "../../lib/usage";
import { cx } from "../../ui/classes";
import { series } from "./ChartMarks";
import { nextPanel } from "./UsageSummary";

export const sectionHeading = "text-[15px] font-semibold";

// Grey steps for cost types, the provider colour for premium speeds, and
// stripes for the fastest.
const tones = {
  input: "bg-[color-mix(in_srgb,var(--color-text)_30%,var(--color-surface))]",
  read: "bg-[color-mix(in_srgb,var(--color-text)_50%,var(--color-surface))]",
  write: "bg-[color-mix(in_srgb,var(--color-text)_72%,var(--color-surface))]",
  output: "bg-text",
  standard:
    "bg-[color-mix(in_srgb,var(--color-text)_30%,var(--color-surface))]",
  premium: "bg-provider",
  ultrafast:
    "bg-[repeating-linear-gradient(135deg,var(--color-provider)_0_2px,transparent_2px_4px)]",
};

type Part = {
  key: string;
  label: string;
  cost: number;
  // Colours the segment and its legend key.
  tone: keyof typeof tones;
  style?: JSX.CSSProperties;
};

const sum = (costs: Record<string, number>) =>
  Object.values(costs).reduce((a, b) => a + b, 0);

function typeParts(total: Tally): Part[] {
  return costTypes
    .filter((type) => total.byType[type] > 0)
    .map((type) => ({
      key: type,
      label: costTypeLabel[type],
      cost: total.byType[type],
      tone: type,
    }));
}

function tierParts(usage: Usage, total: Tally): Part[] {
  // Premium spend splits by provider, in the chart's order and colours.
  const premium = speeds.flatMap((speed) =>
    usage.providers.flatMap((p): Part[] => {
      const cost = total.byTier[speed][p.name] ?? 0;
      if (cost <= 0) return [];
      return [
        {
          key: `${speed}/${p.name}`,
          label: `${providerLabel(p.provider)} ${speedLabel[speed].toLowerCase()}`,
          cost,
          tone: speed === "ultrafast" ? "ultrafast" : "premium",
          style: series(p.provider),
        },
      ];
    }),
  );
  const standard: Part = {
    key: "standard",
    label: "Standard",
    cost: sum(total.byTier.standard),
    tone: "standard",
  };
  // Listed at zero, so no premium spend reads as checked.
  const none: Part = { key: "fast", label: "Fast", cost: 0, tone: "premium" };
  return [standard, ...(premium.length > 0 ? premium : [none])];
}

export function CostSplits(props: { usage: Usage; total: Tally }) {
  const types = createMemo(() => typeParts(props.total));
  const tiers = createMemo(() => tierParts(props.usage, props.total));
  return (
    <div
      class={cx(
        nextPanel,
        "grid grid-cols-2 gap-x-14 gap-y-6.5 px-6 pt-5.5 pb-6 max-lg:grid-cols-1 max-sm:px-4.5 max-sm:pt-4.5 max-sm:pb-5",
      )}
    >
      <CostSplit title="Cost by type" parts={types()} />
      <CostSplit title="Cost by tier" parts={tiers()} />
    </div>
  );
}

function CostSplit(props: { title: string; parts: Part[] }) {
  return (
    <section aria-label={props.title}>
      <h2 class={sectionHeading}>{props.title}</h2>
      <div class="mt-4 flex h-2.5 gap-0.5" aria-hidden="true">
        <For each={props.parts.filter((p) => p.cost > 0)} keyed={(p) => p.key}>
          {(p) => (
            <span
              class={cx(
                "min-w-0.5 basis-0 rounded-[2px] first:rounded-l-[5px] last:rounded-r-[5px]",
                tones[p().tone],
              )}
              style={{ ...p().style, "flex-grow": p().cost }}
            />
          )}
        </For>
      </div>
      <ul class="mt-3.5 flex flex-wrap gap-x-5.5 gap-y-2 text-[13px] text-muted">
        <For each={props.parts} keyed={(p) => p.key}>
          {(p) => (
            <li class="flex items-center gap-1.75">
              <span
                class={cx("size-2 rounded-[2px]", tones[p().tone])}
                style={p().style}
              />
              {p().label}
              <strong class="font-[550] text-text tabular-nums">
                {money(p().cost)}
              </strong>
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}
