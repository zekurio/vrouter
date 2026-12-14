import { LogIn } from "@lucide/solid";
import { createSignal, Match, Show, Switch } from "solid-js";
import { Button } from "../ui/Button";
import { Loading, Notice } from "../ui/Feedback";
import { SecretField } from "../ui/Field";
import type { Session } from "./session";

// Everything before the workspace: the first load, a vrouter that does not
// answer, and sign-in.
export function SignedOut(props: { session: Session }) {
  const session = () => props.session;
  const [key, setKey] = createSignal("");
  return (
    <Switch>
      <Match when={session().phase() === "loading"}>
        <Loading />
      </Match>
      <Match when={session().phase() === "error"}>
        <Notice
          error
          class="my-3.75"
          action={{ label: "Try again", run: () => void session().load() }}
        >
          {session().error()}
        </Notice>
      </Match>
      <Match when={session().phase() === "login"}>
        {/* Centred in the space under the header, a little above the middle. */}
        <div class="flex min-h-[calc(100dvh-190px)] items-center justify-center pb-[8dvh]">
          <section class="w-full max-w-[380px] rounded-2xl bg-surface p-7.5 light:ring-1 light:ring-border max-sm:p-6">
            <h1 class="text-[26px] leading-[1.2] font-semibold tracking-[-0.6px]">
              Sign in to vrouter
            </h1>
            <p class="mt-3 text-[14px] leading-[1.55] text-subtle">
              One endpoint for your Claude and Codex accounts.
            </p>
            {/* Why the last sign-in or session ended. */}
            <Show when={session().loginError()}>
              <Notice error inset class="mt-4.5">
                {session().loginError()}
              </Notice>
            </Show>
            <form
              class="mt-5.5"
              onSubmit={(e) => {
                e.preventDefault();
                void session().signIn(key());
              }}
            >
              <SecretField
                label="Admin key"
                value={key()}
                onInput={(next) => {
                  setKey(next);
                }}
                description="The value of VROUTER_ADMIN_KEY. Without one, vrouter prints a new key each time it starts."
                required
                autofocus
                autocomplete="current-password"
              />
              <Button variant="primary" size="wide" type="submit" class="mt-4">
                <LogIn size={15} /> Sign in
              </Button>
            </form>
          </section>
        </div>
      </Match>
    </Switch>
  );
}
