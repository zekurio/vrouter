import { useWorkspace } from "../../app/workspace";
import type { ManagedModel } from "../../lib/models";
import {
  curlExample,
  protocolPath,
  protocols,
  type Protocol,
} from "../../lib/protocols";
import { CodeBlock } from "../../ui/CodeBlock";
import { Select } from "../../ui/Select";
import { ConnectionTest } from "./ConnectionTest";
import { sectionTitle } from "./ModelDetails";

// A curl request for the model in the chosen protocol, and a test that sends
// one for real.
export function ModelRequest(props: {
  model: ManagedModel;
  exposed: string;
  // The model has unsaved drafts.
  changed: boolean;
  protocol: Protocol;
  onProtocol: (protocol: Protocol) => void;
}) {
  const workspace = useWorkspace();
  // The test runs in the browser, which can only call its own origin. When the
  // public address is another origin, the same server answers on this one.
  const testBase = () => {
    const endpoint = workspace.endpoint();
    return endpoint.startsWith(`${location.origin}/`)
      ? endpoint
      : `${location.origin}/v1`;
  };
  // Drafts are not live until saved, so a test can only use the saved state.
  const blocked = () => {
    if (props.changed) return "Save your changes to this model first.";
    return props.model.enabled ? "" : "Enable this model and save to test it.";
  };
  return (
    <>
      <section class="mt-7" aria-labelledby="model-request">
        <div class="mb-3 flex items-center justify-between gap-3">
          <h3 id="model-request" class={sectionTitle}>
            Example request
          </h3>
          <Select
            label="Client protocol"
            size="sm"
            value={props.protocol}
            options={protocols}
            onChange={(next) => {
              props.onProtocol(next);
            }}
          />
        </div>
        <CodeBlock
          code={curlExample(
            workspace.endpoint(),
            props.protocol,
            props.exposed,
          )}
          method="POST"
          path={`/v1${protocolPath(props.protocol)}`}
        />
      </section>
      <ConnectionTest
        base={testBase()}
        protocol={props.protocol}
        model={props.exposed}
        provider={props.model.provider}
        blocked={blocked()}
      />
    </>
  );
}
