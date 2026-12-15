import { createMemo, Show } from "solid-js";
import type { Account } from "../../lib/types";
import { Private } from "../../ui/Private";
import { Switch } from "../../ui/Switch";
import { accountLabel, useAccountName, type RowHandlers } from "./accounts";
import { QuotaIssue } from "./QuotaIssue";
import { QuotaWindows } from "./QuotaWindows";
import { RowActions } from "./RowActions";
import { createRouting } from "./routing";

// Switch, identity, plan, windows, actions. Identity, plan and actions have
// fixed widths, so the windows start at the same x on every row of every
// pool. Below 900px the row stacks: switch, name and actions on top, then
// the plan, the account's condition, and the windows across the full width.
// The identity block dissolves into the row there, so its parts can take
// their own lines.
const row =
  "grid grid-cols-[30px_minmax(0,208px)_88px_minmax(0,1fr)_152px] items-center gap-x-5 border-b border-border py-4 last:border-b-0 max-2xl:grid-cols-[30px_minmax(0,150px)_72px_minmax(0,1fr)_152px] max-2xl:gap-x-3.5 max-xl:grid-cols-[30px_minmax(0,1fr)_auto] max-xl:gap-x-3";
const identity =
  "flex min-h-11.5 min-w-0 flex-col justify-center max-xl:contents";
const nameLine =
  "flex min-w-0 items-center max-xl:col-start-2 max-xl:row-start-1";
const name = "min-w-0 text-[14px] leading-5 font-[550] wrap-break-word";
const conditions =
  "mt-1 grid justify-items-start gap-1 text-[12px] leading-normal wrap-break-word max-xl:col-[2/4] max-xl:row-start-3";
// An empty plan keeps the wide layout lined up; the stacked one drops it.
const plan =
  "text-[13px] leading-[1.4] font-medium text-provider wrap-anywhere max-xl:col-[2/4] max-xl:row-start-2 max-xl:mt-1 max-xl:empty:hidden";
const windows =
  "min-w-0 max-xl:col-span-full max-xl:row-start-4 max-xl:mt-4 max-xl:empty:hidden";
// The actions keep their column even when the windows cell is empty. On a
// phone the menu's target reaches the row's edge.
const actions =
  "col-start-5 flex items-center justify-end gap-1.5 max-xl:col-start-3 max-xl:row-start-1 max-xl:-my-1.5 max-xl:-mr-1.5";

export function AccountRow(props: {
  account: Account;
  // Its place in the pool, for a label in place of a hidden address.
  index: number;
  rates: Map<string, number | null> | undefined;
  handlers: RowHandlers;
}) {
  const label = useAccountName(
    () => props.account,
    () => props.index,
  );
  const { on, busy, route } = createRouting(() => props.account, label);

  const status = createMemo(() => {
    const a = props.account;
    if (!on())
      return { text: "Disabled. Requests skip this account.", warn: false };
    if (a.status === "connected") return null;
    const message = a.statusMessage ?? "";
    return {
      text:
        message === ""
          ? "Unavailable. vrouter is not routing to it right now."
          : message,
      warn: true,
    };
  });
  const issue = () => props.account.quotaError ?? "";
  const shownWindows = () => props.account.windows ?? [];

  return (
    <li class={row}>
      <div class="flex max-xl:col-start-1 max-xl:row-start-1">
        <Switch
          checked={on()}
          busy={busy()}
          label={`Route requests through ${label()}`}
          onChange={(next) => void route(next)}
        />
      </div>
      <div class={identity}>
        <div class={nameLine}>
          <h3 class={[name, { "opacity-50": !on() }]}>
            <Private peek>{accountLabel(props.account)}</Private>
          </h3>
        </div>
        <Show when={status() !== null || issue() !== ""}>
          <div class={conditions}>
            <Show when={status()}>
              {(s) => (
                <p class={s().warn ? "text-amber" : "text-muted"}>
                  <Private>{s().text}</Private>
                </p>
              )}
            </Show>
            <Show when={issue()}>
              {(error) => (
                <QuotaIssue account={props.account} error={error()} />
              )}
            </Show>
          </div>
        </Show>
      </div>
      <span class={[plan, { "opacity-50": !on() }]}>{props.account.plan}</span>
      <div class={[windows, { "opacity-50": !on() }]}>
        <Show
          when={shownWindows().length > 0}
          fallback={
            <Show when={on() && issue() === ""}>
              <p class="text-[12px] leading-normal text-muted">
                Allowance not reported
              </p>
            </Show>
          }
        >
          <QuotaWindows windows={shownWindows()} rates={props.rates} />
        </Show>
      </div>
      <div class={actions}>
        <RowActions
          account={props.account}
          on={on()}
          name={label()}
          handlers={props.handlers}
        />
      </div>
    </li>
  );
}
