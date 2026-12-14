import { Match, Switch } from "solid-js";
import { useWorkspace } from "../../app/workspace";
import { Empty, Loading, Notice } from "../../ui/Feedback";
import type { ModelSettingsState } from "./settings";

// One message at most. A settings load that failed and a catalog warning
// describe the same trouble, so the error stands in for both. Once the
// settings are on screen, a failed reload in the background is not worth a
// banner.
export function ModelsNotice(props: { data: ModelSettingsState }) {
  const workspace = useWorkspace();
  return (
    <Switch>
      <Match when={!props.data.editable() && props.data.loadError()}>
        <Notice
          error
          class="mb-4"
          action={{ label: "Try again", run: () => void props.data.load() }}
        >
          {props.data.loadError()}
        </Notice>
      </Match>
      <Match when={workspace.state()?.warnings[0]}>
        {(warning) => <Notice class="mb-4">{warning()}</Notice>}
      </Match>
    </Switch>
  );
}

// What the page shows when no model is listed: no match for the filters, the
// first load, or no models at all.
export function NoModels(props: {
  data: ModelSettingsState;
  onClearFilters: () => void;
}) {
  const workspace = useWorkspace();
  return (
    <Switch>
      <Match when={props.data.rows().length > 0}>
        <Empty
          class="mt-6"
          action={{ label: "Clear filters", run: props.onClearFilters }}
        >
          No matching models
        </Empty>
      </Match>
      <Match when={props.data.loading() && !props.data.editable()}>
        <Loading />
      </Match>
      <Match when={true}>
        <Empty
          action={{
            label: "Add account",
            run: () => {
              workspace.openConnect();
            },
          }}
        >
          Models appear once an account is connected.
        </Empty>
      </Match>
    </Switch>
  );
}
