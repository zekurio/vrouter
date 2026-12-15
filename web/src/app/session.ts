import { createSignal, onSettled } from "solid-js";
import { createClient, errorMessage, type AuthInfo } from "../lib/api";
import { confirm } from "../ui/Confirm";

type Phase = "loading" | "login" | "ready" | "error";

// Management sign-in. "login" covers every signed-out state, "ready" every
// signed-in one. unsaved says whether a page holds work that signing out
// would drop.
export function createSession(unsaved: () => boolean) {
  // Sign-in only. The workspace has its own client, which closes on sign-out.
  const client = createClient({});
  const [phase, setPhase] = createSignal<Phase>("loading");
  const [auth, setAuth] = createSignal<AuthInfo | null>(null);
  const [error, setError] = createSignal("");
  const [loginError, setLoginError] = createSignal("");
  let sequence = 0;
  // Several requests can report the same expired session.
  let ending = false;

  // The session lives in a cookie this page cannot read, so a reload stays
  // signed in.
  async function load() {
    const current = ++sequence;
    setPhase("loading");
    setError("");
    try {
      const info = await client.request<AuthInfo>("/api/auth");
      if (current !== sequence) return;
      setAuth(info);
      if (info.signedIn) {
        setLoginError("");
        ending = false;
      }
      setPhase(info.signedIn ? "ready" : "login");
    } catch (err) {
      if (current !== sequence) return;
      setError(errorMessage(err, "Could not load vrouter."));
      setPhase("error");
    }
  }
  onSettled(() => void load());

  // The key is sent once and never kept: the server answers with the cookie.
  async function signIn(key: string) {
    const current = ++sequence;
    setLoginError("");
    setPhase("loading");
    try {
      await client.request("/api/auth/session", "POST", { key });
    } catch (err) {
      if (current !== sequence) return;
      setLoginError(errorMessage(err, "Could not sign in."));
      setPhase("login");
      return;
    }
    if (current === sequence) void load();
  }
  async function signOut() {
    if (
      unsaved() &&
      !(await confirm({
        title: "Discard unsaved changes?",
        body: "Signing out drops the model changes you have not saved.",
        confirmLabel: "Discard and sign out",
        danger: true,
      }))
    )
      return;
    setLoginError("");
    try {
      await client.request("/api/auth/session", "DELETE");
    } catch {
      // The reload below shows whether the session is still open.
    }
    void load();
  }
  const sessionEnded = () => {
    if (ending) return;
    ending = true;
    setLoginError("Your session ended. Sign in again.");
    void load();
  };

  return {
    phase,
    auth,
    error,
    loginError,
    load,
    signIn,
    signOut,
    sessionEnded,
  };
}
export type Session = ReturnType<typeof createSession>;
