"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { projects, prompts } from "@/db/schema";
import { setUserMark, startFactCheck } from "@/server/check";
import { startClaimExtraction } from "@/server/claims";
import { retryFailedPages, startCorpusBuild } from "@/server/corpus";
import { retryFailed, startBatch } from "@/server/runner";

/** "a, b ,, c" -> ["a", "b", "c"] */
const csv = z
  .string()
  .optional()
  .transform((s) => [...new Set((s ?? "").split(",").map((x) => x.trim()).filter(Boolean))]);

const ProjectInput = z.object({
  brand: z.string().trim().min(1, "Brand is required"),
  website: z
    .string()
    .trim()
    .transform((s) => (/^https?:\/\//i.test(s) ? s : `https://${s}`))
    .pipe(z.url()),
  aliases: csv,
  competitors: csv,
});

const PromptInput = z.object({ text: z.string().trim().min(3, "Prompt is too short") });

const form = (fd: FormData) => Object.fromEntries(fd.entries());

export async function createProject(fd: FormData) {
  const input = ProjectInput.parse(form(fd));
  const project = getDb().insert(projects).values(input).returning().get();
  redirect(`/projects/${project.id}`);
}

export async function updateProject(projectId: number, fd: FormData) {
  const input = ProjectInput.parse(form(fd));
  getDb().update(projects).set(input).where(eq(projects.id, projectId)).run();
  revalidatePath(`/projects/${projectId}`);
}

export async function addPrompt(projectId: number, fd: FormData) {
  const { text } = PromptInput.parse(form(fd));
  getDb().insert(prompts).values({ projectId, text }).run();
  revalidatePath(`/projects/${projectId}`);
}

export async function updatePrompt(projectId: number, promptId: number, fd: FormData) {
  const { text } = PromptInput.parse(form(fd));
  getDb().update(prompts).set({ text }).where(eq(prompts.id, promptId)).run();
  revalidatePath(`/projects/${projectId}`);
}

export async function deletePrompt(projectId: number, promptId: number) {
  getDb().delete(prompts).where(eq(prompts.id, promptId)).run();
  revalidatePath(`/projects/${projectId}`);
}

export async function runAllPrompts(projectId: number) {
  const batchId = startBatch(projectId);
  redirect(`/projects/${projectId}/batches/${batchId}`);
}

export async function retryFailedRuns(projectId: number, batchId: number) {
  retryFailed(batchId);
  revalidatePath(`/projects/${projectId}/batches/${batchId}`);
}

export async function buildCorpus(projectId: number) {
  startCorpusBuild(projectId);
  redirect(`/projects/${projectId}/pages`);
}

export async function retryPages(projectId: number) {
  retryFailedPages(projectId);
  revalidatePath(`/projects/${projectId}/pages`);
}

export async function extractClaims(projectId: number) {
  startClaimExtraction(projectId);
  redirect(`/projects/${projectId}/claims`);
}

export async function runFactCheck(projectId: number) {
  startFactCheck(projectId);
  revalidatePath(`/projects/${projectId}`);
  revalidatePath(`/projects/${projectId}/claims`);
}

export async function markClaim(projectId: number, groupId: number, mark: "accurate" | "inaccurate" | null) {
  setUserMark(groupId, mark);
  revalidatePath(`/projects/${projectId}/claims/${groupId}`);
}
