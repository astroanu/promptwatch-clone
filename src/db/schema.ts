import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { ClaimCategory } from "@/lib/claims/schemas";
import type { Lean, Outcome, OutcomeLean, SourceVerdict, Stance, UserMark } from "@/lib/check/verdicts";

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  brand: text("brand").notNull(),
  website: text("website").notNull(),
  aliases: text("aliases", { mode: "json" }).$type<string[]>().notNull().default([]),
  competitors: text("competitors", { mode: "json" }).$type<string[]>().notNull().default([]),
  // Evidence corpus build state (M2).
  corpusStatus: text("corpus_status").$type<CorpusStatus>().notNull().default("idle"),
  corpusError: text("corpus_error"),
  corpusUpdatedAt: integer("corpus_updated_at", { mode: "timestamp_ms" }),
  // Claim extraction state (M3).
  claimsStatus: text("claims_status").$type<JobStatus>().notNull().default("idle"),
  claimsError: text("claims_error"),
  claimsNote: text("claims_note"),
  claimsUpdatedAt: integer("claims_updated_at", { mode: "timestamp_ms" }),
  claimsCostUsd: real("claims_cost_usd"),
  // Fact check state (M4).
  checkStatus: text("check_status").$type<JobStatus>().notNull().default("idle"),
  checkError: text("check_error"),
  checkNote: text("check_note"),
  checkUpdatedAt: integer("check_updated_at", { mode: "timestamp_ms" }),
  checkCostUsd: real("check_cost_usd"),
  createdAt: createdAt(),
});

export type CorpusStatus = "idle" | "discovering" | "fetching" | "done" | "error";
export type JobStatus = "idle" | "running" | "done" | "error";

export const prompts = sqliteTable(
  "prompts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("prompts_project_idx").on(t.projectId)],
);

// One click on "Run all" = one batch. Status is derived from its runs.
export const runBatches = sqliteTable("run_batches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  projectId: integer("project_id")
    .notNull()
    .references(() => projects.id, { onDelete: "cascade" }),
  createdAt: createdAt(),
});

export type RunStatus = "pending" | "running" | "success" | "error";

// One prompt sent to one provider. Each run succeeds or fails on its own.
export const runs = sqliteTable(
  "runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    batchId: integer("batch_id")
      .notNull()
      .references(() => runBatches.id, { onDelete: "cascade" }),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // Kept when the prompt is deleted; promptText is the snapshot that was sent.
    promptId: integer("prompt_id").references(() => prompts.id, { onDelete: "set null" }),
    promptText: text("prompt_text").notNull(),
    provider: text("provider").notNull(),
    model: text("model").notNull(),
    status: text("status").$type<RunStatus>().notNull().default("pending"),
    error: text("error"),
    answer: text("answer"),
    citations: text("citations", { mode: "json" }).$type<string[]>().notNull().default([]),
    brandMentioned: integer("brand_mentioned", { mode: "boolean" }),
    competitorsMentioned: text("competitors_mentioned", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default([]),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    costUsd: real("cost_usd"),
    latencyMs: integer("latency_ms"),
    createdAt: createdAt(),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("runs_batch_idx").on(t.batchId), index("runs_project_idx").on(t.projectId)],
);

export type PageKind = "brand" | "third_party";
export type PageSource = "sitemap" | "homepage" | "citation";
export type PageStatus = "pending" | "fetching" | "ok" | "error";

