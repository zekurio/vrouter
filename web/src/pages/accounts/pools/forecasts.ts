import { usePreference } from "@ui-sdk/solid/preferences";
import {
  createEffect,
  createMemo,
  createSignal,
  type Accessor,
} from "solid-js";
import { poolBasis } from "../../../app/preferences";
import { useWorkspace } from "../../../app/workspace";
import {
  accountRates,
  DAY,
  forecast,
  headline,
  type Basis,
  type PoolForecast,
  type QuotaHistory,
} from "../../../lib/poolForecast";
import type { Account } from "../../../lib/types";

export type PoolForecasts = {
  basis: Accessor<Basis>;
  choose: (basis: Basis) => void;
  // By provider. Null when no account of the pool reports its allowance.
  forecasts: Accessor<Map<string, PoolForecast | null>>;
  // Spending rates by account id, then by window id, on the chosen basis.
  rates: Accessor<Map<string, Map<string, number | null>>>;
};

// The most windows one history request may ask for, as the gateway allows.
const maxWindows = 8;

// The /api/quota-history query for the accounts' windows, or "" when none
// reports a window.
function historyQuery(accounts: Account[]) {
  const shown = accounts.flatMap((a) => a.windows ?? []);
  // Headline windows first, as the pools need them; the gateway caps the
  // count.
  const lead = new Set(accounts.map((a) => headline(a)?.id ?? ""));
  const windows = [...new Set(shown.map((w) => w.id))]
    .toSorted((a, b) => Number(lead.has(b)) - Number(lead.has(a)))
    .slice(0, maxWindows)
    .toSorted();
  if (windows.length === 0) return "";
  const longest = Math.max(0, ...shown.map((w) => w.seconds ?? 0)) * 1000;
  const days = Math.min(30, Math.max(1, Math.ceil(longest / DAY)) + 1);
  return windows
    .map((w) => `window=${encodeURIComponent(w)}`)
    .concat(`days=${days}`)
    .join("&");
}

// Each pool's forecast by provider, each account's window rates on the same
// basis, and the basis they project from, which the browser remembers. The
// history loads again with every reload of the workspace; a failed load keeps
// the last history, and the forecasts still have the current reports.
export function createPoolForecasts(
  accounts: Accessor<Account[]>,
): PoolForecasts {
  const workspace = useWorkspace();
  const preference = usePreference(poolBasis);
  const basis = () => preference().value;
  const query = createMemo(() => historyQuery(accounts()));
  const [history, setHistory] = createSignal<QuotaHistory[]>([]);
  // Not createLoader: its load cannot take the query it is reloading for.
  createEffect(
    () => [workspace.reloadKey(), query()] as const,
    ([, wanted]) => {
      if (wanted === "") return undefined;
      let current = true;
      const load = async () => {
        try {
          const result = await workspace.request<{ history: QuotaHistory[] }>(
            `/api/quota-history?${wanted}`,
          );
          if (current) setHistory(result.history);
        } catch {
          // Keep the last history.
        }
      };
      void load();
      return () => {
        current = false;
      };
    },
  );

  const forecasts = createMemo(() => {
    const list = accounts();
    const recorded = history();
    const chosen = basis();
    const now = Date.now();
    const pools = new Set(list.map((a) => a.provider));
    return new Map(
      [...pools].map((p): [string, PoolForecast | null] => [
        p,
        forecast(
          list.filter((a) => a.provider === p),
          recorded,
          chosen,
          now,
        ),
      ]),
    );
  });
  const rates = createMemo(() => {
    const recorded = history();
    const pools = forecasts();
    return new Map(
      accounts().map((a) => [
        a.id,
        accountRates(a, recorded, pools.get(a.provider) ?? null),
      ]),
    );
  });

  return {
    basis,
    choose: (next) => {
      poolBasis.set(next);
    },
    forecasts,
    rates,
  };
}
