import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { claimGroups, claims, evidence, pages, projects, sentences, sourceVerdicts, type ClaimGroup, type Project } from "@/db/schema";
import { buildPassages, renderPassages, type CorpusPage, type CorpusSentence } from "@/lib/check/candidates";
import { JudgeSchema, judgeSystemPrompt, judgeUserPrompt } from "@/lib/check/judge";
import { Bm25Index, tokenize } from "@/lib/check/retrieve";
import {
  overallOutcome,
  pagesNeedingUpdate,
  sourceVerdict,
  type EvidenceLabel,
  type SourceResult,
  type UserMark,
} from "@/lib/check/verdicts";
import { forEachLimited } from "@/lib/concurrency";
import { hostnameOf } from "@/lib/mentions";
import { llmCostSince, structuredCall } from "./llm";

const JUDGE_CONCURRENCY = 4;

/** Starts the fact check for every claim group in the background. */
export function startFactCheck(projectId: number): void {
  const db = getDb();
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) throw new Error("Project not found");
  if (project.checkStatus === "running") throw new Error("A fact check is already running");
  setStatus(projectId, { checkStatus: "running", checkError: null });
  void runCheck(project).catch((err) =>
    setStatus(projectId, { checkStatus: "error", checkError: err instanceof Error ? err.message : String(err) }),
  );
}

/** In-memory view of the corpus: pages, sentences and a BM25 index over them. */
interface Corpus {
  index: Bm25Index;
  pages: Map<number, CorpusPage & { text: string }>;
  sentences: Map<number, CorpusSentence & { start: number; end: number }>;
  pageSentences: Map<number, CorpusSentence[]>;
}

function loadCorpus(project: Project): Corpus {
  const db = getDb();
  const pageRows = db
    .select({ id: pages.id, kind: pages.kind, url: pages.url, title: pages.title, text: pages.text })
    .from(pages)
    .where(and(eq(pages.projectId, project.id), eq(pages.status, "ok")))
    .all();
  const pageMap = new Map(pageRows.map((p) => [p.id, { ...p, text: p.text ?? "" }]));
  const sentenceRows =
    pageRows.length === 0
      ? []
      : db
          .select()
          .from(sentences)
          .where(inArray(sentences.pageId, [...pageMap.keys()]))
          .all();
  const sentenceMap = new Map(sentenceRows.map((s) => [s.id, s]));
  const pageSentences = Map.groupBy(sentenceRows, (s) => s.pageId);
  for (const list of pageSentences.values()) list.sort((a, b) => a.idx - b.idx);

  // The brand name is in nearly every sentence, so it carries no signal for retrieval.
  const host = hostnameOf(project.website) ?? "";
  const exclude = new Set(tokenize([project.brand, ...project.aliases, host.split(".")[0]].join(" ")));
  return {
    index: new Bm25Index(sentenceRows, exclude),
    pages: pageMap,
    sentences: sentenceMap,
    pageSentences,
  };
}

async function runCheck(project: Project): Promise<void> {
  const startedAt = new Date();
  const db = getDb();
  const groups = db.select().from(claimGroups).where(eq(claimGroups.projectId, project.id)).all();
  if (groups.length === 0) throw new Error("No claims yet. Extract claims first.");
  const corpus = loadCorpus(project);
  if (corpus.sentences.size === 0) throw new Error("The evidence corpus is empty. Build it first.");

  // Clear previous results.
  const groupIds = groups.map((g) => g.id);
  db.transaction((tx) => {
    tx.delete(evidence).where(inArray(evidence.groupId, groupIds)).run();
    tx.delete(sourceVerdicts).where(inArray(sourceVerdicts.groupId, groupIds)).run();
    tx.update(claimGroups)
      .set({ outcome: null, lean: null, checkNote: null, checkError: null, checkedAt: null })
      .where(eq(claimGroups.projectId, project.id))
      .run();
  });

  const variantsByGroup = Map.groupBy(
    db.select({ groupId: claims.groupId, text: claims.text }).from(claims).where(eq(claims.projectId, project.id)).all(),
    (c) => c.groupId,
  );

  let failed = 0;
  let droppedQuotes = 0;
  await forEachLimited(groups, JUDGE_CONCURRENCY, async (group) => {
    const variants = [...new Set((variantsByGroup.get(group.id) ?? []).map((c) => c.text))];
    try {
      droppedQuotes += await checkGroup(project, group, variants, corpus);
    } catch (err) {
      failed++;
      db.update(claimGroups)
        .set({ checkError: err instanceof Error ? err.message : String(err), checkedAt: new Date() })
        .where(eq(claimGroups.id, group.id))
        .run();
    }
  });

  setStatus(project.id, {
    checkStatus: "done",
    checkUpdatedAt: new Date(),
    checkCostUsd: llmCostSince(project.id, ["judge_claim"], startedAt),
    checkNote:
      `${groups.length - failed} of ${groups.length} claim groups checked` +
      (failed ? `; ${failed} failed (re-run to retry)` : "") +
      (droppedQuotes ? `; ${droppedQuotes} quotes dropped as not verbatim` : ""),
  });
}

