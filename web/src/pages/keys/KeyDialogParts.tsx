import type { APIKey } from "../../lib/keys";
import { Button } from "../../ui/Button";
import { CopyField } from "../../ui/CopyField";
import { DialogActions, DialogLead } from "../../ui/Dialog";
import { day, number } from "./format";

// When an edited key was made and how much it has carried, which the row
// leaves out on a phone.
export function KeySummary(props: { apiKey: APIKey }) {
  return (
    <DialogLead>
      Created {day(props.apiKey.createdAt)}.{" "}
      {props.apiKey.usedRequests > 0
        ? `${number(props.apiKey.usedRequests)} requests and ${number(props.apiKey.usedTokens)} tokens since then.`
        : "Not used yet."}
    </DialogLead>
  );
}

export function NewKeySecret(props: { secret: string; onDone: () => void }) {
  return (
    <>
      <DialogLead>
        vrouter shows this key once and cannot show it again. Copy it now. If
        you lose it, revoke it and create another.
      </DialogLead>
      <CopyField class="mt-4.5" label="Copy key" value={props.secret} />
      <DialogActions>
        <Button variant="primary" onClick={props.onDone}>
          Done
        </Button>
      </DialogActions>
    </>
  );
}
