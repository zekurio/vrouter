import {
  Slider,
  SliderControl,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/solid/slider";
import { createMemo, createSignal, Show } from "solid-js";
import { poolValue, type PoolForecast } from "../../../lib/poolForecast";
import { dayLabel } from "../../../lib/usage";
import { ChartTip, createWidth, tipRow, tipValue } from "../../../ui/chart";
import { chartScale, cursorSteps, moment, SIZE } from "./chartScale";
import { ChartGrid, ChartLines, Crosshair } from "./ChartMarks";
import { rate } from "./format";

const recordedKey = "h-0.5 w-3.5 rounded-full bg-provider";
const projectedKey = "w-3.5 border-t-2 border-dashed border-provider";

// What the chart says at a time, for the readout and screen readers.
function reading(f: PoolForecast, t: number) {
  const value = poolValue(f, t);
  if (value === null) return `${moment(t)}: not recorded`;
  return `${moment(t)}: ${Math.round(value)}% ${t <= f.now ? "recorded" : "projected"}`;
}

// The chart in a few sentences, for screen readers.
function summary(f: PoolForecast, label: string) {
  const first = f.recorded[0]?.v;
  const now = Math.round(f.projected[0]?.v ?? 0);
  const past =
    first === undefined
      ? `${now}% now.`
      : `${Math.round(first)}% on ${dayLabel(f.from)}, ${now}% now.`;
  const ahead =
    f.empty === null
      ? `Projected to last past ${dayLabel(f.to)}`
      : `Projected to run dry ${moment(f.empty)}`;
  const resets = f.jumps
    .filter((j) => j.t > f.now && j.gain >= 1)
    .slice(0, 3)
    .map((j) => `+${Math.round(j.gain)}% ${moment(j.t)}`);
  return [
    `${label} allowance, out of ${f.top}%: ${past}`,
    `${ahead} at ${rate(f.rate)}.`,
    resets.length > 0 ? `Resets add ${resets.join(", ")}.` : "",
  ].join(" ");
}

// What the readout says about the moment under the cursor.
function Reading(props: { forecast: PoolForecast; at: number }) {
  const value = () => poolValue(props.forecast, props.at);
  const past = () => props.at <= props.forecast.now;
  return (
    <>
      <p>{moment(props.at)}</p>
      <div class={tipRow}>
        <i class={past() ? recordedKey : projectedKey} />
        <Show when={value() !== null} fallback="Not recorded">
          <strong class={tipValue}>{Math.round(value() ?? 0)}%</strong>
          {past() ? "Recorded" : "Projected"}
        </Show>
      </div>
    </>
  );
}

// The pool's allowance over time: recorded up to now, projected after. A
// cursor reads any moment: the pointer moves it, a press or a tap places it,
// and arrow keys step it once the chart has focus. It is a UI SDK slider, so
// screen readers hear each moment's reading.
export function PoolChart(props: {
  forecast: PoolForecast;
  // The provider, for the chart's accessible name.
  label: string;
}) {
  const frame = createWidth();
  const [cursor, setCursor] = createSignal<number | null>(null);
  const [hovering, setHovering] = createSignal(false);
  const [focused, setFocused] = createSignal(false);
  // A finger covers the chart around the moment it reads, so its readout
  // goes above the chart.
  const [touch, setTouch] = createSignal(false);
  const scale = createMemo(() => chartScale(props.forecast, frame.width()));
  // The slider's bounds and value sit on whole steps. A range input snaps
  // its value to min plus a whole number of steps, so bounds that move with
  // every reload would make it rewrite the value under the slider.
  const range = createMemo(() => {
    const f = props.forecast;
    const { step, large } = cursorSteps(f);
    return {
      step,
      large,
      min: Math.floor(f.from / step) * step,
      max: Math.ceil(f.to / step) * step,
    };
  });
  const value = () => {
    const r = range();
    const t = Math.round((cursor() ?? props.forecast.now) / r.step) * r.step;
    return Math.min(Math.max(t, r.min), r.max);
  };
  // The moment the cursor reads, within the chart.
  const at = () =>
    Math.min(Math.max(value(), props.forecast.from), props.forecast.to);
  const active = () => hovering() || focused();

  const hover = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    const f = props.forecast;
    const share = (event.clientX - box.left) / Math.max(box.width, 1);
    setCursor(f.from + Math.min(Math.max(share, 0), 1) * (f.to - f.from));
    setHovering(true);
  };

  return (
    <figure class="min-w-0">
      <div
        ref={frame.ref}
        class="relative"
        style={{ height: `${SIZE.height}px` }}
      >
        <Show when={frame.width() > 0}>
          <svg
            class="block overflow-visible"
            width={frame.width()}
            height={SIZE.height}
            aria-hidden="true"
          >
            <ChartGrid forecast={props.forecast} scale={scale()} />
            <ChartLines forecast={props.forecast} scale={scale()} />
            <Show when={active()}>
              <Crosshair forecast={props.forecast} scale={scale()} at={at()} />
            </Show>
          </svg>
          <Slider
            class="absolute inset-y-0"
            style={{ left: `${SIZE.left}px`, right: `${SIZE.right}px` }}
            value={value()}
            min={range().min}
            max={range().max}
            step={range().step}
            largeStep={range().large}
            format={(t: number) => reading(props.forecast, t)}
            onValueChange={(next) => {
              if (typeof next === "number") setCursor(next);
            }}
            onFocusIn={() => {
              setFocused(true);
            }}
            onFocusOut={() => {
              setFocused(false);
            }}
            onKeyDown={() => {
              setTouch(false);
            }}
          >
            <SliderControl
              // UI SDK sets touch-action: none inline, which would stop a
              // phone scrolling the page over the chart. Vertical swipes
              // scroll; sideways drags and taps still move the cursor.
              class="absolute inset-0 touch-pan-y!"
              onPointerDown={(event: PointerEvent) => {
                setTouch(event.pointerType !== "mouse");
              }}
              onPointerMove={hover}
              onPointerLeave={() => {
                setHovering(false);
              }}
            >
              <SliderTrack class="h-full">
                <SliderThumb
                  class="h-[calc(100%-50px)] w-2.5 rounded-sm has-focus-visible:outline-2 has-focus-visible:outline-accent"
                  aria-label={`${props.label} allowance over time`}
                />
              </SliderTrack>
            </SliderControl>
          </Slider>
          <Show when={active()}>
            <ChartTip x={scale().x(at())} width={frame.width()} above={touch()}>
              <Reading forecast={props.forecast} at={at()} />
            </ChartTip>
          </Show>
        </Show>
      </div>
      <figcaption class="mt-2 flex flex-wrap items-center gap-x-4.5 gap-y-1 text-[12px] text-muted">
        <span class="sr-only">{summary(props.forecast, props.label)}</span>
        <Show when={props.forecast.recorded.length > 1}>
          <span class="flex items-center gap-1.75" aria-hidden="true">
            <i class={recordedKey} />
            Recorded
          </span>
        </Show>
        <span class="flex items-center gap-1.75" aria-hidden="true">
          <i class={projectedKey} />
          Projected
        </span>
      </figcaption>
    </figure>
  );
}
