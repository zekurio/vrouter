import { RefreshCw } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { IconButton } from "../ui/Button";
import { useWorkspace } from "./workspace";

// The top of every page: its title, its actions, and Refresh, which reads the
// models and accounts again and with them the page's own data.
export function PageHeader(props: {
  title: string;
  // A short muted remark beside the title.
  note?: string | undefined;
  // The page's actions, primary one first. Refresh follows them.
  children?: JSX.Element;
}) {
  const workspace = useWorkspace();
  const refreshed = () => {
    const at = workspace.state()?.observedAt;
    return at === undefined
      ? "Refresh"
      : `Refresh. Last read ${new Date(at).toLocaleTimeString()}`;
  };
  return (
    <header class="mb-5 flex min-h-10 flex-wrap items-center justify-between gap-x-4 gap-y-3 max-sm:mb-4">
      <div class="flex min-w-0 flex-wrap items-baseline gap-x-3.5 gap-y-1">
        <h1 class="text-[26px] leading-[1.2] font-semibold tracking-[-0.6px] max-sm:text-[23px]">
          {props.title}
        </h1>
        <Show when={props.note}>
          <span class="text-[14px] text-muted">{props.note}</span>
        </Show>
      </div>
      <div class="flex items-center gap-2">
        {props.children}
        <IconButton
          label={refreshed()}
          size="lg"
          loading={workspace.loading()}
          onClick={workspace.refresh}
        >
          <RefreshCw size={16} />
        </IconButton>
      </div>
    </header>
  );
}
