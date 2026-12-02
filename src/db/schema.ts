import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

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
  createdAt: createdAt(),
});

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

export type Project = typeof projects.$inferSelect;
export type Prompt = typeof prompts.$inferSelect;
export type Run = typeof runs.$inferSelect;
