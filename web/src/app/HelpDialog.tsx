import { createSignal, For } from "solid-js";
import {
  curlExample,
  protocolPath,
  protocols,
  type Protocol,
} from "../lib/protocols";
import { CodeBlock, endpointMethod } from "../ui/CodeBlock";
import { CopyField, CopyIcon, useCopied } from "../ui/CopyField";
import { IconButton } from "../ui/Button";
import { Dialog } from "../ui/Dialog";
import { Select } from "../ui/Select";

const endpoints = [
  { method: "GET", path: "/models", note: "List the models a key can use" },
  { method: "POST", path: "/responses", note: "OpenAI Responses API" },
  {
    method: "POST",
    path: "/chat/completions",
    note: "OpenAI Chat Completions API",
  },
  { method: "POST", path: "/messages", note: "Anthropic Messages API" },
  {
    method: "POST",
    path: "/images/generations",
    note: "OpenAI Images API",
  },
  { method: "POST", path: "/images/edits", note: "OpenAI image edits" },
];

// Where clients send their requests: the two base addresses, each endpoint,
// and a request to copy.
export function HelpDialog(props: {
  open: boolean;
  publicUrl: string;
  onClose: () => void;
}) {
  const [protocol, setProtocol] = createSignal<Protocol>("responses");
  const origin = () => props.publicUrl || location.origin;
  const base = () => `${origin()}/v1`;
  return (
    <Dialog open={props.open} onClose={props.onClose} title="API endpoints">
      <div class="mt-5 grid gap-2.5">
        <BaseAddress label="OpenAI-compatible clients" value={base()} />
        <BaseAddress label="Anthropic clients" value={origin()} />
      </div>
      <ul class="my-4">
        <For each={endpoints}>
          {(endpoint) => (
            <Endpoint endpoint={endpoint} address={base() + endpoint.path} />
          )}
        </For>
      </ul>
      <div class="mb-2 flex items-center justify-between gap-3 text-[13px] text-subtle">
        <span>Example request</span>
        <Select
          label="Client protocol"
          size="sm"
          value={protocol()}
          options={protocols}
          onChange={(next) => {
            setProtocol(next);
          }}
        />
      </div>
      <CodeBlock
        code={curlExample(base(), protocol(), "MODEL_ID")}
        method="POST"
        path={`/v1${protocolPath(protocol())}`}
      />
    </Dialog>
  );
}

function BaseAddress(props: { label: string; value: string }) {
  return (
    <div>
      <span class="mb-1.5 block text-[12px] text-muted">{props.label}</span>
      <CopyField
        value={props.value}
        label={`Copy base URL for ${props.label}`}
      />
    </div>
  );
}

// On a phone the path and its copy button share the line, and the note goes
// under them.
function Endpoint(props: {
  endpoint: (typeof endpoints)[number];
  address: string;
}) {
  const [copied, copy] = useCopied();
  return (
    <li class="grid grid-cols-[34px_auto_minmax(0,1fr)_auto] items-center gap-x-2.5 text-[12px] max-sm:grid-cols-[34px_minmax(0,1fr)_auto]">
      <span class={endpointMethod}>{props.endpoint.method}</span>
      <code class="min-w-0 wrap-anywhere">/v1{props.endpoint.path}</code>
      <span class="min-w-0 text-right text-muted max-sm:order-last max-sm:col-start-2 max-sm:-mt-2 max-sm:mb-1.5 max-sm:text-left">
        {props.endpoint.note}
      </span>
      <IconButton
        label={`Copy ${props.endpoint.path.slice(1)} URL`}
        onClick={() => void copy(props.address)}
      >
        <CopyIcon copied={copied()} />
      </IconButton>
    </li>
  );
}
