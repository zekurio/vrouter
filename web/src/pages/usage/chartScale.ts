// The cost chart's geometry and labels.
import {
  dayLabel,
  hourLabel,
  money,
  monthLabel,
  type Bucket,
  type Group,
  type Interval,
} from "../../lib/usage";
import { plural } from "./format";

// The top margin leaves room for the label over the tallest bar.
export const SIZE = { height: 210, left: 46, right: 10, top: 22, bottom: 24 };
// The thickest a bar gets, so a short range does not draw blocks.
const MAX_BAR = 24;
// The least room an axis label gets, by interval.
const labelRoom: Record<Interval, number> = {
  hour: 52,
  day: 60,
  week: 60,
  month: 76,
};

// A round step that splits the range into about three intervals.
function tickStep(max: number) {
  const rough = max / 3;
  const power = 10 ** Math.floor(Math.log10(rough));
  const unit = rough / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}
// Short amounts in the reader's currency format, as the totals use.
export const shortMoney = (value: number) =>
  value.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumSignificantDigits: value < 1 ? 2 : 3,
  });

const DAY = 24 * 3600e3;
export const intervalLabel: Record<Interval, string> = {
  hour: "Hourly",
  day: "Daily",
  week: "Weekly",
  month: "Monthly",
};
export const axisLabel: Record<Interval, (time: number) => string> = {
  hour: hourLabel,
  day: dayLabel,
  week: dayLabel,
  month: monthLabel,
};
export const tipLabel: Record<Interval, (time: number) => string> = {
  hour: (time) => `${dayLabel(time)}, ${hourLabel(time)}`,
  day: dayLabel,
  // Noon of the last day, so a daylight-saving shift cannot move the date.
  week: (time) => `${dayLabel(time)} – ${dayLabel(time + 6.5 * DAY)}`,
  month: monthLabel,
};

type Box = { x: number; y: number; width: number; height: number };

// A bar segment. Only the end of a stack is rounded.
export function segment({ x, y, width: w, height: h }: Box, radius: number) {
  const r = Math.min(radius, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

// Where the buckets and costs land in a chart of the given width.
export function chartScale(
  buckets: Bucket[],
  providers: Group[],
  width: number,
) {
  const sum = (b: Bucket) =>
    providers.reduce((n, p) => n + (b.byProvider[p.name] ?? 0), 0);
  const totals = buckets.map((b) => sum(b));
  const peak = Math.max(...totals, 0);
  const step = tickStep(peak || 1);
  const top = Math.ceil((peak || 1) / step) * step;
  const ticks = Array.from(
    { length: Math.round(top / step) + 1 },
    (_, i) => i * step,
  );
  const inner = Math.max(width - SIZE.left - SIZE.right, 0);
  const plot = SIZE.height - SIZE.top - SIZE.bottom;
  const band = inner / Math.max(buckets.length, 1);
  const bar = Math.min(Math.max(band - 2, 1), MAX_BAR);
  const x = (i: number) => SIZE.left + band * (i + 0.5);
  const y = (value: number) => SIZE.top + plot * (1 - value / top);
  return {
    sum,
    peak,
    peakAt: totals.indexOf(peak),
    ticks,
    plot,
    band,
    bar,
    x,
    y,
    width,
  };
}
export type Scale = ReturnType<typeof chartScale>;

// The buckets that get a time label: every few, counted back from the
// newest, so the latest bucket is always named and labels keep their room.
export function labelled(count: number, band: number, interval: Interval) {
  const every = Math.max(1, Math.ceil(labelRoom[interval] / (band || 1)));
  return Array.from({ length: count }, (_, i) => i).filter(
    (i) => (count - 1 - i) % every === 0,
  );
}

// What a screen reader hears for one bucket as the chart's slider moves.
export function bucketText(
  bucket: Bucket | undefined,
  interval: Interval,
  providers: Group[],
  label: (provider: string) => string,
) {
  if (!bucket) return "";
  const when = tipLabel[interval](bucket.start);
  if (bucket.requests === 0) return `${when}: no requests`;
  const spent = providers
    .filter((p) => (bucket.byProvider[p.name] ?? 0) > 0)
    .map(
      (p) => `${label(p.provider)} ${money(bucket.byProvider[p.name] ?? 0)}`,
    );
  const total = providers.reduce(
    (n, p) => n + (bucket.byProvider[p.name] ?? 0),
    0,
  );
  return [
    `${when}: ${money(total)}, ${plural(bucket.requests, "request")}`,
    ...spent,
  ].join(". ");
}

// The chart in a sentence: the range, its total and its busiest bucket.
export function chartSummary(
  buckets: Bucket[],
  interval: Interval,
  scale: Scale,
) {
  const first = buckets[0];
  const last = buckets.at(-1);
  if (!first || !last) return "";
  const total = buckets.reduce((n, b) => n + scale.sum(b), 0);
  const peakAt = buckets[scale.peakAt];
  const range = `${tipLabel[interval](first.start)} to ${tipLabel[interval](last.start)}`;
  const busiest =
    peakAt && scale.peak > 0
      ? ` Highest: ${money(scale.peak)} (${tipLabel[interval](peakAt.start)}).`
      : "";
  return `${intervalLabel[interval]} cost by provider, ${range}: ${money(total)} in all.${busiest} Focus the chart and use the arrow keys to read each bar.`;
}
