import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { claimGroups, claims, projects, runs, type Project, type Run } from "@/db/schema";
import { reconcileGroups } from "@/lib/claims/grouping";
import { extractionSystemPrompt, groupingSystemPrompt } from "@/lib/claims/prompts";
import { ExtractionSchema, GroupingSchema, type ClaimCategory } from "@/lib/claims/schemas";
import { spanInAnswer } from "@/lib/claims/spans";
import { forEachLimited } from "@/lib/concurrency";
import { llmCostSince, structuredCall } from "./llm";

const EXTRACT_CONCURRENCY = 4;

/** Starts claim extraction and grouping in the background. Replaces the project's claims. */
export function startClaimExtraction(projectId: number): void {
  const db = getDb();
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) throw new Error("Project not found");
  if (project.claimsStatus === "running") throw new Error("Claim extraction is already running");

  // Keep the previous note: if this run fails, the previous claims are still in place.
  setStatus(projectId, { claimsStatus: "running", claimsError: null });
  void extractAndGroup(project).catch((err) =>
    setStatus(projectId, { claimsStatus: "error", claimsError: err instanceof Error ? err.message : String(err) }),
  );
}

/**
 * The answers claims come from: for each prompt x provider, the latest successful answer
 * that mentions the brand. Re-running prompts therefore doesn't inflate claim counts.
 */
export function currentAnswers(projectId: number): Run[] {
  const rows = getDb()
    .select()
    .from(runs)
    .where(and(eq(runs.projectId, projectId), eq(runs.status, "success"), eq(runs.brandMentioned, true)))
    .orderBy(desc(runs.id))
    .all();
  const latest = new Map<string, Run>();
  for (const r of rows) {
    const key = `${r.promptText}\u0000${r.provider}`;
    if (!latest.has(key)) latest.set(key, r);
  }
  return [...latest.values()];
}

interface Extracted {
  runId: number;
  text: string;
  category: ClaimCategory;
  answerSpan: string;
}

async function extractAndGroup(project: Project): Promise<void> {
  const startedAt = new Date();
  const answers = currentAnswers(project.id);
  if (answers.length === 0) throw new Error("No answers mention the brand yet. Run prompts first.");

  // 1. Extract claims per answer. Any failure fails the job, so a partial set is never stored
  //    (claim counts would silently be wrong).
  const extracted: Extracted[] = [];
  const failures: string[] = [];
  let dropped = 0;
  await forEachLimited(answers, EXTRACT_CONCURRENCY, async (run) => {
    let out;
    try {
      out = await structuredCall({
        projectId: project.id,
        purpose: "extract_claims",
        system: extractionSystemPrompt(project),
        prompt: `Question asked: ${run.promptText}\n\nAnswer:\n${run.answer}`,
        schema: ExtractionSchema,
      });
    } catch (err) {
      failures.push(`run #${run.id}: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    for (const c of out.claims) {
      // A span we can't find in the answer means the model invented or reworded it.
      if (!spanInAnswer(c.answerSpan, run.answer ?? "")) {
        dropped++;
        continue;
      }
      extracted.push({ runId: run.id, text: c.claim.trim(), category: c.category, answerSpan: c.answerSpan.trim() });
    }
  });
  if (failures.length > 0) {
    throw new Error(`Extraction failed for ${failures.length} of ${answers.length} answers. First: ${failures[0]}`);
  }

  // 2. Group all claims in one call so the same fact lands in one group regardless of category.
  const forGrouping = extracted.map((c, i) => ({ id: i, claim: c.text, category: c.category }));
  const grouping =
    forGrouping.length === 0
      ? { groups: [] }
      : await structuredCall({
          projectId: project.id,
          purpose: "group_claims",
          system: groupingSystemPrompt(project.brand),
          prompt: `Claims (JSON):\n${JSON.stringify(forGrouping)}`,
          schema: GroupingSchema,
        });
  const groups = reconcileGroups(forGrouping, grouping);

  // 3. Replace the project's claims and groups in one transaction.
  const db = getDb();
  db.transaction((tx) => {
    tx.delete(claims).where(eq(claims.projectId, project.id)).run();
    tx.delete(claimGroups).where(eq(claimGroups.projectId, project.id)).run();
    for (const g of groups) {
      const members = g.claimIds.map((i) => extracted[i]);
      const group = tx
        .insert(claimGroups)
        .values({
          projectId: project.id,
          canonical: g.canonical,
          category: g.category,
          topicKey: g.topicKey,
          polarity: g.polarity,
          mentionCount: new Set(members.map((m) => m.runId)).size,
        })
        .returning({ id: claimGroups.id })
        .get();
      tx.insert(claims)
        .values(members.map((m) => ({ ...m, projectId: project.id, groupId: group.id })))
        .run();
    }
  });

  setStatus(project.id, {
    claimsStatus: "done",
    claimsUpdatedAt: new Date(),
    claimsCostUsd: llmCostSince(project.id, ["extract_claims", "group_claims"], startedAt),
    // New claim groups have not been checked yet.
    checkStatus: "idle",
    checkNote: null,
    checkError: null,
    checkCostUsd: null,
    claimsNote:
      `${extracted.length} claims from ${answers.length} answers in ${groups.length} groups` +
      (dropped ? `; ${dropped} dropped because their quoted span was not found in the answer` : ""),
  });
}

function setStatus(projectId: number, values: Partial<Project>): void {
  getDb().update(projects).set(values).where(eq(projects.id, projectId)).run();
}

/** Groups with their member claims and the answers they came from. */
export function listClaimGroups(projectId: number) {
  const db = getDb();
  const groups = db
    .select()
    .from(claimGroups)
    .where(eq(claimGroups.projectId, projectId))
    .orderBy(desc(claimGroups.mentionCount), claimGroups.category, claimGroups.id)
    .all();
  const members = db
    .select({ claim: claims, run: { id: runs.id, batchId: runs.batchId, provider: runs.provider, promptText: runs.promptText } })
    .from(claims)
    .innerJoin(runs, eq(runs.id, claims.runId))
    .where(eq(claims.projectId, projectId))
    .all();
  const byGroup = Map.groupBy(members, (m) => m.claim.groupId);
  return groups.map((g) => ({ ...g, members: byGroup.get(g.id) ?? [] }));
}
