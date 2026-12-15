import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { Button } from "./Button";
import {
  empty,
  loading,
  notice,
  noticeAction,
  panel,
  panelFrame,
} from "./classes";
import { Spinner } from "./Spinner";

// The one thing to do about a notice or an empty list.
export type Action = { label: string; run: () => void };

export type NoticeProps = {
  // Something failed: danger colour, and announced at once.
  error?: boolean;
  // Inside a panel or dialog: the well colour.
  inset?: boolean;
  action?: Action;
  // Margins and placement.
  class?: string;
  children: JSX.Element;
};

// A message above or inside the content. An error is an alert, anything else
// a polite status.
// <Notice error action={{ label: "Try again", run: reload }}>{message()}</Notice>
export function Notice(props: NoticeProps) {
  return (
    <div
      class={[
        notice({
          error: props.error === true,
          inset: props.inset === true,
        }),
        props.class,
      ]}
      role={props.error === true ? "alert" : "status"}
    >
      {props.children}
      <Show when={props.action}>
        {(action) => (
          <button
            type="button"
            class={noticeAction}
            onClick={() => action().run()}
          >
            {action().label}
          </button>
        )}
      </Show>
    </div>
  );
}

// A view's first load, centred where its content will be.
// <Loading />
export function Loading(props: { label?: string }) {
  return (
    <div class={loading} role="status" aria-label={props.label ?? "Loading"}>
      <Spinner size={22} />
    </div>
  );
}

export type EmptyProps = {
  // One quiet line saying what is missing: "No keys yet".
  children: JSX.Element;
  action?: Action;
  // Margins and placement.
  class?: string;
};

// What an empty list shows, where its first row would be.
// <Empty action={{ label: "Clear filters", run: clear }}>No matching models</Empty>
export function Empty(props: EmptyProps) {
  return (
    <div class={[empty, props.class]}>
      <p>{props.children}</p>
      <Show when={props.action}>
        {(action) => (
          <Button onClick={() => action().run()}>{action().label}</Button>
        )}
      </Show>
    </div>
  );
}

export type PanelProps = {
  // flush leaves the padding to the content, for a table or a list whose
  // rows run to the edges.
  flush?: boolean;
  // A section with its own heading should be named by it: pass the
  // heading's id.
  labelledby?: string;
  // Margins and placement.
  class?: string;
  children: JSX.Element;
};

// A group of a page's content on the surface colour.
// <Panel labelledby="cost-heading"><h2 id="cost-heading">Cost</h2>…</Panel>
export function Panel(props: PanelProps) {
  return (
    <section
      class={[props.flush === true ? panelFrame : panel, props.class]}
      aria-labelledby={props.labelledby}
    >
      {props.children}
    </section>
  );
}
