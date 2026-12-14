import { Button } from "@ui-sdk/solid/button";
import { For } from "solid-js";
import {
  connectable,
  providerLabel,
  providerStyle,
} from "../../../lib/providers";
import { DialogLead } from "../../../ui/Dialog";
import { ProviderBrand } from "../../../ui/ProviderBrand";

const plans: Record<string, string> = {
  codex: "ChatGPT subscription",
  claude: "Claude subscription",
};

// A card per provider vrouter can sign in to.
const card =
  "flex min-h-16 items-center gap-3.25 rounded-xl border border-line bg-well p-4 text-left hover:border-provider hover:bg-chip";

export function ProviderChoice(props: { choose: (provider: string) => void }) {
  return (
    <>
      <DialogLead>
        Tokens stay on the server and never pass through this browser.
      </DialogLead>
      <div class="mt-5 grid grid-cols-2 gap-2.5 max-sm:grid-cols-1">
        <For each={connectable}>
          {(provider) => (
            <Button
              class={card}
              style={providerStyle(provider)}
              onClick={() => {
                props.choose(provider);
              }}
            >
              <ProviderBrand provider={provider} />
              <span class="flex flex-col gap-0.75 text-[12px] text-muted">
                <strong class="text-[13px] font-[550] text-text">
                  Sign in with {providerLabel(provider)}
                </strong>
                {plans[provider]}
              </span>
            </Button>
          )}
        </For>
      </div>
    </>
  );
}
