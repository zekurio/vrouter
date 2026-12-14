import { createEffect, createMemo, createSignal, For, Show } from "solid-js";
import { PageHeader } from "../../app/PageHeader";
import { filterModels, keyOf } from "../../lib/models";
import { ModelDialog } from "./ModelDialog";
import { ModelFilters, noFilter, type Filter } from "./ModelFilters";
import { ModelGroup } from "./ModelGroup";
import { ModelsNotice, NoModels } from "./ModelsStates";
import { SaveBar } from "./SaveBar";
import { createModelSettings } from "./settings";

// Every model the connected providers offer, by provider. Switching one on or
// off and editing its exposed ID are drafts until Save sends them all.
export function ModelsPage(props: {
  // False while another page is shown. The page stays mounted to keep drafts.
  active: boolean;
}) {
  const data = createModelSettings();
  const [filter, setFilter] = createSignal<Filter>(noFilter);
  const [selected, setSelected] = createSignal<string | null>(null);

  // A dialog left open inside the hidden page would block the page shown.
  createEffect(
    () => props.active,
    (active) => {
      if (!active) setSelected(null);
    },
  );

  const filtered = createMemo(() =>
    filterModels(data.rows(), data.view(), filter()),
  );
  const groups = createMemo(() =>
    data
      .providers()
      .map((p) => ({
        provider: p,
        group: filtered().filter((m) => m.provider === p),
        all: data.rows().filter((m) => m.provider === p),
      }))
      .filter((g) => g.group.length > 0),
  );
  const detail = createMemo(
    () => data.rows().find((m) => keyOf(m) === selected()) ?? null,
  );
  const dirty = () => data.view().changed.length > 0;

  return (
    // On a phone the save bar is fixed over the end of the list, which then
    // leaves room for it.
    <div class={{ "max-sm:pb-20": dirty() }}>
      <PageHeader title="Models" />
      <ModelsNotice data={data} />
      <Show when={data.rows().length > 0}>
        <ModelFilters
          filter={filter()}
          providers={data.providers()}
          onChange={(patch) => {
            setFilter((f) => ({ ...f, ...patch }));
          }}
        />
      </Show>
      <div class="grid gap-3">
        <For each={groups()} keyed={(g) => g.provider}>
          {(g) => (
            <ModelGroup
              provider={g().provider}
              group={g().group}
              all={g().all}
              data={data}
              onOpen={(key) => {
                setSelected(key);
              }}
            />
          )}
        </For>
      </div>
      <Show when={filtered().length === 0}>
        <NoModels
          data={data}
          onClearFilters={() => {
            setFilter(noFilter);
          }}
        />
      </Show>
      {/* Only while shown: the bar lifts the toasts, which other pages
          must not keep. */}
      <Show when={dirty() && props.active}>
        <SaveBar data={data} />
      </Show>
      <ModelDialog
        model={detail()}
        data={data}
        onClose={() => {
          setSelected(null);
        }}
      />
    </div>
  );
}
