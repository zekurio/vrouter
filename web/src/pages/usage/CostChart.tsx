import {
  Slider,
  SliderControl,
  SliderThumb,
  SliderTrack,
} from "@ui-sdk/solid/slider";
import { createMemo, createSignal, Show } from "solid-js";
import { providerLabel } from "../../lib/providers";
import { intervals, type Interval, type Usage } from "../../lib/usage";
import { Segmented } from "../../ui/Segmented";
import { ChartTip, createWidth } from "../../ui/chart";
import { ChartAxes, ChartBars, CostTip } from "./ChartMarks";
import {
  bucketText,
  chartScale,
  chartSummary,
  intervalLabel,
  SIZE,
} from "./chartScale";

const intervalOptions = intervals.map((value) => ({
  value,
  label: intervalLabel[value],
}));
// What Page Up and Page Down move by: about a day, a week, a month, a
// quarter.
const largeStep: Record<Interval, number> = {
  hour: 6,
  day: 7,
  week: 4,
  month: 3,
};

// Cost over time, stacked by provider. A cursor reads one bar: the mouse
// moves it, a tap or a drag places it, and arrow keys step it once the chart
// has focus. It is a UI SDK slider, so screen readers hear each bar.
export function CostChart(props: { usage: Usage }) {
  const frame = createWidth();
  const [chosen, setChosen] = createSignal<Interval | null>(null);
  const [cursor, setCursor] = createSignal<number | null>(null);
  const [hovering, setHovering] = createSignal(false);
  const [focused, setFocused] = createSignal(false);
  // A finger covers the chart around the bar it reads, so its readout goes
  // above the chart.
  const [touch, setTouch] = createSignal(false);

  const interval = () =>
    chosen() ?? (props.usage.recent ? "hour" : ("day" as const));
  const buckets = () => props.usage.series[interval()];
  const providers = createMemo(() =>
    props.usage.providers.filter((p) => p.cost > 0),
  );
  const scale = createMemo(() =>
    chartScale(buckets(), providers(), frame.width()),
  );
  const last = () => Math.max(buckets().length - 1, 0);
  const index = () => Math.min(Math.max(cursor() ?? last(), 0), last());
  const at = () => buckets()[index()];
  const active = () => hovering() || focused();

  const hover = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    if (event.pointerType !== "mouse") return;
    const box = event.currentTarget.getBoundingClientRect();
    setCursor(Math.floor((event.clientX - box.left) / (scale().band || 1)));
    setHovering(true);
  };

  return (
    <figure class="min-w-0">
      <figcaption class="mb-3.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-3 text-[15px] font-semibold">
        Cost
        {/* On a phone the intervals take a row of their own, so none is cut
            off. */}
        <div class="max-sm:w-full">
          <Segmented
            label="Chart interval"
            inset
            fill
            value={interval()}
            options={intervalOptions}
            onChange={(value) => {
              setCursor(null);
              setChosen(value);
            }}
          />
        </div>
      </figcaption>
      <p class="sr-only">{chartSummary(buckets(), interval(), scale())}</p>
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
            <Show when={active()}>
              <rect
                class="fill-hover"
                x={SIZE.left + scale().band * index()}
                y={SIZE.top}
                width={scale().band}
                height={scale().plot}
              />
            </Show>
            <ChartAxes
              scale={scale()}
              buckets={buckets()}
              interval={interval()}
            />
            <ChartBars
              scale={scale()}
              buckets={buckets()}
              providers={providers()}
            />
          </svg>
          <Slider
            class="absolute inset-y-0"
            style={{ left: `${SIZE.left}px`, right: `${SIZE.right}px` }}
            value={index()}
            min={0}
            max={Math.max(last(), 1)}
            step={1}
            largeStep={largeStep[interval()]}
            format={(i: number) =>
              bucketText(buckets()[i], interval(), providers(), providerLabel)
            }
            onValueChange={(next) => {
              if (typeof next === "number") setCursor(Math.min(next, last()));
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
              // phone scrolling the page when a swipe starts on the chart.
              // Vertical swipes scroll; sideways drags still move the cursor.
              class="absolute inset-0 touch-pan-y!"
              onPointerDown={(event: PointerEvent) => {
                setTouch(event.pointerType !== "mouse");
              }}
              onPointerMove={hover}
              onPointerLeave={() => {
                setHovering(false);
              }}
            >
              {/* Inset by half a bar, so each step lands on a bar's middle. */}
              <SliderTrack
                class="h-full"
                style={{ "margin-inline": `${scale().band / 2}px` }}
              >
                <SliderThumb
                  class="top-0 h-full rounded-sm has-focus-visible:outline-2 has-focus-visible:outline-accent"
                  style={{ width: `${Math.max(scale().band, 6)}px` }}
                  aria-label={`${intervalLabel[interval()]} cost`}
                />
              </SliderTrack>
            </SliderControl>
          </Slider>
          <Show when={active() ? at() : undefined}>
            {(bucket) => (
              <ChartTip
                x={scale().x(index())}
                width={frame.width()}
                above={touch()}
              >
                <CostTip
                  scale={scale()}
                  at={bucket()}
                  interval={interval()}
                  providers={providers()}
                />
              </ChartTip>
            )}
          </Show>
        </Show>
      </div>
    </figure>
  );
}
