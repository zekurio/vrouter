// Pieces the charts share: the axis text, the width a chart draws to, and
// the readout for what is under the cursor.
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, onSettled } from "solid-js";

export const axisText = "fill-muted text-[11px] tabular-nums";

// The width of an element, kept up to date as its container resizes.
export function createWidth() {
  const [width, setWidth] = createSignal(0);
  let node: HTMLElement | undefined;
  onSettled(() => {
    if (!node) return undefined;
    const target = node;
    const observer = new ResizeObserver(() => {
      setWidth(target.clientWidth);
    });
    observer.observe(target);
    return () => {
      observer.disconnect();
    };
  });
  return {
    width,
    ref: (el: HTMLElement) => {
      node = el;
    },
  };
}

export const tipRow = "flex items-center gap-1.75";
export const tipValue = "font-[550] text-text tabular-nums";

// Room kept between the readout and the cursor or the chart's edge.
const GAP = 12;

// Where the readout goes in its chart, which is its offset parent. Beside
// the cursor, on whichever side fits, for a mouse or the keyboard. Above
// the chart for a finger, which covers what is under and beside it, or
// below when the window has no room above. Either way it stays inside the
// chart's width, so it never leaves the window.
function place(tip: HTMLElement, x: number, width: number, above: boolean) {
  const w = tip.offsetWidth;
  const h = tip.offsetHeight;
  const clamp = (left: number) => Math.min(Math.max(left, 0), width - w);
  if (!above) {
    const right = x + GAP;
    tip.style.left = `${clamp(right + w <= width ? right : x - GAP - w)}px`;
    tip.style.top = "6px";
    return;
  }
  const frame = tip.offsetParent?.getBoundingClientRect();
  const room = frame ? frame.top : Infinity;
  tip.style.left = `${clamp(x - w / 2)}px`;
  tip.style.top =
    room >= h + GAP + 8 ? `${-h - GAP}px` : `${(frame?.height ?? 0) + GAP}px`;
}

// The readout for what the cursor reads at x. Screen readers hear the same from the
// chart's slider, so it is hidden from them.
export function ChartTip(props: {
  x: number;
  width: number;
  // Placed clear of a finger on the chart.
  above: boolean;
  children: JSX.Element;
}) {
  let tip: HTMLDivElement | undefined;
  createEffect(
    () => ({ x: props.x, width: props.width, above: props.above }),
    (at) => {
      if (tip) place(tip, at.x, at.width, at.above);
    },
  );
  return (
    <div
      ref={(el: HTMLDivElement) => {
        tip = el;
      }}
      class="pointer-events-none absolute top-0 left-0 z-2 grid w-max max-w-full gap-1.5 rounded-[10px] border border-line bg-control px-3 py-2.5 text-[12px] text-muted shadow-[0_10px_30px_#0006] light:shadow-[0_10px_30px_#0000001f]"
      aria-hidden="true"
    >
      {props.children}
    </div>
  );
}