/** Checks one claim group. Returns how many judge-picked quotes failed verification. */
async function checkGroup(project: Project, group: ClaimGroup, variants: string[], corpus: Corpus): Promise<number> {
  const query = [group.canonical, ...variants].join(" ");
  const passages = buildPassages(query, corpus.index, corpus.sentences, corpus.pageSentences, corpus.pages);

  let labels: { sentenceId: number; label: EvidenceLabel }[] = [];
  let note = "No page sentence matched the claim's keywords.";
  if (passages.length > 0) {
    const judged = await structuredCall({
      projectId: project.id,
      purpose: "judge_claim",
      groupId: group.id,
      system: judgeSystemPrompt(project.brand),
      prompt: judgeUserPrompt(group.canonical, variants, renderPassages(passages)),
      schema: JudgeSchema,
    });
    note = judged.note;
    const shown = new Set(passages.flatMap((p) => p.sentences.map((s) => s.id)));
    const seen = new Set<number>();
    labels = judged.evidence
      .filter((e) => shown.has(e.sentenceId) && !seen.has(e.sentenceId) && seen.add(e.sentenceId))
      .map((e) => ({ sentenceId: e.sentenceId, label: { stance: e.stance, lean: e.lean } }));
  }

  // Verify every quote is a verbatim substring of its page text. The quote comes from our own
  // sentence store, so this should always hold; anything that doesn't is dropped, not shown.
  let dropped = 0;
  const verified = labels.flatMap(({ sentenceId, label }) => {
    const s = corpus.sentences.get(sentenceId)!;
    const pageText = corpus.pages.get(s.pageId)!.text;
    if (pageText.slice(s.start, s.end) !== s.text || !pageText.includes(s.text)) {
      dropped++;
      return [];
    }
    return [{ sentence: s, label }];
  });

  // Verdict for every page the judge was shown, including pages with nothing relevant.
  const byPage = Map.groupBy(verified, (v) => v.sentence.pageId);
  const sources: (SourceResult & { pageId: number })[] = passages.map(({ page }) => {
    const pageLabels = (byPage.get(page.id) ?? []).map((v) => v.label);
    return { pageId: page.id, kind: page.kind, labels: pageLabels, verdict: sourceVerdict(pageLabels) };
  });
  const { outcome, lean } = overallOutcome(sources);
  const needsUpdate = new Set(pagesNeedingUpdate(sources, group.userMark));

  const db = getDb();
  db.transaction((tx) => {
    if (verified.length > 0) {
      tx.insert(evidence)
        .values(
          verified.map(({ sentence, label }) => ({
            groupId: group.id,
            pageId: sentence.pageId,
            sentenceId: sentence.id,
            stance: label.stance,
            lean: label.lean,
            quote: sentence.text,
            start: sentence.start,
            end: sentence.end,
          })),
        )
        .run();
    }
    if (sources.length > 0) {
      tx.insert(sourceVerdicts)
        .values(sources.map((s) => ({ groupId: group.id, pageId: s.pageId, verdict: s.verdict, needsUpdate: needsUpdate.has(s.pageId) })))
        .run();
    }
    tx.update(claimGroups)
      .set({ outcome, lean, checkNote: note, checkError: null, checkedAt: new Date() })
      .where(eq(claimGroups.id, group.id))
      .run();
  });
  return dropped;
}

function setStatus(projectId: number, values: Partial<Project>): void {
  getDb().update(projects).set(values).where(eq(projects.id, projectId)).run();
}

/** Sets or clears the user's mark and recomputes "Needs update" flags from stored verdicts. */
export function setUserMark(groupId: number, mark: UserMark | null): void {
  const db = getDb();
  const rows = db
    .select({ id: sourceVerdicts.id, pageId: sourceVerdicts.pageId, verdict: sourceVerdicts.verdict, kind: pages.kind })
    .from(sourceVerdicts)
    .innerJoin(pages, eq(pages.id, sourceVerdicts.pageId))
    .where(eq(sourceVerdicts.groupId, groupId))
    .all();
  const flagged = new Set(pagesNeedingUpdate(rows.map((r) => ({ ...r, labels: [] })), mark));
  db.transaction((tx) => {
    tx.update(claimGroups).set({ userMark: mark }).where(eq(claimGroups.id, groupId)).run();
    for (const r of rows) {
      tx.update(sourceVerdicts).set({ needsUpdate: flagged.has(r.pageId) }).where(eq(sourceVerdicts.id, r.id)).run();
    }
  });
}
