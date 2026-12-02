import "server-only";
import { asc, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { projects, prompts, runBatches, runs, type Run } from "@/db/schema";

export function listProjects() {
  return getDb().select().from(projects).orderBy(desc(projects.createdAt)).all();
}

export function getProject(id: number) {
  return getDb().select().from(projects).where(eq(projects.id, id)).get();
}

export function listPrompts(projectId: number) {
  return getDb().select().from(prompts).where(eq(prompts.projectId, projectId)).orderBy(asc(prompts.id)).all();
}

/** Batches newest first, each with its runs. Fine at demo scale (tens of batches). */
export function listBatchesWithRuns(projectId: number) {
  const db = getDb();
  const batches = db
    .select()
    .from(runBatches)
    .where(eq(runBatches.projectId, projectId))
    .orderBy(desc(runBatches.id))
    .all();
  const allRuns = db.select().from(runs).where(eq(runs.projectId, projectId)).all();
  const byBatch = Map.groupBy(allRuns, (r) => r.batchId);
  return batches.map((b) => ({ ...b, runs: byBatch.get(b.id) ?? ([] as Run[]) }));
}

export function getBatch(batchId: number) {
  const db = getDb();
  const batch = db.select().from(runBatches).where(eq(runBatches.id, batchId)).get();
  if (!batch) return undefined;
  const batchRuns = db
    .select()
    .from(runs)
    .where(eq(runs.batchId, batchId))
    .orderBy(asc(runs.promptId), asc(runs.provider))
    .all();
  return { ...batch, runs: batchRuns };
}
