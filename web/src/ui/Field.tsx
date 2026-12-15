import { Eye, EyeOff, Search, X } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@ui-sdk/solid/field";
import { Input, InputClear, InputGroup } from "@ui-sdk/solid/input";
import {
  PasswordInput,
  PasswordInputControl,
  PasswordInputToggle,
} from "@ui-sdk/solid/password-input";
import { Show } from "solid-js";
import {
  bareInput,
  cx,
  fieldBox,
  fieldError,
  fieldLabel,
  fieldNote,
  iconButton,
  input,
} from "./classes";
import { TooltipScope, TooltipTrigger } from "./Tooltip";

type FieldCommon = {
  // Shown above the field, and its accessible name.
  label: string;
  // The text is controlled: `value` shows what the caller stored from
  // onInput. UI SDK's Input keeps every keystroke while that round trip
  // happens, so typing is never overwritten.
  value: string;
  onInput: (value: string) => void;
  // Shown below in the danger colour, marks the field invalid and describes
  // it to assistive technology. undefined when the value is fine.
  error?: string | undefined;
  // A line of help below the field.
  description?: string | undefined;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  // Margins and placement of the whole field.
  class?: string;
};

// The label, the control, then the description and the error, all tied to
// the control by UI SDK's Field.
function Frame(props: FieldCommon & { children: JSX.Element }) {
  return (
    <Field
      class={props.class}
      invalid={props.error !== undefined}
      disabled={props.disabled ?? false}
    >
      <FieldLabel class={fieldLabel}>{props.label}</FieldLabel>
      {props.children}
      <Show when={props.description}>
        <FieldDescription class={fieldNote}>
          {props.description}
        </FieldDescription>
      </Show>
      <Show when={props.error}>
        <FieldError match class={fieldError}>
          {props.error}
        </FieldError>
      </Show>
    </Field>
  );
}

export type TextFieldProps = FieldCommon & {
  type?: "text" | "email" | "url" | "tel";
  inputmode?: "text" | "numeric" | "decimal" | "email" | "url";
  // Ids, model names, URLs: anything read character by character.
  mono?: boolean;
  autocomplete?: string;
  maxlength?: number;
  autofocus?: boolean;
};

// <TextField label="Name" value={name()} onInput={setName} error={nameError()} />
export function TextField(props: TextFieldProps) {
  return (
    <Frame {...props}>
      <Input
        class={[input, { "font-mono": props.mono === true }]}
        type={props.type ?? "text"}
        inputmode={props.inputmode}
        value={props.value}
        onValueChange={(value) => props.onInput(value)}
        placeholder={props.placeholder}
        required={props.required ?? false}
        autocomplete={props.autocomplete ?? "off"}
        maxlength={props.maxlength}
        autofocus={props.autofocus}
        spellcheck={props.mono === true ? false : undefined}
      />
    </Frame>
  );
}

export type SecretFieldProps = FieldCommon & {
  // "current-password" lets a password manager fill and save it, as for the
  // admin key. The default keeps managers out, for a provider's API key.
  autocomplete?: "current-password" | "new-password" | "off";
  autofocus?: boolean;
};

const toggle = cx(iconButton("sm"), "mr-1");

// A label as it reads inside a sentence: "Admin key" becomes "admin key",
// and "API key" stays as it is.
const inSentence = (label: string) =>
  /^[A-Z][a-z]/u.test(label)
    ? label.charAt(0).toLowerCase() + label.slice(1)
    : label;

// A secret, hidden until its eye button shows it. Submitting the form hides
// it again, so the browser offers to save the hidden field.
// <SecretField label="Admin key" value={key()} onInput={setKey} autocomplete="current-password" />
export function SecretField(props: SecretFieldProps) {
  return (
    <Frame {...props}>
      <PasswordInput
        class={fieldBox}
        value={props.value}
        onValueChange={(value) => props.onInput(value)}
        required={props.required ?? false}
        autoComplete={props.autocomplete ?? "off"}
      >
        <PasswordInputControl
          class={[bareInput, "font-mono"]}
          placeholder={props.placeholder}
          autofocus={props.autofocus}
          spellcheck={false}
          autocapitalize="off"
          autocorrect="off"
        />
        <TooltipScope content={`Show ${inSentence(props.label)}`} type="label">
          <PasswordInputToggle
            class={toggle}
            render={(trigger) => <TooltipTrigger {...trigger} />}
          >
            {(state) =>
              state.visible ? (
                <EyeOff size={14} aria-hidden="true" />
              ) : (
                <Eye size={14} aria-hidden="true" />
              )
            }
          </PasswordInputToggle>
        </TooltipScope>
      </PasswordInput>
    </Frame>
  );
}

export type SearchFieldProps = {
  // The accessible name, also the placeholder: "Search models".
  label: string;
  value: string;
  onInput: (value: string) => void;
  class?: string;
};

// On the page rather than in a panel, so it sits on the surface colour. The
// light theme keeps its border even while typing.
const searchBox =
  "flex h-9 w-full min-w-0 items-center gap-0.5 rounded-[10px] border border-transparent bg-surface pr-1 pl-2.75 text-[13px] text-muted focus-within:border-accent light:border-line max-sm:h-10";

// A filter above a list: a leading search icon, and a clear button while it
// holds text. Escape clears it too.
// <SearchField label="Search models" value={search()} onInput={setSearch} />
export function SearchField(props: SearchFieldProps) {
  return (
    <InputGroup class={[searchBox, props.class]}>
      <Search size={15} aria-hidden="true" class="shrink-0" />
      <Input
        class={bareInput}
        type="search"
        aria-label={props.label}
        placeholder={props.label}
        value={props.value}
        onValueChange={(value) => props.onInput(value)}
        autocomplete="off"
      />
      <TooltipScope content="Clear search" type="label">
        <InputClear
          class={toggle}
          render={(trigger) => <TooltipTrigger {...trigger} />}
        >
          <X size={14} aria-hidden="true" />
        </InputClear>
      </TooltipScope>
    </InputGroup>
  );
}
