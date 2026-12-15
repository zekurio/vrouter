import { Switch as SdkSwitch, SwitchThumb } from "@ui-sdk/solid/switch";

export type SwitchProps = {
  checked: boolean;
  // The switch shows what `checked` says, so it changes once the caller
  // stores the new value.
  onChange: (checked: boolean) => void;
  // The accessible name, such as "Expose gpt-5". Keep it the same in both
  // states: the switch itself says whether it is on.
  label: string;
  disabled?: boolean;
  // A save is in flight: presses do nothing, the thumb pulses, and assistive
  // technology hears that the switch is busy. It stays focusable.
  busy?: boolean;
};

// Small, and tinted with the provider colour (--color-provider, set by an
// ancestor) when on. The knob then takes the surface colour, which stands out
// on any brand, white included. An unseen margin around it takes clicks and
// taps too, to 42px tall on a phone.
const track =
  "relative inline-flex h-4.5 w-7.5 shrink-0 rounded-[9px] bg-chip p-0.75 transition-[background] duration-150 ease-[ease] before:absolute before:-inset-x-2 before:-inset-y-3 data-checked:bg-provider data-disabled:cursor-default data-disabled:opacity-50 light:not-data-checked:bg-line aria-busy:cursor-progress";
const thumb =
  "block size-3 rounded-full bg-muted transition-[translate,background] duration-150 ease-[ease] in-aria-busy:animate-pulse data-checked:translate-x-3 data-checked:bg-surface";

// <Switch checked={model.enabled} onChange={(on) => save(model, on)} label={`Expose ${model.id}`} />
export function Switch(props: SwitchProps) {
  return (
    <SdkSwitch
      class={track}
      aria-label={props.label}
      aria-busy={props.busy === true ? "true" : undefined}
      checked={props.checked}
      disabled={props.disabled ?? false}
      // Controlled: it keeps showing `checked` until the caller stores the
      // new value, so a busy switch only has to ignore the press.
      onCheckedChange={(next) => {
        if (props.busy !== true) props.onChange(next);
      }}
    >
      <SwitchThumb class={thumb} />
    </SdkSwitch>
  );
}
