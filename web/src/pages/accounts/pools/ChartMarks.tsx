import { For, Show } from "solid-js";
import { poolValue, type PoolForecast } from "../../../lib/poolForecast";
import { axisText } from "../../../ui/chart";
import {
  areaPath,
  jumpLabels,
  linePath,
  SIZE,
  timeTicks,
  type Scale,
} from "./chartScale";

const stroke =
  "fill-none stroke-provider [stroke-linecap:round] [stroke-linejoin:round]";

type MarkProps = { forecast: PoolForecast; scale: Scale };

// Gridlines with share labels, day or hour boundaries, and the Now line.
export function ChartGrid(props: MarkProps) {
  const ticks = () => timeTicks(props.forecast, props.scale);
  // A boundary right beside the Now line would read as a double line.
  const apart = (t: number) =>
    Math.abs(props.scale.x(t) - props.scale.x(props.forecast.now)) >= 8;
  const bottom = () => SIZE.top + props.scale.plot;
  const nowX = () => props.scale.x(props.forecast.now);
  return (
    <>
      <For each={[0, props.forecast.top / 2, props.forecast.top]}>
        {(v) => (
          <>
            <line
              class="stroke-border"
              x1={SIZE.left}
              x2={props.scale.width - SIZE.right}
              y1={props.scale.y(v)}
              y2={props.scale.y(v)}
            />
            <text
              class={axisText}
              x={SIZE.left - 8}
              y={props.scale.y(v) + 3.5}
              text-anchor="end"
            >
              {Math.round(v)}%
            </text>
          </>
        )}
      </For>
      <For each={ticks().lines.filter((t) => apart(t))}>
        {(t) => (
          <line
            class="stroke-border"
            x1={props.scale.x(t)}
            x2={props.scale.x(t)}
            y1={SIZE.top}
            y2={bottom()}
          />
        )}
      </For>
      <For each={ticks().labels} keyed={(l) => l.t}>
        {(label) => (
          <text
            class={axisText}
            x={props.scale.x(label().t)}
            y={SIZE.height - 5}
            text-anchor="middle"
          >
            {label().text}
          </text>
        )}
      </For>
      <line
        class="stroke-muted"
        stroke-opacity={0.5}
        x1={nowX()}
        x2={nowX()}
        y1={SIZE.top - 6}
        y2={bottom()}
      />
      <text class={axisText} x={nowX()} y={SIZE.top - 11} text-anchor="middle">
        Now
      </text>
    </>
  );
}

// The recorded line and its wash, the dashed projection, the rises, where
// the pool runs dry, and the current share.
export function ChartLines(props: MarkProps) {
  const f = () => props.forecast;
  const s = () => props.scale;
  const current = () => f().projected[0]?.v ?? 0;
  return (
    <>
      <path class="fill-provider/10" d={areaPath(f().recorded, s())} />
      <path class="fill-provider/4" d={areaPath(f().projected, s())} />
      <path class={stroke} stroke-width={2} d={linePath(f().recorded, s())} />
      <path
        class={stroke}
        stroke-width={2}
        stroke-dasharray="3 5"
        d={linePath(f().projected, s())}
      />
      <For each={jumpLabels(f(), s())} keyed={(j) => j.t}>
        {(j) => (
          <text
            class="fill-muted text-[10.5px] tabular-nums"
            x={s().x(j().t)}
            y={Math.max(s().y(j().v) - 7, 10)}
            text-anchor="middle"
          >
            +{Math.round(j().gain)}%
          </text>
        )}
      </For>
      <Show when={f().empty !== null && (f().empty ?? 0) > f().now}>
        <circle
          class="fill-surface stroke-provider"
          stroke-width={2}
          cx={s().x(f().empty ?? 0)}
          cy={s().y(0)}
          r={4}
        />
      </Show>
      <circle
        class="fill-provider stroke-surface"
        stroke-width={2}
        cx={s().x(f().now)}
        cy={s().y(current())}
        r={4}
      />
    </>
  );
}

// The line and point the cursor reads.
export function Crosshair(props: MarkProps & { at: number }) {
  const value = () => poolValue(props.forecast, props.at);
  const x = () => props.scale.x(props.at);
  return (
    <>
      <line
        class="stroke-muted"
        x1={x()}
        x2={x()}
        y1={SIZE.top}
        y2={SIZE.top + props.scale.plot}
      />
      <Show when={value() !== null}>
        <circle
          class="fill-provider stroke-surface"
          stroke-width={2}
          cx={x()}
          cy={props.scale.y(value() ?? 0)}
          r={4}
        />
      </Show>
    </>
  );
}
