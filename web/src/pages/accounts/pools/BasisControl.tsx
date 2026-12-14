import { Show } from "solid-js";
import { bases, basisLabel } from "../../../lib/poolForecast";
import { Segmented } from "../../../ui/Segmented";
import type { PoolForecasts } from "./forecasts";

const options = bases.map((value) => ({ value, label: basisLabel[value] }));

// True when at least one pool has a forecast for the basis to change.
export const anyForecast = (pools: PoolForecasts) =>
  [...pools.forecasts().values()].some((f) => f !== null);

// What the pool forecasts take as the coming rate of spending. It scopes
// every pool, so the page shows it once. Renders nothing while no pool has a
// forecast.
export function BasisControl(props: { pools: PoolForecasts }) {
  return (
    <Show when={anyForecast(props.pools)}>
      <div class="flex items-center gap-2.5">
        <span class="text-[13px] text-muted" aria-hidden="true">
          Burn rate
        </span>
        <Segmented
          label="Burn rate"
          value={props.pools.basis()}
          onChange={(next) => {
            props.pools.choose(next);
          }}
          options={options}
          size="sm"
        />
      </div>
    </Show>
  );
}
