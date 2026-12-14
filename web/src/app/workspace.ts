import {
  createContext,
  createMemo,
  createSignal,
  onSettled,
  useContext,
  type Accessor,
} from "solid-js";
import {
  createClient,
  errorMessage,
  isStale,
  statusOf,
  type APIRequest,
} from "../lib/api";
import type { State } from "../lib/types";
import type { Page } from "./router";

// What every page behind sign-in shares: the API client, the models and
// accounts it polls, and the way to move between pages.
export type Workspace = {
  request: APIRequest;
  // Null until the first load answers.
  state: Accessor<State | null>;
  // Changes with every load of the state. Pages reload their own data on it.
  reloadKey: Accessor<string>;
  loading: Accessor<boolean>;
  error: Accessor<string>;
  // Loads that failed in a row.
  failures: Accessor<number>;
  // Reads the state again, after a change or when the user asks.
  refresh: () => void;
  // The address clients send requests to.
  endpoint: Accessor<string>;
  page: Accessor<Page>;
  navigate: (page: Page) => void;
  // The provider sign-in that is open, if any. Any page can open it.
  connect: Accessor<ConnectTarget | null>;
  openConnect: (target?: ConnectTarget) => void;
  closeConnect: () => void;
  // True while a page holds unsaved changes, which leaving would drop.
  setUnsaved: (unsaved: boolean) => void;
};

// A provider sign-in to open. Without a provider the dialog asks which one.
// accountId renews a saved account instead of adding a new one.
export type ConnectTarget = { provider?: string; accountId?: string };

const WorkspaceContext = createContext<Workspace>();
export const WorkspaceProvider = WorkspaceContext;
export const useWorkspace = () => useContext(WorkspaceContext);

type Options = {
  publicUrl: Accessor<string>;
  page: Accessor<Page>;
  navigate: (page: Page) => void;
  onUnauthorized: () => void;
  setUnsaved: (unsaved: boolean) => void;
};

// Loads the models and accounts, polls them while the page is visible, and
// retries with a growing delay while vrouter cannot be reached. Created when
// the user signs in and disposed on sign-out, which closes its client.
export function createWorkspace(options: Options): Workspace {
  const client = createClient({ onUnauthorized: options.onUnauthorized });
  const [state, setState] = createSignal<State | null>(null);
  const [loading, setLoading] = createSignal(true);
  const [error, setError] = createSignal("");
  const [failures, setFailures] = createSignal(0);
  const [connect, setConnect] = createSignal<ConnectTarget | null>(null);
  let sequence = 0;
  let pending = false;
  const retry = { delay: 0, timer: 0 };

  async function load(background = false): Promise<void> {
    if (background && pending) return;
    pending = true;
    const current = ++sequence;
    clearTimeout(retry.timer);
    setLoading(true);
    // A background refresh keeps the last error on screen until it succeeds.
    if (!background) setError("");
    try {
      const next = await client.request<State>("/api/state");
      if (current !== sequence) return;
      retry.delay = 0;
      setError("");
      setFailures(0);
      setState(next);
    } catch (err) {
      if (current !== sequence || isStale(err)) return;
      if (statusOf(err) === 401) return;
      setError(errorMessage(err, "Could not load models and accounts."));
      setFailures((n) => n + 1);
      // Try again soon instead of waiting for the next poll, backing off while
      // vrouter stays unreachable.
      retry.delay = Math.min(retry.delay * 2 || 3000, 60000);
      retry.timer = window.setTimeout(() => void load(true), retry.delay);
    } finally {
      if (current === sequence) {
        setLoading(false);
        pending = false;
      }
    }
  }

  onSettled(() => {
    void load();
    const poll = () => {
      if (document.visibilityState === "visible") void load(true);
    };
    const timer = window.setInterval(poll, 60000);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(timer);
      clearTimeout(retry.timer);
      document.removeEventListener("visibilitychange", poll);
      client.close();
    };
  });

  return {
    request: client.request,
    state,
    reloadKey: createMemo(() => state()?.observedAt ?? ""),
    loading,
    error,
    failures,
    refresh: () => void load(),
    endpoint: () => `${options.publicUrl() || location.origin}/v1`,
    page: options.page,
    navigate: options.navigate,
    connect,
    openConnect: (target = {}) => {
      setConnect(target);
    },
    closeConnect: () => {
      setConnect(null);
    },
    setUnsaved: options.setUnsaved,
  };
}
