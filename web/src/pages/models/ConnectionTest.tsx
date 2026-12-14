import { createSignal, onSettled, Show } from "solid-js";
import {
  protocolPath,
  runConnectionTest,
  type Protocol,
  type TestOutcome,
} from "../../lib/protocols";
import { Button } from "../../ui/Button";
import { SecretField } from "../../ui/Field";

const stateColors: Record<TestOutcome["state"], string> = {
  passed: "text-green",
  incomplete: "text-amber",
  failed: "text-danger",
  cancelled: "text-subtle",
};
const labels: Record<TestOutcome["state"], string> = {
  passed: "Passed",
  incomplete: "Incomplete",
  failed: "Failed",
  cancelled: "Cancelled",
};
const note = "mt-1.5 text-[12px] leading-[1.6] wrap-anywhere";

// Sends a real request through the public endpoint with a key the user types
// in. The key stays in this component's state, so it is gone as soon as the
// dialog closes or the workspace is switched, and a running test is aborted.
export function ConnectionTest(props: {
  // Address the test calls, ending in /v1.
  base: string;
  protocol: Protocol;
  model: string;
  provider: string;
  // Why the test cannot run right now, if it cannot.
  blocked: string;
}) {
  const [key, setKey] = createSignal("");
  const [running, setRunning] = createSignal(false);
  const [reply, setReply] = createSignal("");
  const [outcome, setOutcome] = createSignal<TestOutcome | null>(null);
  // Path of the request on screen. The protocol can change after a run.
  const [path, setPath] = createSignal("");
  let abort: AbortController | null = null;
  onSettled(() => () => abort?.abort());

  async function run() {
    const secret = key().trim();
    if (!secret || running() || props.blocked !== "") return;
    const controller = new AbortController();
    abort = controller;
    setRunning(true);
    setReply("");
    setOutcome(null);
    setPath(`/v1${protocolPath(props.protocol)}`);
    const result = await runConnectionTest({
      base: props.base,
      protocol: props.protocol,
      model: props.model,
      provider: props.provider,
      key: secret,
      signal: controller.signal,
      onText: (text) => {
        if (!controller.signal.aborted) setReply(text);
      },
    });
    if (abort !== controller) return;
    abort = null;
    setRunning(false);
    setReply(result.text);
    setOutcome(result);
  }

  return (
    <section class="mt-7" aria-labelledby="connection-test">
      <h3 id="connection-test" class="text-[13px] font-[550]">
        Test this model
      </h3>
      <p class={[note, "text-muted"]}>
        Sends &quot;Reply with OK.&quot; to {props.base}
        {protocolPath(props.protocol)} with your API key. The request counts
        against that key like any other. The key is not saved.
      </p>
      <form
        class="mt-3 flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run();
        }}
      >
        <SecretField
          class="min-w-0 flex-1"
          label="API key"
          value={key()}
          onInput={(next) => {
            setKey(next);
          }}
          disabled={running()}
        />
        <Show
          when={running()}
          fallback={
            <Button
              type="submit"
              variant="primary"
              disabled={!key().trim() || props.blocked !== ""}
            >
              Run test
            </Button>
          }
        >
          <Button onClick={() => abort?.abort()}>Cancel</Button>
        </Show>
      </form>
      <Show when={props.blocked}>
        <p class={[note, "text-muted"]}>{props.blocked}</p>
      </Show>
      <Show when={running() || outcome() !== null}>
        <TestResult outcome={outcome()} path={path()} reply={reply()} />
      </Show>
    </section>
  );
}

// The status, details, and reply of the test that is running or last ran.
function TestResult(props: {
  outcome: TestOutcome | null;
  path: string;
  reply: string;
}) {
  const facts = () => {
    const o = props.outcome;
    if (!o) return "";
    return [
      o.status ? `HTTP ${o.status}` : "",
      `${(o.ms / 1000).toFixed(1)}s`,
      o.requestId ? `request ${o.requestId}` : "",
    ]
      .filter(Boolean)
      .join(" · ");
  };
  return (
    <div
      class="mt-3 rounded-lg border border-line bg-well px-3 py-2.5"
      role="status"
    >
      <div class="flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-[12px]">
        <strong
          class={[
            "font-[550]",
            props.outcome ? stateColors[props.outcome.state] : "text-subtle",
          ]}
        >
          {props.outcome
            ? labels[props.outcome.state]
            : "Waiting for the response"}
        </strong>
        <code class="text-subtle">POST {props.path}</code>
        <Show when={facts()}>
          <span class="ml-auto text-muted tabular-nums">{facts()}</span>
        </Show>
      </div>
      <Show when={props.outcome?.detail}>
        <p class={[note, "text-subtle"]}>{props.outcome?.detail}</p>
      </Show>
      <Show when={(props.outcome?.ignored.length ?? 0) > 0}>
        <p class={[note, "text-subtle"]}>
          Provider does not use: {props.outcome?.ignored.join(", ")}.
        </p>
      </Show>
      <Show when={props.reply}>
        <pre
          class="mt-2 max-h-30 overflow-auto text-[12px] leading-[1.6] whitespace-pre-wrap text-text wrap-anywhere"
          tabindex="0"
        >
          {props.reply}
        </pre>
      </Show>
    </div>
  );
}
