import "server-only";
import { and, asc, count, desc, eq, max, sum } from "drizzle-orm";
import { getDb } from "@/db";
import {
  claimGroups,
  claims,
  evidence,
  llmCalls,
  pages,
  projects,
  prompts,
  runBatches,
  runs,
  sentences,
  sourceVerdicts,
  type Run,
} from "@/db/schema";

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

/** Brand pages flagged "Needs update", with the claims they contradict. */
export function pagesNeedingUpdate(projectId: number) {
  const rows = getDb()
    .select({ pageId: sourceVerdicts.pageId, groupId: claimGroups.id, canonical: claimGroups.canonical })
    .from(sourceVerdicts)
    .innerJoin(claimGroups, eq(claimGroups.id, sourceVerdicts.groupId))
    .where(and(eq(claimGroups.projectId, projectId), eq(sourceVerdicts.needsUpdate, true)))
    .all();
  return Map.groupBy(rows, (r) => r.pageId);
}

/** One claim group with its member claims, per-source verdicts and verified quotes. */
export function getClaimGroupDetail(groupId: number) {
  const db = getDb();
  const group = db.select().from(claimGroups).where(eq(claimGroups.id, groupId)).get();
  if (!group) return undefined;
  const members = db
    .select({ claim: claims, run: { id: runs.id, batchId: runs.batchId, provider: runs.provider, promptText: runs.promptText } })
    .from(claims)
    .innerJoin(runs, eq(runs.id, claims.runId))
    .where(eq(claims.groupId, groupId))
    .all();
  const verdicts = db
    .select({ verdict: sourceVerdicts, page: { id: pages.id, url: pages.url, title: pages.title, kind: pages.kind } })
    .from(sourceVerdicts)
    .innerJoin(pages, eq(pages.id, sourceVerdicts.pageId))
    .where(eq(sourceVerdicts.groupId, groupId))
    .all();
  const quotes = db
    .select({ evidence, idx: sentences.idx })
    .from(evidence)
    .innerJoin(sentences, eq(sentences.id, evidence.sentenceId))
    .where(eq(evidence.groupId, groupId))
    .all();
  const quotesByPage = Map.groupBy(quotes, (q) => q.evidence.pageId);
  const order = { supports: 0, contradicts: 1, mixed: 2, nothing_relevant: 3 } as const;
  const sources = verdicts
    .map((v) => ({ ...v, quotes: (quotesByPage.get(v.page.id) ?? []).sort((a, b) => a.idx - b.idx) }))
    .sort((a, b) =>
      a.page.kind !== b.page.kind ? (a.page.kind === "brand" ? -1 : 1) : order[a.verdict.verdict] - order[b.verdict.verdict],
    );
  return { group, members, sources };
}

/** All-time spend for a project: answer runs plus every logged LLM call, by step. */
export function costSummary(projectId: number) {
  const db = getDb();
  const answers = Number(
    db.select({ total: sum(runs.costUsd) }).from(runs).where(eq(runs.projectId, projectId)).get()?.total ?? 0,
  );
  const byPurpose = new Map(
    db
      .select({ purpose: llmCalls.purpose, total: sum(llmCalls.costUsd), calls: count() })
      .from(llmCalls)
      .where(eq(llmCalls.projectId, projectId))
      .groupBy(llmCalls.purpose)
      .all()
      .map((r) => [r.purpose, { total: Number(r.total ?? 0), calls: r.calls }]),
  );
  const llm = [...byPurpose.values()].reduce((s, r) => s + r.total, 0);
  return { answers, byPurpose, total: answers + llm };
}

/** Cost of the most recent judge call for a claim group (one call per check). */
export function lastCheckCost(groupId: number): number | null {
  const row = getDb()
    .select({ cost: llmCalls.costUsd })
    .from(llmCalls)
    .where(and(eq(llmCalls.groupId, groupId), eq(llmCalls.purpose, "judge_claim")))
    .orderBy(desc(llmCalls.id))
    .limit(1)
    .get();
  return row?.cost ?? null;
}

/** When the newest successful answer finished, to tell if claims are older than the answers. */
export function latestAnswerAt(projectId: number): Date | null {
  const row = getDb()
    .select({ at: max(runs.finishedAt) })
    .from(runs)
    .where(and(eq(runs.projectId, projectId), eq(runs.status, "success")))
    .get();
  return row?.at ? new Date(row.at) : null;
}
