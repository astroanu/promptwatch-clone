import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects, prompts, runBatches, runs } from "@/db/schema";
import { forEachLimited } from "@/lib/concurrency";
import { brandNames, competitorsMentioned, mentionsAny } from "@/lib/mentions";
import { getProvider, PROVIDERS } from "@/lib/providers";

/**
 * Creates a batch with one pending run per prompt x provider and starts
 * executing it in the background. Returns the batch id immediately.
 */
export function startBatch(projectId: number): number {
  const db = getDb();
  const projectPrompts = db.select().from(prompts).where(eq(prompts.projectId, projectId)).all();
  if (projectPrompts.length === 0) throw new Error("Add at least one prompt first");

  const { batchId, queued } = db.transaction((tx) => {
    const batch = tx.insert(runBatches).values({ projectId }).returning().get();
    const inserted = tx
      .insert(runs)
      .values(
        projectPrompts.flatMap((p) =>
          PROVIDERS.map((provider) => ({
            batchId: batch.id,
            projectId,
            promptId: p.id,
            promptText: p.text,
            provider: provider.id,
            model: provider.model,
          })),
        ),
      )
      .returning({ id: runs.id, provider: runs.provider })
      .all();
    return { batchId: batch.id, queued: inserted };
  });

  void executeByProvider(queued);
  return batchId;
}

/** Re-executes the failed runs of a batch. Successful runs are left alone. */
export function retryFailed(batchId: number): void {
  const db = getDb();
  const failed = db
    .update(runs)
    .set({ status: "pending", error: null })
    .where(and(eq(runs.batchId, batchId), eq(runs.status, "error")))
    .returning({ id: runs.id, provider: runs.provider })
    .all();
  void executeByProvider(failed);
}

/**
 * One queue per provider, each with that provider's concurrency limit.
 * Queues run side by side, so a slow or rate-limited provider doesn't hold up the others.
 */
async function executeByProvider(queued: { id: number; provider: string }[]): Promise<void> {
  const byProvider = Map.groupBy(queued, (r) => r.provider);
  await Promise.all(
    [...byProvider].map(([provider, items]) =>
      forEachLimited(
        items.map((r) => r.id),
        getProvider(provider).concurrency,
        executeRun,
      ),
    ),
  );
}

/** Runs one prompt against one provider. Any failure is stored on this run only. */
async function executeRun(runId: number): Promise<void> {
  const db = getDb();
  const run = db.select().from(runs).where(eq(runs.id, runId)).get();
  if (!run) return;
  const project = db.select().from(projects).where(eq(projects.id, run.projectId)).get();
  if (!project) return;

  db.update(runs).set({ status: "running" }).where(eq(runs.id, runId)).run();
  const started = Date.now();

  try {
    const answer = await getProvider(run.provider).ask(run.promptText);
    db.update(runs)
      .set({
        status: "success",
        model: answer.model,
        answer: answer.text,
        citations: answer.citations,
        brandMentioned: mentionsAny(answer.text, brandNames(project)),
        competitorsMentioned: competitorsMentioned(answer.text, project.competitors),
        inputTokens: answer.inputTokens,
        outputTokens: answer.outputTokens,
        costUsd: answer.costUsd,
        latencyMs: Date.now() - started,
        finishedAt: new Date(),
      })
      .where(eq(runs.id, runId))
      .run();
  } catch (err) {
    db.update(runs)
      .set({
        status: "error",
        error: err instanceof Error ? err.message : String(err),
        latencyMs: Date.now() - started,
        finishedAt: new Date(),
      })
      .where(eq(runs.id, runId))
      .run();
  }
}

