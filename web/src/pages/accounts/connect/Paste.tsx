import { createSignal } from "solid-js";
import { errorMessage } from "../../../lib/api";
import { providerLabel } from "../../../lib/providers";
import type { Connection } from "../../../lib/types";
import { Button } from "../../../ui/Button";
import { TextField } from "../../../ui/Field";

// The field for what the provider gave back: a code to paste, or the
// address a loopback sign-in ended on when it cannot reach vrouter itself.
export function Paste(props: {
  session: Connection;
  submitted: boolean;
  submit: (value: string) => Promise<void>;
}) {
  const [value, setValue] = createSignal("");
  const [error, setError] = createSignal<string | undefined>();
  const [busy, setBusy] = createSignal(false);
  const code = () => props.session.flow === "code";

  async function send() {
    const pasted = value().trim();
    if (!pasted || busy() || props.submitted) return;
    setBusy(true);
    setError(undefined);
    try {
      await props.submit(pasted);
      setValue("");
    } catch (err) {
      setError(
        errorMessage(
          err,
          "Could not finish sign-in. Check what you pasted and try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      class="grid gap-2.5"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <TextField
        label={
          code()
            ? `Code from ${providerLabel(props.session.provider)}`
            : "Return URL"
        }
        description={
          code()
            ? "Include the # and the text after it."
            : "If sign-in doesn't finish here, paste the full address the sign-in tab ended on, even if that page didn't load."
        }
        placeholder={
          code()
            ? "code#state"
            : `${(props.session.redirectUri ?? "") || "http://localhost/…"}?code=…`
        }
        type={code() ? "text" : "url"}
        inputmode={code() ? "text" : "url"}
        mono
        required
        value={value()}
        onInput={(next) => {
          setValue(next);
          setError(undefined);
        }}
        error={error()}
        disabled={props.submitted}
      />
      <Button
        type="submit"
        class="justify-self-end max-sm:justify-self-stretch"
        loading={busy()}
        disabled={props.submitted || value().trim() === ""}
      >
        {props.submitted ? "Accepted" : "Finish sign-in"}
      </Button>
    </form>
  );
}
