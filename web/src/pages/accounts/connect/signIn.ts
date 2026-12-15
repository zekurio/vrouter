import { createSignal, onSettled } from "solid-js";
import {
  errorMessage,
  isStale,
  statusOf,
  type APIRequest,
} from "../../../lib/api";
import type { Connection } from "../../../lib/types";

export type Phase = "starting" | "pending" | "connected" | "error";

// One attempt at signing in. Its session is the one the server still holds
// and that leaving would have to release; null once it finished or expired.
type Run = {
  // Left: closed, started over or unmounted.
  stopped: boolean;
  // Connected or failed. A failed session may still need releasing.
  ended: boolean;
  session: Connection | null;
  // A status check is on its way.
  polling: boolean;
  // Asked for a check while one was on its way: the next one goes at once.
  recheck: boolean;
  timer: ReturnType<typeof setTimeout> | undefined;
  clock: ReturnType<typeof setInterval> | undefined;
};

const expired = (session: Connection, now = Date.now()) =>
  new Date(session.expiresAt).getTime() <= now;

// Frees a sign-in the server still holds. The client sends DELETE even
// after it has closed, as on sign-out.
const release = (request: APIRequest, id: string) =>
  void request(`/api/oauth/sessions/${id}`, "DELETE").catch(() => {});

const newRun = (): Run => ({
  stopped: false,
  ended: false,
  session: null,
  polling: false,
  recheck: false,
  timer: undefined,
  clock: undefined,
});

// Starts a sign-in on the server and polls it until it finishes. Stopping,
// starting over and unmounting release the session the server holds.
export function createSignIn(request: APIRequest, onConnected: () => void) {
  const [session, setSession] = createSignal<Connection | null>(null);
  const [phase, setPhase] = createSignal<Phase>("starting");
  const [error, setError] = createSignal("");
  // A status check failed. The next one may work, so the sign-in goes on.
  const [lost, setLost] = createSignal(false);
  const [now, setNow] = createSignal(Date.now());
  let current: Run | null = null;

  const halt = (run: Run) => {
    run.ended = true;
    clearTimeout(run.timer);
    clearInterval(run.clock);
  };

  // Ends the attempt with a message. gone: the server no longer holds the
  // session, so there is nothing to release.
  const fail = (run: Run, message: string, gone: boolean) => {
    halt(run);
    if (gone) run.session = null;
    setLost(false);
    setError(message);
    setPhase("error");
  };

  const schedule = (run: Run, delay: number) => {
    clearTimeout(run.timer);
    const wait = run.recheck ? 0 : delay;
    run.recheck = false;
    run.timer = setTimeout(() => void poll(run), wait);
  };

  async function poll(run: Run) {
    const live = run.session;
    if (run.stopped || run.ended || run.polling || !live) return;
    if (expired(live)) {
      fail(
        run,
        "The sign-in link expired before the account was connected.",
        true,
      );
      return;
    }
    run.polling = true;
    try {
      const result = await request<{ status: string; error?: string }>(
        `/api/oauth/sessions/${live.id}`,
      );
      if (run.stopped) return;
      setLost(false);
      if (result.status === "connected") {
        halt(run);
        run.session = null;
        setPhase("connected");
        onConnected();
      } else if (result.status === "error")
        fail(run, (result.error ?? "") || "Provider sign-in failed.", false);
      else schedule(run, 2500);
    } catch (err) {
      if (run.stopped || isStale(err)) return;
      // The server dropped the session, so waiting longer cannot help.
      if (statusOf(err) === 410) {
        fail(run, errorMessage(err, "Sign-in expired."), true);
        return;
      }
      setLost(true);
      schedule(run, 5000);
    } finally {
      run.polling = false;
    }
  }

  async function begin(run: Run, provider: string, accountId: string) {
    try {
      const next = await request<Connection>(
        `/api/oauth/${provider}`,
        "POST",
        accountId ? { accountId } : {},
      );
      if (run.stopped) {
        release(request, next.id);
        return;
      }
      run.session = next;
      setNow(Date.now());
      setSession(next);
      setPhase("pending");
      schedule(run, 1500);
      run.clock = setInterval(() => {
        setNow(Date.now());
        // Ends the wait as the countdown reaches zero.
        if (run.session && expired(run.session)) void poll(run);
      }, 1000);
    } catch (err) {
      if (run.stopped || isStale(err)) return;
      fail(run, errorMessage(err, "Could not start sign-in."), true);
    }
  }

  // Leaves the current attempt and releases its session.
  function stop() {
    const run = current;
    current = null;
    if (!run) return;
    run.stopped = true;
    halt(run);
    if (run.session && !expired(run.session)) release(request, run.session.id);
    run.session = null;
  }

  // accountId renews that saved account instead of adding one.
  function start(provider: string, accountId: string) {
    stop();
    const run = newRun();
    current = run;
    setSession(null);
    setPhase("starting");
    setError("");
    setLost(false);
    void begin(run, provider, accountId);
  }

  // Checks now rather than at the next tick, as when the user comes back
  // from the provider's tab or has just pasted the callback.
  function check() {
    const run = current;
    if (!run?.session || run.ended) return;
    if (run.polling) {
      run.recheck = true;
      return;
    }
    clearTimeout(run.timer);
    void poll(run);
  }

  // Hands the provider's answer to the server: the address the sign-in tab
  // ended on, or the code the provider showed. Throws what the server said.
  async function submit(pasted: string) {
    const run = current;
    const live = run?.session;
    if (!run || !live) return;
    try {
      await request(
        `/api/oauth/sessions/${live.id}/callback`,
        "POST",
        live.flow === "code" ? { code: pasted } : { redirectUrl: pasted },
      );
    } finally {
      // A refused approval ends the sign-in on the server; the check shows it.
      if (!run.stopped) check();
    }
  }

  // Coming back from the provider's tab shows where the sign-in stands.
  const visible = () => {
    if (document.visibilityState === "visible") check();
  };
  onSettled(() => {
    document.addEventListener("visibilitychange", visible);
    return () => {
      document.removeEventListener("visibilitychange", visible);
      stop();
    };
  });

  return { session, phase, error, lost, now, start, stop, submit };
}
