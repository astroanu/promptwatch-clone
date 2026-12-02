import { anthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { generateText } from "ai";
import { ANTHROPIC_WEB_SEARCH_USD, tokenCost } from "@/lib/pricing";
import { urlSources } from "./sources";
import type { Provider, ProviderAnswer } from "./types";

const MODEL = process.env.ANTHROPIC_ANSWER_MODEL || "claude-opus-5-5";

async function ask(prompt: string): Promise<ProviderAnswer> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");

  const result = await generateText({
    model: anthropic(MODEL),
    prompt,
    tools: { web_search: anthropic.tools.webSearch_20260209({ maxUses: 3 }) },
    providerOptions: {
      anthropic: {
        // Low effort keeps answers close to a quick chat reply and limits cost.
        effort: "low",
        // On a safety decline, the API re-runs the request on a fallback model.
        fallbacks: "default",
      } satisfies AnthropicLanguageModelOptions,
    },
  });

  if (result.finishReason === "content-filter") throw new Error("Model declined to answer");
  const text = result.text.trim();
  if (!text) throw new Error("Empty answer");

  // Raw Anthropic usage carries the number of web searches, billed separately.
  const raw = result.providerMetadata?.anthropic?.usage as
    | { server_tool_use?: { web_search_requests?: number } }
    | undefined;
  const searches = raw?.server_tool_use?.web_search_requests ?? 0;

  const model = result.response.modelId;
  const inputTokens = result.usage.inputTokens ?? 0;
  const outputTokens = result.usage.outputTokens ?? 0;
  const tokens = tokenCost(model, inputTokens, outputTokens);

  return {
    model,
    text,
    // Anthropic sources come from citations in the answer text, not every search result.
    citations: urlSources(result.sources),
    inputTokens,
    outputTokens,
    costUsd: tokens === null ? null : tokens + searches * ANTHROPIC_WEB_SEARCH_USD,
  };
}

export const anthropicProvider: Provider = {
  id: "anthropic",
  model: MODEL,
  concurrency: Number(process.env.ANTHROPIC_CONCURRENCY) || 4,
  ask,
};
