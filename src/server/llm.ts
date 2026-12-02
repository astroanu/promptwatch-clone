import "server-only";
import { anthropic, type AnthropicLanguageModelOptions } from "@ai-sdk/anthropic";
import { generateText, Output } from "ai";
import { and, eq, gte, inArray, sum } from "drizzle-orm";
import type { z } from "zod";
import { getDb } from "@/db";
import { llmCalls } from "@/db/schema";
import { tokenCost } from "@/lib/pricing";

/** Model for claim extraction, grouping and judging. */
export const CHECK_MODEL = process.env.CHECK_MODEL || "claude-opus-5-5";

/**
 * One structured LLM call. The SDK validates the output against the Zod schema and
 * throws if it does not match. Tokens and cost are logged per project for cost reporting.
 */
export async function structuredCall<T>(opts: {
  projectId: number;
  purpose: string;
  groupId?: number;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  effort?: AnthropicLanguageModelOptions["effort"];
}): Promise<T> {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY is not set");

  const result = await generateText({
    model: anthropic(CHECK_MODEL),
    system: opts.system,
    prompt: opts.prompt,
    output: Output.object({ schema: opts.schema }),
    maxRetries: 4,
    providerOptions: {
      anthropic: { effort: opts.effort ?? "medium", fallbacks: "default" } satisfies AnthropicLanguageModelOptions,
    },
  });

  const model = result.response.modelId;
  const inputTokens = result.usage.inputTokens ?? 0;
  const outputTokens = result.usage.outputTokens ?? 0;
  getDb()
    .insert(llmCalls)
    .values({
      projectId: opts.projectId,
      purpose: opts.purpose,
      groupId: opts.groupId,
      model,
      inputTokens,
      outputTokens,
      costUsd: tokenCost(model, inputTokens, outputTokens),
    })
    .run();

  return result.output;
}

/** Total logged LLM cost for a project's calls with these purposes since a time. */
export function llmCostSince(projectId: number, purposes: string[], since: Date): number {
  // created_at has whole-second precision; round down so calls in the first second count.
  since = new Date(Math.floor(since.getTime() / 1000) * 1000);
  const row = getDb()
    .select({ total: sum(llmCalls.costUsd) })
    .from(llmCalls)
    .where(and(eq(llmCalls.projectId, projectId), inArray(llmCalls.purpose, purposes), gte(llmCalls.createdAt, since)))
    .get();
  return Number(row?.total ?? 0);
}
