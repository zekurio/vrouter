import { Info } from "@lucide/solid";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/solid/popover";
import { Show } from "solid-js";
import type { Account } from "../../lib/types";
import { Private } from "../../ui/Private";
import { span } from "./pools/format";

// How old the windows on show are, and when vrouter next asks the provider.
function issueTimes(a: Account, now: number) {
  const updated = a.quotaUpdatedAt ?? "";
  const retry = a.quotaRetryAt ?? "";
  const age =
    updated !== "" && (a.windows ?? []).length > 0
      ? now - new Date(updated).getTime()
      : 0;
  const wait = retry === "" ? 0 : new Date(retry).getTime() - now;
  return [
    age > 0 && `Values from ${span(age)} ago`,
    wait > 0 && `Retrying in ${span(wait)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}

const card =
  "grid w-max max-w-[min(300px,calc(100vw-32px))] gap-1 rounded-[10px] border border-line bg-control px-3 py-2.5 text-[12px] leading-normal shadow-[0_10px_30px_#0006] outline-none transition-opacity duration-100 data-starting-style:opacity-0 data-ending-style:opacity-0 light:shadow-[0_10px_30px_#0000001f]";

// The line under an account whose last usage read failed. Its text says so;
// hovering, focusing or tapping it shows the provider's error and when
// vrouter tries again.
export function QuotaIssue(props: { account: Account; error: string }) {
  // With windows, they are the last good read.
  const title = () =>
    (props.account.windows ?? []).length > 0
      ? "Couldn't refresh usage"
      : "Couldn't read usage";
  return (
    <Popover openOnHover delay={150} closeDelay={150}>
      <PopoverTrigger class="relative inline-flex cursor-default items-center gap-1.5 rounded-[3px] text-left text-amber before:absolute before:-inset-y-2.5 before:inset-x-0 focus-visible:outline-offset-1 max-sm:min-h-6">
        <Info
          size={13}
          stroke-width={2.25}
          aria-hidden="true"
          class="shrink-0"
        />
        {title()}
      </PopoverTrigger>
      <PopoverContent class={card} side="bottom" align="start" sideOffset={6}>
        <PopoverTitle class="sr-only">{title()}</PopoverTitle>
        <PopoverDescription class="text-subtle wrap-anywhere">
          <Private>{props.error}</Private>
        </PopoverDescription>
        <Show when={issueTimes(props.account, Date.now())}>
          {(times) => <p class="text-muted tabular-nums">{times()}</p>}
        </Show>
      </PopoverContent>
    </Popover>
  );
}
