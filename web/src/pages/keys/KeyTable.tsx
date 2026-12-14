import { For } from "solid-js";
import type { APIKey } from "../../lib/keys";
import { Panel } from "../../ui/Feedback";
import { KeyRow, type Confirm } from "./KeyRow";

export type { Confirm };

const head =
  "border-b border-border pr-4.5 pb-2.75 text-[12px] font-[450] whitespace-nowrap text-muted";

export function KeyTable(props: {
  keys: APIKey[];
  onEdit: (key: APIKey) => void;
  onConfirm: (confirm: Confirm) => void;
}) {
  return (
    <Panel flush class="px-5.5 pt-3 pb-1.5 max-sm:px-4 max-sm:pt-1">
      <table class="w-full border-collapse text-[13px] max-sm:block">
        <thead class="max-sm:hidden">
          <tr>
            <th scope="col" class={`${head} text-left`}>
              Key
            </th>
            <th scope="col" class={`${head} text-right`}>
              Requests
            </th>
            <th scope="col" class={`${head} text-right`}>
              Tokens
            </th>
            <th scope="col" class={head}>
              <span class="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody class="max-sm:block">
          {/* Keyed by id, so a reload keeps each row, and an open menu in it. */}
          <For each={props.keys} keyed={(k) => k.id}>
            {(key) => (
              <KeyRow
                apiKey={key()}
                onEdit={props.onEdit}
                onConfirm={props.onConfirm}
              />
            )}
          </For>
        </tbody>
      </table>
    </Panel>
  );
}
