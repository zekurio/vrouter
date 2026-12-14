import type { JSX } from "@solidjs/web";
import { Show } from "solid-js";
import { IconButton } from "./Button";
import { CopyIcon, useCopied } from "./CopyField";

// The HTTP method beside a path.
export const endpointMethod =
  "text-[10px] font-semibold tracking-[0.4px] text-muted";

const tokenColors: Record<string, string> = {
  command: "font-semibold text-text",
  url: "text-text",
  key: "text-text",
  flag: "text-accent",
  string: "text-green",
  var: "text-amber",
  literal: "text-amber",
  escape: "text-muted",
};

// Enough of shell and JSON to colour the curl examples; anything else stays plain.
const token =
  /(https?:\/\/[^\s'"]+)|("(?:[^"\\\n]|\\.)*")(\s*:)?|(\$[A-Za-z_]\w*)|((?<=\s)--?[A-Za-z][\w-]*)|(\b(?:true|false|null)\b|(?<![\w.-])-?\d+(?:\.\d+)?(?![\w.-]))|(\\$)|(^curl\b)/gmu;
const variable = /\$[A-Za-z_]\w*/gu;

const span = (kind: string, text: JSX.Element) => (
  <span class={tokenColors[kind]}>{text}</span>
);

// A string with each $VARIABLE in it marked.
function withVariables(text: string) {
  const out: JSX.Element[] = [];
  let last = 0;
  for (const m of text.matchAll(variable)) {
    out.push(text.slice(last, m.index), span("var", m[0]));
    last = m.index + m[0].length;
  }
  out.push(text.slice(last));
  return out;
}

// The span for one match. Every group that took part in it is non-empty.
function tokenSpan(m: RegExpExecArray): JSX.Element {
  if (m[1] !== undefined) return span("url", m[1]);
  if (m[2] !== undefined && m[3] !== undefined)
    return [span("key", m[2]), m[3]];
  if (m[2] !== undefined) return span("string", withVariables(m[2]));
  if (m[4] !== undefined) return span("var", m[4]);
  if (m[5] !== undefined) return span("flag", m[5]);
  if (m[6] !== undefined) return span("literal", m[6]);
  if (m[7] !== undefined) return span("escape", m[7]);
  return span("command", m[0]);
}

function highlight(code: string) {
  const out: JSX.Element[] = [];
  let last = 0;
  for (const m of code.matchAll(token)) {
    if (m.index > last) out.push(code.slice(last, m.index));
    last = m.index + m[0].length;
    out.push(tokenSpan(m));
  }
  out.push(code.slice(last));
  return out;
}

export type CodeBlockProps = {
  code: string;
  // The request it shows, in the header: POST and /v1/messages.
  method?: string;
  path?: string;
  // Names the copy button.
  copyLabel?: string;
};

// A code sample that scrolls sideways inside itself, with a copy button. It
// takes focus, so the keyboard can scroll it too.
// <CodeBlock method="POST" path="/v1/messages" code={curl} />
export function CodeBlock(props: CodeBlockProps) {
  const [copied, copy] = useCopied();
  return (
    <div class="min-w-0 overflow-hidden rounded-lg border border-line bg-well">
      <div class="flex items-center gap-2.5 border-b border-border py-0.75 pr-0.75 pl-3.5">
        <Show when={props.method}>
          <span class={endpointMethod}>{props.method}</span>
        </Show>
        <code class="min-w-0 flex-1 truncate text-subtle">{props.path}</code>
        <IconButton
          label={props.copyLabel ?? "Copy request"}
          onClick={() => void copy(props.code)}
        >
          <CopyIcon copied={copied()} />
        </IconButton>
      </div>
      <pre
        class="overflow-x-auto px-4 pt-3.5 pb-4 text-[12px] leading-[1.7] text-subtle [scrollbar-color:var(--color-border)_transparent] [scrollbar-width:thin] [tab-size:2] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
        tabindex="0"
      >
        {highlight(props.code)}
      </pre>
    </div>
  );
}
