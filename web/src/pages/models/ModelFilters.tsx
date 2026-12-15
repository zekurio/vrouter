import { Show } from "solid-js";
import type { Status } from "../../lib/models";
import { providerName } from "../../lib/providers";
import { SearchField } from "../../ui/Field";
import { ProviderBrand } from "../../ui/ProviderBrand";
import { Select, type SelectOption } from "../../ui/Select";

const statuses: SelectOption<Status>[] = [
  { value: "all", label: "All models" },
  { value: "enabled", label: "Enabled" },
  { value: "disabled", label: "Disabled" },
  { value: "changed", label: "Unsaved" },
];

export type Filter = { search: string; provider: string; status: Status };
export const noFilter: Filter = { search: "", provider: "all", status: "all" };

// Search, provider and status on one line. A phone gives the search its own
// row and the two selects share the next.
export function ModelFilters(props: {
  filter: Filter;
  onChange: (patch: Partial<Filter>) => void;
  providers: string[];
}) {
  return (
    <div class="mb-3 flex items-center gap-2 max-sm:flex-wrap">
      <SearchField
        class="flex-1 max-sm:basis-full"
        label="Search models"
        value={props.filter.search}
        onInput={(search) => {
          props.onChange({ search });
        }}
      />
      <Show when={props.providers.length > 1}>
        <Select
          class="max-sm:flex-1"
          label="Filter by provider"
          value={props.filter.provider}
          options={[
            { value: "all", label: "All providers" },
            ...props.providers.map((p) => ({
              value: p,
              label: providerName(p),
              icon: <ProviderBrand provider={p} small />,
            })),
          ]}
          onChange={(provider) => {
            props.onChange({ provider });
          }}
        />
      </Show>
      <Select
        class="max-sm:flex-1"
        label="Filter by status"
        value={props.filter.status}
        options={statuses}
        onChange={(status) => {
          props.onChange({ status });
        }}
      />
    </div>
  );
}
