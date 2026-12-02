import { perplexity, type PerplexityLanguageModelOptions } from "@ai-sdk/perplexity";
import { generateText } from "ai";
import { PERPLEXITY_SEARCH_USD, tokenCost } from "@/lib/pricing";
import { urlSources } from "./sources";
import type { Provider, ProviderAnswer } from "./types";

// Perplexity's Agent API takes provider-prefixed ids; bare "sonar" is rejected.
const MODEL = process.env.PERPLEXITY_MODEL || "perplexity/sonar";

async function ask(prompt: string): Promise<ProviderAnswer> {
  if (!process.env.PERPLEXITY_API_KEY) throw new Error("PERPLEXITY_API_KEY is not set");

  const result = await generateText({
    model: perplexity(MODEL),
    prompt,
    // Perplexity rate limits are tight. Back off 2s, 4s, 8s, 16s, 32s (or as long
    // as its retry-after header says) before giving up.
    maxRetries: 5,
    providerOptions: {
      // Search is a tool on the Agent API; without it the model answers from memory.
      perplexity: { tools: [{ type: "web_search" }], max_tool_calls: 3 } satisfies PerplexityLanguageModelOptions,
    },
  });

  const text = result.text.trim();
  if (!text) throw new Error("Empty answer");

  const meta = result.providerMetadata?.perplexity as
    | { cost?: { totalCost?: number | null } | null; usage?: { numSearchQueries?: number | null } }
    | undefined;
  const inputTokens = result.usage.inputTokens ?? 0;
  const outputTokens = result.usage.outputTokens ?? 0;
  const tokens = tokenCost(MODEL, inputTokens, outputTokens);
  const estimate = tokens === null ? null : tokens + (meta?.usage?.numSearchQueries ?? 0) * PERPLEXITY_SEARCH_USD;

  return {
    model: result.response.modelId,
    text,
    // Perplexity returns the search results it used; the answer has no inline citation markers.
    citations: urlSources(result.sources),
    inputTokens,
    outputTokens,
    // Prefer the cost Perplexity reports; otherwise estimate from list prices.
    costUsd: meta?.cost?.totalCost ?? estimate,
  };
}

export const perplexityProvider: Provider = {
  id: "perplexity",
  model: MODEL,
  concurrency: Number(process.env.PERPLEXITY_CONCURRENCY) || 2,
  ask,
};
