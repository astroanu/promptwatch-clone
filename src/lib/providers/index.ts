import { anthropicProvider } from "./anthropic";
import { perplexityProvider } from "./perplexity";
import type { Provider, ProviderId } from "./types";

export const PROVIDERS: Provider[] = [anthropicProvider, perplexityProvider];

export function getProvider(id: string): Provider {
  const p = PROVIDERS.find((x) => x.id === (id as ProviderId));
  if (!p) throw new Error(`Unknown provider: ${id}`);
  return p;
}

export type { Provider, ProviderAnswer, ProviderId } from "./types";
