import { Plus } from "@lucide/solid";
import { createMemo, For, Show } from "solid-js";
import { PageHeader } from "../../app/PageHeader";
import { useWorkspace } from "../../app/workspace";
import { Button } from "../../ui/Button";
import { createAccountDialogs } from "./AccountDialogs";
import { FirstAccount } from "./Empty";
import { Pool, poolProviders } from "./Pool";
import { BasisControl } from "./pools/BasisControl";
import { createPoolForecasts } from "./pools/forecasts";

// Every provider pool: how it stands, then its accounts, each with its
// switch, quota windows and actions. With no account at all, the first step.
export function AccountsPage() {
  const workspace = useWorkspace();
  const accounts = createMemo(() => workspace.state()?.accounts ?? []);
  const pools = createPoolForecasts(accounts);
  const dialogs = createAccountDialogs(accounts);
  const any = () => accounts().length > 0;
  return (
    <>
      <PageHeader title="Accounts">
        <Show when={any()}>
          {/* Beside the page's action on a wide screen. A phone's header has
              no room for it, so it takes its own line above the pools. */}
          <div class="mr-2 empty:hidden max-sm:hidden">
            <BasisControl pools={pools} />
          </div>
          <Button
            variant="primary"
            size="lg"
            onClick={() => {
              workspace.openConnect();
            }}
          >
            <Plus size={14} aria-hidden="true" /> Add account
          </Button>
        </Show>
      </PageHeader>
      <Show when={any()} fallback={<FirstAccount />}>
        <div class="-mt-1 mb-4 empty:hidden sm:hidden">
          <BasisControl pools={pools} />
        </div>
        <div class="grid gap-3">
          <For each={poolProviders(accounts())}>
            {(provider) => (
              <Pool
                provider={provider}
                accounts={accounts().filter((a) => a.provider === provider)}
                forecast={pools.forecasts().get(provider) ?? null}
                rates={pools.rates()}
                handlers={dialogs.handlers}
              />
            )}
          </For>
        </div>
      </Show>
      {dialogs.view()}
    </>
  );
}
