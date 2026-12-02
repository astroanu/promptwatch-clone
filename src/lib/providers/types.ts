export type ProviderId = "anthropic" | "perplexity";

/** What every provider adapter returns, regardless of API shape. */
export interface ProviderAnswer {
  /** Model that actually served the answer (may differ from requested on fallback). */
  model: string;
  text: string;
  /** Unique URLs the answer cited. Empty when the API returned none. */
  citations: string[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number | null;
}

export interface Provider {
  id: ProviderId;
  /** Model requested; shown before a run finishes. */
  model: string;
  /** Max requests in flight to this provider. Keeps us under its rate limit. */
  concurrency: number;
  ask(prompt: string): Promise<ProviderAnswer>;
}
