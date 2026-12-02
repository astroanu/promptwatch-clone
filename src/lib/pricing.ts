// USD list prices. Update when providers change pricing.
const PER_MILLION: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "perplexity/sonar": { input: 0.25, output: 2.5 },
};

/** Anthropic web search is billed per search on top of tokens. */
export const ANTHROPIC_WEB_SEARCH_USD = 10 / 1000;

/** Perplexity web_search tool, billed per invocation. */
export const PERPLEXITY_SEARCH_USD = 2.5 / 1000;

/** Token cost, or null when the model is not in the price table. */
export function tokenCost(model: string, inputTokens: number, outputTokens: number): number | null {
  const p = PER_MILLION[model];
  if (!p) return null;
  return (inputTokens * p.input + outputTokens * p.output) / 1_000_000;
}
