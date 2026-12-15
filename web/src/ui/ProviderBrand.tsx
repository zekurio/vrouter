import { Show } from "solid-js";
import { brands, providerColor } from "../lib/providers";

// Brands with a mark in /brands. Gemini has none yet, so it shows no mark.
const marks = new Set(["openai", "claude", "xai"]);

// A provider's brand mark, masked from its SVG and tinted with the brand
// colour, so one file serves both themes. Decorative: the provider's name
// is always written beside it.
// <ProviderBrand provider="claude" small />
export function ProviderBrand(props: { provider: string; small?: boolean }) {
  const mark = () => {
    const brand = brands[props.provider];
    return brand !== undefined && marks.has(brand) ? brand : undefined;
  };
  return (
    <Show when={mark()}>
      {(brand) => (
        <span
          class={[
            "inline-block shrink-0 bg-(--brand) mask-contain mask-center mask-no-repeat",
            props.small === true ? "size-4.75" : "size-5.5",
          ]}
          style={{
            "--brand": providerColor(props.provider),
            "mask-image": `url(/brands/${brand()}.svg)`,
          }}
          aria-hidden="true"
        />
      )}
    </Show>
  );
}
