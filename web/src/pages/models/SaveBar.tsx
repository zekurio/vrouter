import { onSettled, Show } from "solid-js";
import { Button } from "../../ui/Button";
import type { ModelSettingsState } from "./settings";

// Gaps between the bar and the edge below it, in px: the viewport's bottom on
// a desktop, the navigation bar on a phone.
const desktopGap = 16;
const phoneGap = 8;

// While the bar shows, the toasts rise above it rather than covering it. The
// shell's stylesheet sets --toaster-bottom for a phone; an inline value on
// <html> wins over it and is removed with the bar.
function liftToasts(bar: HTMLElement) {
  const root = document.documentElement;
  const phone = window.matchMedia("(max-width: 600px)");
  const place = () => {
    const gap = phone.matches ? phoneGap : desktopGap;
    root.style.setProperty(
      "--toaster-bottom",
      `calc(var(--nav-height) + ${gap + bar.offsetHeight + 12}px)`,
    );
  };
  const observer = new ResizeObserver(place);
  observer.observe(bar);
  phone.addEventListener("change", place);
  place();
  return () => {
    observer.disconnect();
    phone.removeEventListener("change", place);
    root.style.removeProperty("--toaster-bottom");
  };
}

// The unsaved drafts: how many, and Save or Discard. A desktop keeps it at
// the bottom of the viewport while the list scrolls; a phone fixes it above
// the navigation bar, and the page leaves room for it under the last row.
export function SaveBar(props: { data: ModelSettingsState }) {
  let bar: HTMLDivElement | undefined;
  onSettled(() => (bar ? liftToasts(bar) : undefined));
  const count = () => props.data.view().changed.length;
  const message = () =>
    props.data.saveError() ||
    (props.data.view().blocked ? "Resolve duplicate IDs first." : "");
  return (
    <div
      ref={(el: HTMLDivElement) => {
        bar = el;
      }}
      class="sticky bottom-4 z-10 mt-4 flex items-center gap-2 rounded-[14px] border border-line bg-surface py-2 pr-2 pl-4.5 shadow-[0_12px_40px_#0008] light:shadow-[0_12px_32px_#0000001f] max-sm:fixed max-sm:inset-x-3 max-sm:bottom-[calc(var(--nav-height)+8px)] max-sm:mt-0 max-sm:flex-wrap max-sm:py-2 max-sm:pr-2 max-sm:pl-3.5"
      role="region"
      aria-label="Unsaved changes"
    >
      <p class="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[13px]">
        <strong class="font-medium whitespace-nowrap tabular-nums">
          {count()} unsaved {count() === 1 ? "change" : "changes"}
        </strong>
        <Show when={message()}>
          <span
            class="text-[12px] text-danger wrap-anywhere"
            role={props.data.saveError() ? "alert" : undefined}
          >
            {message()}
          </span>
        </Show>
      </p>
      <Button
        variant="ghost"
        disabled={props.data.saving()}
        onClick={() => {
          props.data.revert();
        }}
      >
        Discard
      </Button>
      {/* After a conflict the settings must be read again before a save can
          go through. The drafts stay and apply on top of what is read. */}
      <Show
        when={props.data.conflict()}
        fallback={
          <Button
            variant="primary"
            loading={props.data.saving()}
            disabled={props.data.view().blocked}
            onClick={() => props.data.save()}
          >
            Save
          </Button>
        }
      >
        <Button
          variant="primary"
          loading={props.data.loading()}
          onClick={() => props.data.load()}
        >
          Reload settings
        </Button>
      </Show>
    </div>
  );
}
