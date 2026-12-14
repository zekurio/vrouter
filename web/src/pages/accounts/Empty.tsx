import { Plus } from "@lucide/solid";
import { For, Show } from "solid-js";
import { useWorkspace } from "../../app/workspace";
import { connectable, providerLabel } from "../../lib/providers";
import { Button } from "../../ui/Button";
import { groupTitle, panel } from "../../ui/classes";
import { ProviderBrand } from "../../ui/ProviderBrand";

// The rest of an empty pool's heading line: that it has none, and adding
// one, where vrouter can sign in to the provider.
export function EmptyPool(props: { provider: string }) {
  const workspace = useWorkspace();
  return (
    <>
      <span class="text-[13px] text-muted">No accounts</span>
      <Show when={connectable.includes(props.provider)}>
        <Button
          class="ml-auto"
          onClick={() => {
            workspace.openConnect({ provider: props.provider });
          }}
        >
          <Plus size={14} aria-hidden="true" /> Add account
        </Button>
      </Show>
    </>
  );
}

// With no account at all, the page is this: what vrouter needs, and a
// sign-in button per provider.
export function FirstAccount() {
  const workspace = useWorkspace();
  return (
    <section class={panel} aria-labelledby="first-account">
      <h2 id="first-account" class={groupTitle}>
        Connect an account
      </h2>
      <p class="mt-2 max-w-[60ch] text-[13px] leading-[1.6] text-subtle">
        vrouter routes requests through the provider subscriptions you sign in
        to. Add one to start.
      </p>
      <div class="mt-5 flex flex-wrap gap-2.5 max-sm:grid">
        <For each={connectable}>
          {(provider) => (
            <Button
              size="lg"
              onClick={() => {
                workspace.openConnect({ provider });
              }}
            >
              <ProviderBrand provider={provider} small />
              Sign in with {providerLabel(provider)}
            </Button>
          )}
        </For>
      </div>
    </section>
  );
}
