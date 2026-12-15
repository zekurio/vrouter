import { Match, Show, Switch } from "solid-js";
import { AccountsPage } from "../pages/accounts/AccountsPage";
import { ConnectDialog } from "../pages/accounts/connect/ConnectDialog";
import { KeysPage } from "../pages/keys/KeysPage";
import { ModelsPage } from "../pages/models/ModelsPage";
import { UsagePage } from "../pages/usage/UsagePage";
import { Loading, Notice } from "../ui/Feedback";
import type { Router } from "./router";
import { createWorkspace, useWorkspace, WorkspaceProvider } from "./workspace";

// Every page behind sign-in. Signing out unmounts it, which closes its client.
export function WorkspaceView(props: {
  router: Router;
  publicUrl: string;
  onUnauthorized: () => void;
  setUnsaved: (unsaved: boolean) => void;
}) {
  const workspace = createWorkspace({
    publicUrl: () => props.publicUrl,
    page: () => props.router.page(),
    navigate: (page) => props.router.navigate(page),
    onUnauthorized: () => props.onUnauthorized(),
    setUnsaved: (unsaved) => props.setUnsaved(unsaved),
  });
  const page = () => props.router.page();
  return (
    <WorkspaceProvider value={workspace}>
      <WorkspaceNotices />
      <Show when={workspace.state()}>
        <Switch>
          <Match when={page() === "Accounts"}>
            <AccountsPage />
          </Match>
          <Match when={page() === "Keys"}>
            <KeysPage />
          </Match>
          <Match when={page() === "Usage"}>
            <UsagePage />
          </Match>
        </Switch>
        {/* Stays mounted, so unsaved model drafts survive a look at another
            page. */}
        <div hidden={page() !== "Models"}>
          <ModelsPage active={page() === "Models"} />
        </div>
        <ConnectDialog />
      </Show>
    </WorkspaceProvider>
  );
}

const time = (at: string) =>
  new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

// The first load's spinner, and the one banner for a vrouter that does not
// answer. Without data the error shows at once. With data on screen a single
// failed poll says nothing, since the next one usually works. From the second
// failure on, a quiet line says how old the data is.
function WorkspaceNotices() {
  const workspace = useWorkspace();
  const retry = { label: "Try again", run: workspace.refresh };
  return (
    <Switch>
      <Match when={workspace.error() && !workspace.state()}>
        <Notice error action={retry} class="my-3.75">
          {workspace.error()}
        </Notice>
      </Match>
      <Match
        when={
          workspace.error() && workspace.failures() > 1
            ? workspace.state()
            : null
        }
      >
        {(state) => (
          <Notice action={retry} class="mb-4">
            Cannot reach vrouter. Showing data from {time(state().observedAt)}.
          </Notice>
        )}
      </Match>
      <Match when={workspace.loading() && !workspace.state()}>
        <Loading />
      </Match>
    </Switch>
  );
}
