import "server-only";
import { asc, count, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { pages, projects, prompts, runBatches, runs, sentences, type Run } from "@/db/schema";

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

/** Pages of a project with sentence counts. Brand pages first, then by citations. */
export function listPages(projectId: number) {
  return getDb()
    .select({
      id: pages.id,
      url: pages.url,
      finalUrl: pages.finalUrl,
      kind: pages.kind,
      source: pages.source,
      citedBy: pages.citedBy,
      status: pages.status,
      httpStatus: pages.httpStatus,
      title: pages.title,
      error: pages.error,
      fetchedAt: pages.fetchedAt,
      sentenceCount: count(sentences.id),
    })
    .from(pages)
    .leftJoin(sentences, eq(sentences.pageId, pages.id))
    .where(eq(pages.projectId, projectId))
    .groupBy(pages.id)
    .orderBy(asc(pages.kind), desc(pages.citedBy), asc(pages.id))
    .all();
}

export function getPageWithSentences(pageId: number) {
  const db = getDb();
  const page = db.select().from(pages).where(eq(pages.id, pageId)).get();
  if (!page) return undefined;
  const rows = db.select().from(sentences).where(eq(sentences.pageId, pageId)).orderBy(asc(sentences.idx)).all();
  return { ...page, sentences: rows };
}
