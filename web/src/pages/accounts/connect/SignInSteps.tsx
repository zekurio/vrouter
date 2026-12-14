import { ArrowLeft, ExternalLink } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import { createSignal, Match, Show, Switch } from "solid-js";
import { providerLabel } from "../../../lib/providers";
import type { Connection } from "../../../lib/types";
import { Button, LinkButton, TextButton } from "../../../ui/Button";
import { DialogActions, DialogError } from "../../../ui/Dialog";
import { CopyField } from "../../../ui/CopyField";
import { Paste } from "./Paste";
import { Spinner } from "../../../ui/Spinner";

const stepTitle = "text-[13px] font-[550]";

// m:ss left on the session's link.
const countdown = (session: Connection, now: number) => {
  const left = Math.max(0, new Date(session.expiresAt).getTime() - now);
  const seconds = Math.floor(left / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

// A numbered step: the one control to do it with, and a title only where
// the control does not say what to do.
function Step(props: { n: number; title?: string; children: JSX.Element }) {
  return (
    <li class="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3">
      <span
        class={[
          "flex size-6 items-center justify-center rounded-full border border-line text-[12px] text-provider tabular-nums",
          props.title === undefined ? "mt-1 max-sm:mt-2" : "mt-0",
        ]}
        aria-hidden="true"
      >
        {props.n}
      </span>
      <div>
        <Show when={props.title}>
          <h3 class={[stepTitle, "mt-0.5 mb-2.5"]}>{props.title}</h3>
        </Show>
        {props.children}
      </div>
    </li>
  );
}

function OpenLink(props: { session: Connection }) {
  return (
    <LinkButton href={props.session.url} external variant="primary">
      Open {providerLabel(props.session.provider)} sign-in
      <ExternalLink size={14} aria-hidden="true" />
    </LinkButton>
  );
}

export type StepsProps = {
  session: Connection;
  now: number;
  // A status check failed; the sign-in goes on.
  lost: boolean;
  submit: (pasted: string) => Promise<void>;
};

// What the user does for each flow the server picked: open the provider's
// page, enter a code there, or paste what the provider gave back.
export function SignInSteps(props: StepsProps) {
  const [submitted, setSubmitted] = createSignal(false);
  const name = () => providerLabel(props.session.provider);
  const paste = () => (
    <Paste
      session={props.session}
      submit={async (value) => {
        await props.submit(value);
        setSubmitted(true);
      }}
      submitted={submitted()}
    />
  );
  return (
    <div class="mt-5">
      <Switch>
        <Match when={props.session.flow === "device"}>
          <ol class="grid gap-5">
            <Step n={1} title={`Enter this code at ${name()} sign-in`}>
              <CopyField
                value={props.session.userCode ?? ""}
                label="Copy code"
              />
            </Step>
            <Step n={2}>
              <OpenLink session={props.session} />
            </Step>
          </ol>
        </Match>
        <Match when={props.session.flow === "code"}>
          <ol class="grid gap-5">
            <Step n={1}>
              <OpenLink session={props.session} />
            </Step>
            <Step n={2}>{paste()}</Step>
          </ol>
        </Match>
        <Match when={props.session.flow === "loopback"}>
          <OpenLink session={props.session} />
        </Match>
      </Switch>
      <Waiting
        session={props.session}
        now={props.now}
        lost={props.lost}
        submitted={submitted()}
      />
      <Show when={props.session.flow === "loopback"}>
        <div class="mt-5 border-t border-border pt-4.5">{paste()}</div>
      </Show>
    </div>
  );
}

// The countdown, or why there is none. Announced politely as it changes
// phase, not every second.
function Waiting(props: {
  session: Connection;
  now: number;
  lost: boolean;
  submitted: boolean;
}) {
  return (
    <p class="mt-5 flex items-center gap-2 text-[12px] leading-[1.6] text-subtle">
      <Spinner size={13} class="shrink-0" />
      <span role="status">
        <Show
          when={!props.lost}
          fallback={
            <span class="text-amber">
              Lost contact with vrouter. Still waiting.
            </span>
          }
        >
          {props.submitted ? "Finishing sign-in." : "Waiting for sign-in."}
        </Show>
      </span>
      <span class="ml-auto text-muted tabular-nums">
        Expires in {countdown(props.session, props.now)}
      </span>
    </p>
  );
}

// Back to the provider choice, when the dialog offered one.
export function BackButton(props: { onClick: () => void }) {
  // The wrapper holds the margin: the text button's own one gives it a
  // phone-sized target.
  return (
    <div class="mt-5">
      <TextButton onClick={() => props.onClick()}>
        <ArrowLeft size={13} aria-hidden="true" /> Back
      </TextButton>
    </div>
  );
}

// The sign-in failed or expired. Starting again opens a new session.
export function SignInFailed(props: {
  error: string;
  backLabel: string;
  onBack: () => void;
  onRetry: () => void;
}) {
  return (
    <>
      <DialogError>{props.error}</DialogError>
      <DialogActions>
        <Button onClick={() => props.onBack()}>{props.backLabel}</Button>
        <Button variant="primary" onClick={() => props.onRetry()}>
          Start again
        </Button>
      </DialogActions>
    </>
  );
}
