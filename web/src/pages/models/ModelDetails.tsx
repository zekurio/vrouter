import type { JSX } from "@solidjs/web";
import { createMemo, Show } from "solid-js";
import type { ManagedModel } from "../../lib/models";
import { CopyField } from "../../ui/CopyField";

export const sectionTitle = "text-[13px] font-[550]";

function Fact(props: { label: string; children: JSX.Element }) {
  return (
    <div>
      <dt class="mb-1 text-[12px] text-muted">{props.label}</dt>
      <dd class="text-[13px] leading-normal wrap-anywhere">{props.children}</dd>
    </div>
  );
}

const tokens = (n: number) => `${n.toLocaleString()} tokens`;

// The ID to copy and what the provider says about the model.
export function ModelDetails(props: { model: ManagedModel; exposed: string }) {
  const m = () => props.model;
  const reasoning = createMemo(() => {
    const model = m();
    if (model.reasoningSupported !== true) return "";
    const levels =
      model.reasoning !== undefined && model.reasoning.length > 0
        ? model.reasoning.join(", ")
        : "Supported";
    const fallback = model.defaultReasoning ?? "";
    return fallback === "" ? levels : `${levels} (default ${fallback})`;
  });
  return (
    <section class="mt-7" aria-labelledby="model-details">
      <h3 id="model-details" class={[sectionTitle, "mb-3"]}>
        Details
      </h3>
      <Show when={m().description}>
        <p class="mb-3.5 text-[12px] leading-normal text-muted">
          {m().description}
        </p>
      </Show>
      <CopyField value={props.exposed} label="Copy model ID" />
      <dl class="mt-4 grid grid-cols-2 gap-x-5 gap-y-4">
        <Show when={props.exposed !== m().id}>
          <Fact label="Provider ID">
            <code>{m().id}</code>
          </Fact>
        </Show>
        <Fact label="Context">
          {m().context > 0 ? tokens(m().context) : "Unknown"}
        </Fact>
        <Show when={m().maxOutput}>
          {(max) => <Fact label="Max output">{tokens(max())}</Fact>}
        </Show>
        <Show when={(m().inputs?.length ?? 0) > 0}>
          <Fact label="Input">{m().inputs?.join(", ")}</Fact>
        </Show>
        <Show when={reasoning()}>
          <Fact label="Reasoning">{reasoning()}</Fact>
        </Show>
      </dl>
    </section>
  );
}