// A page fetched as evidence: the brand's own site, or a page an answer cited.
export const pages = sqliteTable(
  "pages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    finalUrl: text("final_url"),
    // By host: a cited page on the brand's domain is still a brand page.
    kind: text("kind").$type<PageKind>().notNull(),
    source: text("source").$type<PageSource>().notNull(),
    // Number of brand-mentioning answers that cited this URL.
    citedBy: integer("cited_by").notNull().default(0),
    status: text("status").$type<PageStatus>().notNull().default("pending"),
    httpStatus: integer("http_status"),
    title: text("title"),
    // Extracted text, one block per line. Quotes are verified against this string.
    text: text("text"),
    error: text("error"),
    fetchedAt: integer("fetched_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("pages_project_url_idx").on(t.projectId, t.url)],
);

// Sentences of a page, with exact offsets: text === page.text.slice(start, end).
export const sentences = sqliteTable(
  "sentences",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    pageId: integer("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    idx: integer("idx").notNull(),
    start: integer("start").notNull(),
    end: integer("end").notNull(),
    text: text("text").notNull(),
  },
  (t) => [index("sentences_page_idx").on(t.pageId)],
);

// Groups of claims that state the same fact with the same value (M3).
export const claimGroups = sqliteTable(
  "claim_groups",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    canonical: text("canonical").notNull(),
    category: text("category").$type<ClaimCategory>().notNull(),
    // Question the claim answers. Groups sharing it with opposite polarity contradict each other.
    topicKey: text("topic_key").notNull(),
    polarity: text("polarity").$type<"affirms" | "denies">().notNull(),
    // Number of answers making this claim.
    mentionCount: integer("mention_count").notNull(),
    // The user's own judgement of the claim (bonus). Decides which brand pages "need update".
    userMark: text("user_mark").$type<UserMark>(),
    // Fact check result (M4). Null until checked.
    outcome: text("outcome").$type<Outcome>(),
    lean: text("lean").$type<OutcomeLean>(),
    checkNote: text("check_note"),
    checkError: text("check_error"),
    checkedAt: integer("checked_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [index("claim_groups_project_idx").on(t.projectId)],
);

// One atomic claim extracted from one answer.
export const claims = sqliteTable(
  "claims",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    runId: integer("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    groupId: integer("group_id").references(() => claimGroups.id, { onDelete: "set null" }),
    text: text("text").notNull(),
    category: text("category").$type<ClaimCategory>().notNull(),
    // Exact part of the answer that states the claim (checked to exist in the answer).
    answerSpan: text("answer_span").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("claims_project_idx").on(t.projectId), index("claims_group_idx").on(t.groupId)],
);

// A verified quote from a page, labelled by the judge for one claim group (M4).
export const evidence = sqliteTable(
  "evidence",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    groupId: integer("group_id")
      .notNull()
      .references(() => claimGroups.id, { onDelete: "cascade" }),
    pageId: integer("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    sentenceId: integer("sentence_id")
      .notNull()
      .references(() => sentences.id, { onDelete: "cascade" }),
    stance: text("stance").$type<Stance>().notNull(),
    lean: text("lean").$type<Lean>().notNull(),
    // Exact page text at [start, end). Stored only after checking it is a verbatim substring.
    quote: text("quote").notNull(),
    start: integer("start").notNull(),
    end: integer("end").notNull(),
  },
  (t) => [index("evidence_group_idx").on(t.groupId)],
);

// Verdict for one claim group on one page that was searched (M4).
export const sourceVerdicts = sqliteTable(
  "source_verdicts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    groupId: integer("group_id")
      .notNull()
      .references(() => claimGroups.id, { onDelete: "cascade" }),
    pageId: integer("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    verdict: text("verdict").$type<SourceVerdict>().notNull(),
    // Brand page states something wrong about the claim (see pagesNeedingUpdate).
    // Recomputed without an LLM call when the user's mark changes.
    needsUpdate: integer("needs_update", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [index("source_verdicts_group_idx").on(t.groupId), index("source_verdicts_page_idx").on(t.pageId)],
);

// Every extraction/judging LLM call, for cost per check.
export const llmCalls = sqliteTable(
  "llm_calls",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    purpose: text("purpose").notNull(),
    // Claim group a judge call was for, so each claim shows what its check cost.
    groupId: integer("group_id").references(() => claimGroups.id, { onDelete: "set null" }),
    model: text("model").notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    costUsd: real("cost_usd"),
    createdAt: createdAt(),
  },
  (t) => [index("llm_calls_project_idx").on(t.projectId)],
);

export type Project = typeof projects.$inferSelect;
export type Prompt = typeof prompts.$inferSelect;
export type Run = typeof runs.$inferSelect;
export type Page = typeof pages.$inferSelect;
export type SentenceRow = typeof sentences.$inferSelect;
export type Claim = typeof claims.$inferSelect;
export type ClaimGroup = typeof claimGroups.$inferSelect;
export type Evidence = typeof evidence.$inferSelect;
