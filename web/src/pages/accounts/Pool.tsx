import { For, Show } from "solid-js";
import type { PoolForecast } from "../../lib/poolForecast";
import { connectable, providerLabel, providerStyle } from "../../lib/providers";
import type { Account } from "../../lib/types";
import { cx, groupHeading, groupTitle, panelFrame } from "../../ui/classes";
import { ProviderBrand } from "../../ui/ProviderBrand";
import type { RowHandlers } from "./accounts";
import { AccountRow } from "./AccountRow";
import { EmptyPool } from "./Empty";
import { PoolSummary } from "./pools/PoolSummary";

// A pool for every provider that has accounts, and for each one vrouter can
// sign in to.
export const poolProviders = (accounts: Account[]) => [
  ...new Set([...connectable, ...accounts.map((a) => a.provider)]),
];

// One provider's panel: its name, how the pool stands, then a row per
// account. A pool without accounts is its heading and a way to add one.
export function Pool(props: {
  provider: string;
  accounts: Account[];
  forecast: PoolForecast | null;
  // By account id, then window id.
  rates: Map<string, Map<string, number | null>>;
  handlers: RowHandlers;
}) {
  const id = () => `pool-${props.provider}`;
  const empty = () => props.accounts.length === 0;
  return (
    <section
      class={cx(
        panelFrame,
        "px-5.5 pt-5 max-sm:px-4.5 max-sm:pt-4.5",
        empty() ? "pb-5 max-sm:pb-4.5" : "pb-1.5 max-sm:pb-2",
      )}
      style={providerStyle(props.provider)}
      aria-labelledby={id()}
    >
      <div class={cx(groupHeading, "flex-wrap")}>
        <ProviderBrand provider={props.provider} />
        <h2 id={id()} class={groupTitle}>
          {providerLabel(props.provider)}
        </h2>
        <Show when={empty()}>
          <EmptyPool provider={props.provider} />
        </Show>
      </div>
      <Show when={!empty()}>
        <div class="mt-5">
          <PoolSummary
            provider={props.provider}
            accounts={props.accounts}
            forecast={props.forecast}
          />
        </div>
        <ul class="mt-5 border-t border-border">
          <For each={props.accounts} keyed={(a) => a.id}>
            {(account, index) => (
              <AccountRow
                account={account()}
                index={index()}
                rates={props.rates.get(account().id)}
                handlers={props.handlers}
              />
            )}
          </For>
        </ul>
      </Show>
    </section>
  );
}
