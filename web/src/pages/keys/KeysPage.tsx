import { Plus } from "@lucide/solid";
import { createSignal, Match, Switch } from "solid-js";
import { PageHeader } from "../../app/PageHeader";
import { Button } from "../../ui/Button";
import { Empty, Loading, Notice } from "../../ui/Feedback";
import { ConfirmKey } from "./ConfirmKey";
import { KeyDialog, type Editor } from "./KeyDialog";
import { KeyTable, type Confirm } from "./KeyTable";
import { createKeys } from "./list";

// The API keys clients call the gateway with.
export function KeysPage() {
  const keys = createKeys();
  const [editor, setEditor] = createSignal<Editor | null>(null);
  const [confirming, setConfirming] = createSignal<Confirm | null>(null);

  const create = () => {
    setEditor({ target: null });
  };
  return (
    <>
      <PageHeader
        title="Keys"
        note={
          (keys.list.data()?.length ?? 0) > 0
            ? "Usage since each key was created"
            : undefined
        }
      >
        <Button variant="primary" size="lg" onClick={create}>
          <Plus size={15} aria-hidden="true" /> Create key
        </Button>
      </PageHeader>
      <Switch>
        <Match when={keys.list.data()?.length === 0}>
          <Empty action={{ label: "Create key", run: create }}>
            No keys yet. Apps send a key with every call to vrouter; give each
            one its own so you can tell them apart and revoke one alone.
          </Empty>
        </Match>
        <Match when={keys.list.data()}>
          {(list) => (
            <KeyTable
              keys={list()}
              onEdit={(target) => {
                setEditor({ target });
              }}
              onConfirm={(confirm) => {
                setConfirming(confirm);
              }}
            />
          )}
        </Match>
        {/* A reload that fails behind a list on screen needs no message. */}
        <Match when={keys.list.error()}>
          <Notice
            error
            class="my-3.75"
            action={{ label: "Try again", run: () => void keys.list.reload() }}
          >
            {keys.list.error()}
          </Notice>
        </Match>
        <Match when={true}>
          <Loading />
        </Match>
      </Switch>
      <KeyDialog
        editor={editor()}
        onSaved={keys.put}
        onClose={() => {
          setEditor(null);
        }}
      />
      <ConfirmKey
        confirm={confirming()}
        onClose={() => {
          setConfirming(null);
        }}
        onRevoked={keys.put}
        onDeleted={keys.remove}
      />
    </>
  );
}
