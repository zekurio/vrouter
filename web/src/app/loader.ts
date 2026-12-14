import { createEffect, createSignal, type Accessor } from "solid-js";
import { errorMessage, isStale } from "../lib/api";

// Data a page reads from the API. It loads once, and again each time `when`
// changes, which pages tie to the workspace's reload key. A reload keeps the
// last data on screen, and a failed one keeps it too: `error` then says why
// the data is old. `when` returning null skips the load.
export function createLoader<T>(
  load: () => Promise<T>,
  options: {
    when?: Accessor<unknown>;
    // Shown when the failure carries no message of its own.
    fallback: string;
  },
) {
  const [data, setData] = createSignal<T | null>(null);
  const [error, setError] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  let sequence = 0;

  async function reload() {
    const current = ++sequence;
    setLoading(true);
    try {
      const next = await load();
      if (current !== sequence) return;
      setData(() => next);
      setError("");
    } catch (err) {
      if (current !== sequence || isStale(err)) return;
      setError(errorMessage(err, options.fallback));
    } finally {
      if (current === sequence) setLoading(false);
    }
  }
  createEffect(
    () => (options.when ? options.when() : true),
    (wanted) => {
      if (wanted !== null) void reload();
      // A load in flight for an earlier key must not land after this one.
      return () => {
        sequence++;
      };
    },
  );

  return {
    data,
    error,
    loading,
    reload,
    // Replaces the data in place, after a write whose answer holds the new
    // value.
    set: (next: T) => setData(() => next),
  };
}
export type Loader<T> = ReturnType<typeof createLoader<T>>;
