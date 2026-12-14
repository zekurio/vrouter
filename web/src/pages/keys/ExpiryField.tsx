import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@ui-sdk/solid/field";
import { Input } from "@ui-sdk/solid/input";
import { Show } from "solid-js";
import { expiryText } from "../../lib/keys";
import { TextButton } from "../../ui/Button";
import { fieldError, fieldLabel, fieldNote, input } from "../../ui/classes";

// A local date and time, or blank for a key that never expires. The kit's
// TextField takes no datetime-local, so this one is built here on the same
// parts and classes.
export function ExpiryField(props: {
  value: string;
  onInput: (value: string) => void;
  error: string | undefined;
  disabled: boolean;
}) {
  return (
    <Field invalid={props.error !== undefined} disabled={props.disabled}>
      <div class="flex items-baseline justify-between gap-3">
        <FieldLabel class={fieldLabel}>Expires</FieldLabel>
        <Show when={props.value !== ""}>
          {/* Browsers draw no clear button in this input on every platform. */}
          <TextButton
            class="-mt-1"
            onClick={() => {
              props.onInput("");
            }}
          >
            Never expires
          </TextButton>
        </Show>
      </div>
      <Input
        class={input}
        type="datetime-local"
        value={props.value}
        min={expiryText(new Date().toISOString())}
        onValueChange={(value) => {
          props.onInput(value);
        }}
      />
      <Show
        when={props.error}
        fallback={
          <FieldDescription class={fieldNote}>
            Blank means it never expires. After this time vrouter refuses new
            calls.
          </FieldDescription>
        }
      >
        <FieldError match class={fieldError}>
          {props.error}
        </FieldError>
      </Show>
    </Field>
  );
}
