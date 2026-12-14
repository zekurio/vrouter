import {
  createEffect,
  createMemo,
  createSignal,
  Match,
  Show,
  Switch,
} from "solid-js";
import { useWorkspace } from "../../../app/workspace";
import {
  connectable,
  providerLabel,
  providerStyle,
} from "../../../lib/providers";
import { Dialog, keepLast } from "../../../ui/Dialog";
import { Loading } from "../../../ui/Feedback";
import { toast } from "../../../ui/Toast";
import { ProviderChoice } from "./ProviderChoice";
import { createSignIn } from "./signIn";
import { BackButton, SignInFailed, SignInSteps } from "./SignInSteps";

const usable = (provider: string | undefined) =>
  provider !== undefined && connectable.includes(provider) ? provider : null;

// Signs in to a provider to add an account, or to renew a saved one. Opened
// from any page with workspace.openConnect; without a provider it asks for
// one first. Closing it, however the user does, releases the sign-in.
export function ConnectDialog() {
  const workspace = useWorkspace();
  const open = () => workspace.connect() !== null;
  // Kept while the dialog animates out.
  const target = keepLast(() => workspace.connect());
  // The provider being signed in to: the target's, else the one chosen here.
  // Every open starts again from the target.
  const [picked, setPicked] = createSignal<string | null>(() =>
    usable(target()?.provider),
  );
  const offered = () => usable(target()?.provider) === null;
  const accountId = () => target()?.accountId ?? "";
  // Bumped to start over with the same provider and account.
  const [attempt, setAttempt] = createSignal(0);

  const signIn = createSignIn(workspace.request, () => {
    toast(accountId() ? "Account reconnected" : "Account connected");
    workspace.refresh();
    workspace.closeConnect();
  });

  const run = createMemo(() => {
    const provider = picked();
    return open() && provider !== null
      ? { provider, accountId: accountId(), attempt: attempt() }
      : null;
  });
  createEffect(run, (next) => {
    if (next === null) return undefined;
    signIn.start(next.provider, next.accountId);
    return () => {
      signIn.stop();
    };
  });

  const view = createMemo(() => {
    if (picked() === null) return "choice";
    if (signIn.phase() === "error") return "failed";
    return signIn.session() ? "steps" : "starting";
  });
  // A view that replaces the one holding focus would drop it on the page.
  // Focus then moves to the top of the new view, so Tab and a screen reader
  // carry on inside the dialog.
  let body: HTMLDivElement | undefined;
  createEffect(view, () => {
    const active = document.activeElement;
    if (body?.isConnected === true && (!active || active === document.body))
      body.focus();
  });

  const title = () => {
    const provider = picked();
    if (provider === null) return "Add an account";
    const name = providerLabel(provider);
    return accountId() ? `Reconnect ${name} account` : `Add a ${name} account`;
  };
  const back = () => {
    setPicked(null);
  };

  return (
    <Dialog
      open={open()}
      onClose={() => {
        workspace.closeConnect();
      }}
      title={title()}
      width="sm"
    >
      <div
        ref={(el: HTMLDivElement) => {
          body = el;
        }}
        tabindex={-1}
        class="outline-none"
        style={providerStyle(picked() ?? "")}
      >
        <Switch>
          <Match when={view() === "choice"}>
            <ProviderChoice
              choose={(provider) => {
                setPicked(provider);
              }}
            />
          </Match>
          <Match when={view() === "starting"}>
            <Loading label="Starting sign-in" />
          </Match>
          <Match when={view() === "steps" && signIn.session()} keyed>
            {(session) => (
              <SignInSteps
                session={session}
                now={signIn.now()}
                lost={signIn.lost()}
                submit={signIn.submit}
              />
            )}
          </Match>
          <Match when={view() === "failed"}>
            <SignInFailed
              error={signIn.error()}
              backLabel={offered() ? "Back" : "Close"}
              onBack={() => {
                if (offered()) back();
                else workspace.closeConnect();
              }}
              onRetry={() => {
                setAttempt((n) => n + 1);
              }}
            />
          </Match>
        </Switch>
        <Show when={offered() && view() !== "choice" && view() !== "failed"}>
          <BackButton onClick={back} />
        </Show>
      </div>
    </Dialog>
  );
}
