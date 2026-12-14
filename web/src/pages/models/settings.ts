import { createEffect, createMemo, createSignal, onSettled } from "solid-js";
import { useWorkspace } from "../../app/workspace";
import { errorMessage, isStale, statusOf } from "../../lib/api";
import {
  draftView,
  keyOf,
  type Draft,
  type ManagedModel,
  type Model,
  type ModelSettings,
} from "../../lib/models";
import { providerName } from "../../lib/providers";
import { toast } from "../../ui/Toast";

const unreadable = "The server returned unreadable model settings.";

// Until the settings load, the catalog stands in, read-only.
const fromCatalog = (m: Model): ManagedModel => ({
  ...m,
  enabled: true,
  alias: "",
});

const warnOnUnload = (e: BeforeUnloadEvent) => {
  e.preventDefault();
};

// The saved model settings and the drafts made on top of them. Drafts live
// as long as the page, which the shell keeps mounted, so they survive the
// state's reloads and a look at another page.
//
// The page loads the settings itself rather than through createLoader: a save
// answers with the new settings, and a reload that started before it must
// not land afterwards and put the old ones back.
export function createModelSettings() {
  const workspace = useWorkspace();
  const [settings, setSettings] = createSignal<ModelSettings | null>(null);
  const [loading, setLoading] = createSignal(false);
  const [loadError, setLoadError] = createSignal("");
  const [drafts, setDrafts] = createSignal<Record<string, Draft>>({});
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal("");
  const [conflict, setConflict] = createSignal(false);
  let sequence = 0;

  async function load() {
    const current = ++sequence;
    setLoading(true);
    try {
      const next = await workspace.request<ModelSettings | null>(
        "/api/model-settings",
      );
      if (current !== sequence) return;
      if (next === null || !Array.isArray(next.models))
        throw new Error(unreadable);
      setSettings(next);
      setLoadError("");
      setConflict(false);
      setSaveError("");
    } catch (err) {
      if (current !== sequence || isStale(err)) return;
      setLoadError(errorMessage(err, "Could not load model settings."));
    } finally {
      if (current === sequence) setLoading(false);
    }
  }
  createEffect(
    () => workspace.reloadKey(),
    () => {
      void load();
    },
  );

  const rows = createMemo<ManagedModel[]>(
    () =>
      settings()?.models ??
      (workspace.state()?.models ?? []).map((m) => fromCatalog(m)),
  );
  const view = createMemo(() => draftView(rows(), drafts()));
  // The providers with models, by name.
  const providers = createMemo(() =>
    [...new Set(rows().map((m) => m.provider))].toSorted((a, b) =>
      providerName(a).localeCompare(providerName(b)),
    ),
  );

  function edit(m: ManagedModel, patch: Partial<Draft>) {
    setSaveError("");
    const base = view().value(m);
    setDrafts((all) => ({ ...all, [keyOf(m)]: { ...base, ...patch } }));
  }
  function setEnabled(list: ManagedModel[], enabled: boolean) {
    setSaveError("");
    const { value } = view();
    setDrafts((all) => {
      const next = { ...all };
      for (const m of list) next[keyOf(m)] = { ...value(m), enabled };
      return next;
    });
  }
  function revert(m?: ManagedModel) {
    setSaveError("");
    setConflict(false);
    if (!m) {
      setDrafts({});
      return;
    }
    const key = keyOf(m);
    setDrafts((all) => {
      const next = { ...all };
      delete next[key];
      return next;
    });
  }

  async function save() {
    const saved = settings();
    const { changed, blocked, value } = view();
    if (!saved || changed.length === 0 || blocked || saving()) return;
    setSaving(true);
    setSaveError("");
    setConflict(false);
    try {
      const next = await workspace.request<ModelSettings | null>(
        "/api/model-settings",
        "PUT",
        {
          revision: saved.revision,
          models: changed.map((m) => ({
            id: m.id,
            provider: m.provider,
            enabled: value(m).enabled,
            alias: value(m).alias.trim(),
          })),
        },
      );
      if (next === null || !Array.isArray(next.models))
        throw new Error(unreadable);
      // A reload that started before the save holds the old settings.
      sequence++;
      setLoading(false);
      setSettings(next);
      setDrafts({});
      toast(changed.length === 1 ? "Change saved" : "Changes saved");
      workspace.refresh();
    } catch (err) {
      setConflict(statusOf(err) === 409);
      setSaveError(errorMessage(err, "Could not save changes."));
    } finally {
      setSaving(false);
    }
  }

  // Tells the shell about unsaved drafts, which signing out would drop, and
  // has the browser ask before the tab closes or reloads.
  const dirty = createMemo(() => view().changed.length > 0);
  createEffect(
    () => dirty(),
    (unsaved) => {
      workspace.setUnsaved(unsaved);
      if (!unsaved) return undefined;
      window.addEventListener("beforeunload", warnOnUnload);
      return () => {
        window.removeEventListener("beforeunload", warnOnUnload);
      };
    },
  );
  onSettled(() => () => {
    sequence++;
    workspace.setUnsaved(false);
  });

  return {
    rows,
    view,
    providers,
    // False until the saved settings have loaded.
    editable: () => settings() !== null,
    loading,
    loadError,
    saving,
    saveError,
    conflict,
    load,
    edit,
    setEnabled,
    revert,
    save,
  };
}
export type ModelSettingsState = ReturnType<typeof createModelSettings>;
