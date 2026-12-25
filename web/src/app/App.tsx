import { createSignal, Loading, Match, Show, Switch } from "solid-js";
import { Toaster } from "../ui/Toast";
import { AppPreferences } from "./AppPreferences";
import { HelpDialog } from "./pages";
import { createRouter } from "./router";
import { createSession } from "./session";
import { SignedOut } from "./SignedOut";
import { TopBar } from "./TopBar";
import { WorkspaceView } from "./WorkspaceView";

// The page column. Signed in, a phone pins the navigation to the bottom
// edge, so the column leaves room for it.
const column =
  "mx-auto mt-5.5 max-w-[1280px] px-7.5 pb-16.25 max-xl:px-6 max-xl:pb-15 max-sm:mt-3 max-sm:px-4";

export function App() {
  const router = createRouter();
  // Set by a page while it holds unsaved work, which signing out would drop.
  let unsaved = false;
  const session = createSession(() => unsaved);
  const [help, setHelp] = createSignal(false);
  const ready = () => session.phase() === "ready";

  return (
    <AppPreferences>
      <TopBar
        signedIn={ready()}
        page={router.page()}
        navigate={router.navigate}
        onHelp={() => {
          setHelp(true);
        }}
        onSignOut={() => void session.signOut()}
      />
      <main
        class={[
          column,
          ready()
            ? "max-sm:pb-[calc(var(--nav-height)+28px)]"
            : "max-sm:pb-12.5",
        ]}
      >
        <Switch>
          <Match when={ready()}>
            <WorkspaceView
              router={router}
              publicUrl={session.auth()?.publicUrl ?? ""}
              onUnauthorized={session.sessionEnded}
              setUnsaved={(next) => {
                unsaved = next;
              }}
            />
          </Match>
          <Match when={!ready()}>
            <SignedOut session={session} />
          </Match>
        </Switch>
      </main>
      <Show when={session.auth()}>
        {(auth) => (
          <Loading>
            <HelpDialog
              open={help()}
              publicUrl={auth().publicUrl}
              onClose={() => {
                setHelp(false);
              }}
            />
          </Loading>
        )}
      </Show>
      <Toaster />
    </AppPreferences>
  );
}
