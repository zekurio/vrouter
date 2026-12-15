import { createSignal, Show } from "solid-js";
import type { ManagedModel } from "../../lib/models";
import type { Protocol } from "../../lib/protocols";
import { Dialog, keepLast } from "../../ui/Dialog";
import { ModelDetails } from "./ModelDetails";
import { ModelRequest } from "./ModelRequest";
import { ModelSettingsForm } from "./ModelSettingsForm";
import type { ModelSettingsState } from "./settings";

// The selected model: its settings first, then the facts about it, then how
// a client calls it, with a connection test. The protocol choice lives here,
// outside the content, so it is kept across openings.
export function ModelDialog(props: {
  model: ManagedModel | null;
  data: ModelSettingsState;
  onClose: () => void;
}) {
  const shown = keepLast(() => props.model);
  const [protocol, setProtocol] = createSignal<Protocol>("responses");
  return (
    <Dialog
      open={props.model !== null}
      onClose={props.onClose}
      title={shown()?.name ?? ""}
    >
      <Show when={shown()}>
        {(m) => (
          <>
            <ModelSettingsForm model={m()} data={props.data} />
            <ModelDetails
              model={m()}
              exposed={props.data.view().exposedID(m())}
            />
            <ModelRequest
              model={m()}
              exposed={props.data.view().exposedID(m())}
              changed={props.data.view().isChanged(m())}
              protocol={protocol()}
              onProtocol={(next) => {
                setProtocol(next);
              }}
            />
          </>
        )}
      </Show>
    </Dialog>
  );
}
