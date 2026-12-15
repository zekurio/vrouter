import { Show } from "solid-js";
import type { ManagedModel } from "../../lib/models";
import { providerStyle } from "../../lib/providers";
import { TextButton } from "../../ui/Button";
import { fieldNote } from "../../ui/classes";
import { TextField } from "../../ui/Field";
import { Switch } from "../../ui/Switch";
import type { ModelSettingsState } from "./settings";

// Whether clients can use the model, and the ID they send for it. Both are
// drafts until the page's save bar sends them.
export function ModelSettingsForm(props: {
  model: ManagedModel;
  data: ModelSettingsState;
}) {
  const view = () => props.data.view();
  const current = () => view().value(props.model);
  const readOnly = () => props.model.readOnly ?? "";
  const fixed = () => !props.data.editable() || readOnly() !== "";
  return (
    <section class="mt-5" style={providerStyle(props.model.provider)}>
      <div class="flex min-h-10 items-center justify-between gap-4">
        <div>
          <p class="text-[13px]">Enabled</p>
          <p class="text-[12px] leading-normal text-muted">
            {readOnly() || "Clients can send requests to this model."}
          </p>
        </div>
        <Switch
          checked={current().enabled}
          label={`Expose ${props.model.id}`}
          disabled={fixed()}
          busy={props.data.saving()}
          onChange={(on) => {
            props.data.edit(props.model, { enabled: on });
          }}
        />
      </div>
      <TextField
        class="mt-4"
        label="Exposed as"
        mono
        value={current().alias}
        placeholder={props.model.id}
        disabled={fixed() || props.data.saving()}
        description="The ID clients send. Leave empty to use the provider's ID."
        error={
          view().isDuplicate(props.model)
            ? "Another enabled model uses this ID."
            : undefined
        }
        onInput={(alias) => {
          props.data.edit(props.model, { alias });
        }}
      />
      <Show when={view().isChanged(props.model)}>
        <p class={[fieldNote, "flex items-center gap-3"]}>
          Not saved yet.
          <TextButton
            disabled={props.data.saving()}
            onClick={() => {
              props.data.revert(props.model);
            }}
          >
            Revert
          </TextButton>
        </p>
      </Show>
    </section>
  );
}
