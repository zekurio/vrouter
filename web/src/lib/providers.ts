// Provider names and brand colours. Providers are identified by the
// lower-case ids vrouter stores.

const labels: Record<string, string> = {
  codex: "Codex",
  claude: "Claude",
  grok: "Grok",
  gemini: "Gemini",
  other: "Other",
};
export const providerLabel = (provider: string) => labels[provider] ?? provider;
export const providerName = (provider: string) =>
  provider === "codex" ? "OpenAI" : providerLabel(provider);

// The brand whose colour and mark a provider takes.
export const brands: Record<string, string> = {
  codex: "openai",
  claude: "claude",
  grok: "xai",
  gemini: "gemini",
};
export const providerColor = (provider: string) =>
  `var(--color-brand-${brands[provider] ?? "other"})`;
// Sets the colour behind the provider utilities, such as bg-provider.
export const providerStyle = (provider: string) => ({
  "--color-provider": providerColor(provider),
});

// Providers vrouter can sign in to. Codex is the pool for OpenAI sign-in.
export const connectable = ["codex", "claude"];
