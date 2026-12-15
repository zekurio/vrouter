import type { APIKey } from "../../lib/keys";
import { createLoader } from "../../app/loader";
import { useWorkspace } from "../../app/workspace";

// The key list, loaded again with the workspace. put and remove show a
// change at once, before the reload that follows it lands.
export function createKeys() {
  const workspace = useWorkspace();
  const list = createLoader(
    async () =>
      (await workspace.request<{ keys: APIKey[] | null }>("/api/keys")).keys ??
      [],
    { when: workspace.reloadKey, fallback: "Could not load API keys." },
  );
  return {
    list,
    put: (key: APIKey) => {
      const keys = list.data() ?? [];
      list.set(
        keys.some((k) => k.id === key.id)
          ? keys.map((k) => (k.id === key.id ? key : k))
          : [...keys, key],
      );
    },
    remove: (id: string) => {
      list.set((list.data() ?? []).filter((k) => k.id !== id));
    },
  };
}
