import { createMemo, Match, Show, Switch } from "solid-js";
import { useWorkspace } from "../../app/workspace";
import { createLoader } from "../../app/loader";
import { PageHeader } from "../../app/PageHeader";
import { summarize, timeZone, type UsageReport } from "../../lib/usage";
import { Empty, Loading, Notice } from "../../ui/Feedback";
import { Breakdown } from "./Breakdown";
import { CostSplits } from "./CostSplits";
import { UsageSummary, UsageTotals } from "./UsageSummary";

// What the gateway has served: the cost at API list price, the tokens, where
// the cost went, and the recent requests.
export function UsagePage() {
  const workspace = useWorkspace();
  const report = createLoader(
    () =>
      workspace.request<UsageReport>(
        `/api/usage?tz=${encodeURIComponent(timeZone())}`,
      ),
    { when: workspace.reloadKey, fallback: "Could not load usage." },
  );
  const usage = createMemo(() => {
    const data = report.data();
    return data && data.total.requests > 0 ? summarize(data) : null;
  });
  return (
    <div>
      <PageHeader title="Usage" />
      <Switch>
        {/* A reload that fails behind a report on screen needs no message. */}
        <Match when={report.error() && !report.data()}>
          <Notice
            error
            action={{ label: "Try again", run: () => void report.reload() }}
          >
            {report.error()}
          </Notice>
        </Match>
        <Match when={!report.data()}>
          <Loading />
        </Match>
        <Match when={!usage()}>
          <Empty class="mt-6 mb-1">No usage yet</Empty>
        </Match>
      </Switch>
      <Show when={usage()}>
        {(u) => (
          <>
            <UsageSummary usage={u()} total={u().total} />
            <UsageTotals total={u().total} />
            <Show when={u().total.cost > 0}>
              <CostSplits usage={u()} total={u().total} />
            </Show>
            <Breakdown usage={u()} requests={report.data()?.requests ?? []} />
          </>
        )}
      </Show>
    </div>
  );
}
