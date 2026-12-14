import { usePreference } from "@ui-sdk/solid/preferences";
import { createMemo, createSignal, For, Show } from "solid-js";
import { hideEmails } from "../app/preferences";

const email = /[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/gu;
// Shown blurred in place of an address, so the real one never reaches the page.
const standIn = "hidden@email.address";

// The revealed address floats over the stand-in, so nothing around it moves.
// It wraps at its max width even inside a line that does not. Its container
// can narrow it with [--reveal-max:…].
const reveal =
  "absolute -top-0.75 -left-1.5 z-5 w-max min-w-[calc(100%+12px)] max-w-[var(--reveal-max,min(286px,calc(100vw-52px)))] rounded-[5px] bg-hover px-1.5 py-0.5 text-left whitespace-normal text-text ring-1 ring-border wrap-anywhere select-text";

// For labels and tooltips, where markup cannot go: returns a function that
// gives `fallback` in place of a value holding an address while addresses
// are hidden. Call it in JSX or a memo, so it follows the preference.
// const label = usePrivateLabel(); … aria-label={label(account.name, "Account")}
export function usePrivateLabel(): (value: string, fallback: string) => string {
  const pref = usePreference(hideEmails);
  return (value, fallback) =>
    pref().value === "hidden" && value.search(email) >= 0 ? fallback : value;
}

function StandIn(props: { under: boolean }) {
  return (
    <>
      <span
        class={[
          "pointer-events-none inline-block blur-[5px] select-none",
          // Hidden under the reveal, which floats over it.
          props.under ? "opacity-0" : "opacity-70",
        ]}
        aria-hidden="true"
      >
        {standIn}
      </span>
      <span class="sr-only">hidden email</span>
    </>
  );
}

// One masked address. With `peek`, hovering, focusing or tapping it shows the
// real address in a floating layer that leaves the stand-in in the flow, so
// the row never changes size. The real text is only in the DOM while
// revealed, and the shared hide setting is untouched.
function Masked(props: { address: string; peek: boolean }) {
  const [hover, setHover] = createSignal(false);
  const [focus, setFocus] = createSignal(false);
  const shown = () => hover() || focus();
  return (
    <Show when={props.peek} fallback={<StandIn under={false} />}>
      <button
        type="button"
        class="relative inline cursor-default rounded-[3px] [text-align:inherit] focus-visible:outline-offset-1"
        aria-expanded={shown() ? "true" : "false"}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") setHover(true);
        }}
        onPointerLeave={() => {
          setHover(false);
        }}
        onFocus={() => {
          setFocus(true);
        }}
        onBlur={() => {
          setFocus(false);
        }}
        // Safari and touch browsers do not focus a button on click, so a tap
        // would not reveal. A tap anywhere else hides it again.
        onClick={(e) => e.currentTarget.focus()}
      >
        <StandIn under={shown()} />
        <Show when={shown()}>
          <span class={reveal}>{props.address}</span>
        </Show>
      </button>
    </Show>
  );
}

type Part = { before: string; address: string };

// Text that may hold email addresses, masked while the "hide emails"
// preference is on.
// <Private peek>{account.name}</Private>
export function Private(props: {
  children: string;
  // Let the viewer reveal each hidden address on hover, focus or tap.
  peek?: boolean;
}) {
  const pref = usePreference(hideEmails);
  // Each address with the text before it, or null when nothing is hidden.
  const split = createMemo(() => {
    const text = props.children;
    if (pref().value !== "hidden") return null;
    const parts: Part[] = [];
    let last = 0;
    for (const m of text.matchAll(email)) {
      parts.push({ before: text.slice(last, m.index), address: m[0] });
      last = m.index + m[0].length;
    }
    return parts.length === 0 ? null : { parts, rest: text.slice(last) };
  });
  return (
    <Show when={split()} fallback={props.children}>
      {(found) => (
        <span>
          <For each={found().parts}>
            {(part) => (
              <>
                {part.before}
                <Masked address={part.address} peek={props.peek === true} />
              </>
            )}
          </For>
          {found().rest}
        </span>
      )}
    </Show>
  );
}
