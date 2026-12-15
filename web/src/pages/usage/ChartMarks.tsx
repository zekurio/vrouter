// What the cost chart draws: the axes, the stacked bars and the readout.
import { For, Show } from "solid-js";
import { providerLabel, providerStyle } from "../../lib/providers";
import { money, type Bucket, type Group, type Interval } from "../../lib/usage";
import { axisText, tipRow, tipValue } from "../../ui/chart";
import {
  axisLabel,
  labelled,
  segment,
  shortMoney,
  SIZE,
  tipLabel,
  type Scale,
} from "./chartScale";
import { plural } from "./format";

// Chart series follow the provider, so a provider keeps its colour in every
// view.
export const series = providerStyle;
// The dot that names a series, in its provider's colour.
export const seriesKey = "size-2 shrink-0 rounded-full bg-provider";

// Grid lines with cost labels, time labels under the plot, and the cost of
// the tallest bar over it.
export function ChartAxes(props: {
  scale: Scale;
  buckets: Bucket[];
  interval: Interval;
}) {
  return (
    <>
      <For each={props.scale.ticks}>
        {(tick) => (
          <>
            <line
              class="stroke-border"
              x1={SIZE.left}
              x2={props.scale.width - SIZE.right}
              y1={props.scale.y(tick)}
              y2={props.scale.y(tick)}
            />
            <text
              class={axisText}
              x={SIZE.left - 10}
              y={props.scale.y(tick) + 3.5}
              text-anchor="end"
            >
              {shortMoney(tick)}
            </text>
          </>
        )}
      </For>
      <For
        each={labelled(props.buckets.length, props.scale.band, props.interval)}
      >
        {(i) => (
          <text
            class={axisText}
            x={props.scale.x(i)}
            y={SIZE.height - 5}
            text-anchor="middle"
          >
            {axisLabel[props.interval](props.buckets[i]?.start ?? 0)}
          </text>
        )}
      </For>
      <Show when={props.scale.peak > 0}>
        <text
          class="fill-subtle text-[11px] font-medium tabular-nums"
          x={props.scale.x(props.scale.peakAt)}
          y={props.scale.y(props.scale.peak) - 7}
          text-anchor="middle"
        >
          {shortMoney(props.scale.peak)}
        </text>
      </Show>
    </>
  );
}

type Piece = { key: string; provider: string; d: string };

// Every bar segment, bottom up. Any cost shows, and stacked segments keep a
// gap between them.
function pieces(scale: Scale, buckets: Bucket[], providers: Group[]) {
  const base = scale.y(0);
  return buckets.flatMap((b, i) => {
    const parts = providers.filter((p) => (b.byProvider[p.name] ?? 0) > 0);
    let floor = base;
    return parts.map((p, n): Piece => {
      const height = Math.max(base - scale.y(b.byProvider[p.name] ?? 0), 2);
      const gap = n > 0 && height > 3 ? 2 : 0;
      floor -= height;
      const box = {
        x: scale.x(i) - scale.bar / 2,
        y: floor,
        width: scale.bar,
        height: height - gap,
      };
      return {
        key: `${b.start}/${p.name}`,
        provider: p.provider,
        d: segment(box, n === parts.length - 1 ? 4 : 0),
      };
    });
  });
}

// One stack of provider segments per bucket.
export function ChartBars(props: {
  scale: Scale;
  buckets: Bucket[];
  providers: Group[];
}) {
  return (
    <For
      each={pieces(props.scale, props.buckets, props.providers)}
      keyed={(p) => p.key}
    >
      {(piece) => (
        <path
          class="fill-provider"
          style={series(piece().provider)}
          d={piece().d}
        />
      )}
    </For>
  );
}

// The bucket's period and requests, then each provider that cost something.
export function CostTip(props: {
  scale: Scale;
  at: Bucket;
  interval: Interval;
  providers: Group[];
}) {
  const spent = () =>
    props.providers.filter((p) => (props.at.byProvider[p.name] ?? 0) > 0);
  return (
    <>
      <p>
        {tipLabel[props.interval](props.at.start)}
        {props.at.requests > 0 && ` · ${plural(props.at.requests, "request")}`}
      </p>
      <Show when={props.at.requests === 0}>
        <p class="text-text">No requests</p>
      </Show>
      <For each={spent()}>
        {(p) => (
          <div class={tipRow} style={series(p.provider)}>
            <span class={seriesKey} />
            <strong class={tipValue}>
              {money(props.at.byProvider[p.name] ?? 0)}
            </strong>
            {providerLabel(p.provider)}
          </div>
        )}
      </For>
      <Show when={spent().length > 1}>
        <div class={tipRow}>
          <strong class={tipValue}>{money(props.scale.sum(props.at))}</strong>
          Total
        </div>
      </Show>
    </>
  );
}
