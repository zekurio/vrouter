import { createSignal, Match, Switch } from "solid-js";
import type { RequestRecord } from "../../lib/telemetry";
import type { Usage } from "../../lib/usage";
import { cx } from "../../ui/classes";
import { Segmented } from "../../ui/Segmented";
import { sectionHeading } from "./CostSplits";
import { GroupTable, type GroupView } from "./GroupTable";
import { RequestLog } from "./RequestLog";
import { nextPanel } from "./UsageSummary";

type View = GroupView | "requests";
const views: { value: View; label: string }[] = [
  { value: "model", label: "Model" },
  { value: "key", label: "Key" },
  { value: "requests", label: "Requests" },
];

// The usage grouped by model or by key, or the log of recent requests.
export function Breakdown(props: { usage: Usage; requests: RequestRecord[] }) {
  const [view, setView] = createSignal<View>("model");
  return (
    // Phones narrow the sides and top, but the table keeps its short bottom.
    <section
      aria-labelledby="usage-breakdown"
      class={cx(nextPanel, "px-5.5 pt-5 pb-2 max-sm:px-4.5 max-sm:pt-4.5")}
    >
      <div class="mb-4 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <h2 id="usage-breakdown" class={sectionHeading}>
          Breakdown
        </h2>
        <Segmented
          label="Break down by"
          inset
          value={view()}
          options={views}
          onChange={(value) => {
            setView(value);
          }}
        />
      </div>
      <Switch>
        <Match when={view() === "requests"}>
          <RequestLog
            requests={props.requests}
            total={props.usage.total.requests}
          />
        </Match>
        <Match when={view() === "key"}>
          <GroupTable
            view="key"
            groups={props.usage.keys}
            total={props.usage.total.cost}
          />
        </Match>
        <Match when={view() === "model"}>
          <GroupTable
            view="model"
            groups={props.usage.models}
            total={props.usage.total.cost}
          />
        </Match>
      </Switch>
    </section>
  );
}
