import { LoaderCircle } from "@lucide/solid";

// A turning circle, decorative: whatever shows it says what is loading, with
// aria-busy or a status role.
export function Spinner(props: { size?: number; class?: string }) {
  return (
    <LoaderCircle
      size={props.size ?? 15}
      class={`animate-spin ${props.class ?? ""}`}
      aria-hidden="true"
    />
  );
}
