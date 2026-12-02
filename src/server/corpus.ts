import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { claimGroups, pages, projects, prompts, runs, sentences, type Project } from "@/db/schema";
import { forEachLimited } from "@/lib/concurrency";
import { fetchDoc } from "@/lib/corpus/fetch-page";
import { htmlToText } from "@/lib/corpus/html-to-text";
import { planPages } from "@/lib/corpus/plan";
import { promptKeywords, rankBrandUrls } from "@/lib/corpus/rank";
import { splitSentences } from "@/lib/corpus/sentences";
import { linksFromHtml, parseSitemap, sitemapsFromRobots } from "@/lib/corpus/sitemap";

const BRAND_PAGE_LIMIT = 20;
const CITED_PAGE_LIMIT = 25;
const FETCH_CONCURRENCY = 4;
const MAX_SITEMAP_FILES = 10;
// Below this, the page probably renders its content with JavaScript.
const MIN_TEXT_CHARS = 200;

/** Starts a corpus rebuild in the background. Replaces the project's existing pages. */
export function startCorpusBuild(projectId: number): void {
  const db = getDb();
  const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
  if (!project) throw new Error("Project not found");
  if (project.corpusStatus === "discovering" || project.corpusStatus === "fetching") {
    throw new Error("A corpus build is already running");
  }
  setStatus(projectId, "discovering");
  void buildCorpus(project).catch((err) =>
    setStatus(projectId, "error", err instanceof Error ? err.message : String(err)),
  );
}

/** Re-fetches failed pages without rediscovering. */
export function retryFailedPages(projectId: number): void {
  const failed = getDb()
    .update(pages)
    .set({ status: "pending", error: null })
    .where(and(eq(pages.projectId, projectId), eq(pages.status, "error")))
    .returning({ id: pages.id })
    .all();
  void forEachLimited(failed.map((p) => p.id), FETCH_CONCURRENCY, fetchPage);
}

async function buildCorpus(project: Project): Promise<void> {
  const db = getDb();

  // 1. Brand pages: sitemap, ranked by how likely they are to state product facts.
  const promptTexts = db.select({ text: prompts.text }).from(prompts).where(eq(prompts.projectId, project.id)).all();
  const keywords = promptKeywords(
    promptTexts.map((p) => p.text),
    [project.brand, ...project.aliases],
  );
  const { urls, source } = await discoverBrandUrls(project.website);
  const brandUrls = rankBrandUrls(urls, keywords, BRAND_PAGE_LIMIT);

  // 2. Cited pages: only from answers that mention the brand, since only those yield claims.
  const citing = db
    .select({ citations: runs.citations })
    .from(runs)
    .where(and(eq(runs.projectId, project.id), eq(runs.status, "success"), eq(runs.brandMentioned, true)))
    .all();

  const plan = planPages({
    website: project.website,
    brandUrls,
    brandSource: source,
    citationsPerAnswer: citing.map((r) => r.citations),
    citedLimit: CITED_PAGE_LIMIT,
  });

  // 3. Replace the old corpus. Sentences, evidence and source verdicts cascade, so fact check
  //    results are cleared too: they referred to the old pages.
  const pageIds = db.transaction((tx) => {
    tx.delete(pages).where(eq(pages.projectId, project.id)).run();
    tx.update(claimGroups)
      .set({ outcome: null, lean: null, checkNote: null, checkError: null, checkedAt: null })
      .where(eq(claimGroups.projectId, project.id))
      .run();
    tx.update(projects)
      .set({ checkStatus: "idle", checkNote: null, checkError: null, checkCostUsd: null })
      .where(eq(projects.id, project.id))
      .run();
    if (plan.length === 0) return [];
    return tx
      .insert(pages)
      .values(plan.map((p) => ({ ...p, projectId: project.id })))
      .returning({ id: pages.id })
      .all()
      .map((r) => r.id);
  });

  // 4. Fetch and extract.
  setStatus(project.id, "fetching");
  await forEachLimited(pageIds, FETCH_CONCURRENCY, fetchPage);
  setStatus(project.id, "done");
}

/** Sitemap URLs (robots.txt, then /sitemap.xml, following indexes). Falls back to homepage links. */
async function discoverBrandUrls(website: string): Promise<{ urls: string[]; source: "sitemap" | "homepage" }> {
  const origin = new URL(website).origin;
  const siteHost = new URL(website).hostname.replace(/^www\./, "");
  const sameSite = (u: string) => {
    try {
      return new URL(u).hostname.replace(/^www\./, "") === siteHost;
    } catch {
      return false;
    }
  };

  let queue: string[] = [];
  try {
    const robots = await fetchDoc(`${origin}/robots.txt`);
    if (robots.status < 400) queue = sitemapsFromRobots(robots.body);
  } catch {
    // no robots.txt
  }
  if (queue.length === 0) queue = [`${origin}/sitemap.xml`];

  const urls: string[] = [];
  const seen = new Set<string>();
  while (queue.length > 0 && seen.size < MAX_SITEMAP_FILES) {
    const sitemapUrl = queue.shift()!;
    if (seen.has(sitemapUrl)) continue;
    seen.add(sitemapUrl);
    try {
      const doc = await fetchDoc(sitemapUrl);
      if (doc.status >= 400) continue;
      const parsed = parseSitemap(doc.body);
      urls.push(...parsed.urls.filter(sameSite));
      queue.push(...parsed.sitemaps);
    } catch {
      // skip unreadable sitemap
    }
  }
  if (urls.length > 0) return { urls: [website, ...urls], source: "sitemap" };

  const home = await fetchDoc(website);
  return { urls: [website, ...linksFromHtml(home.body, home.finalUrl)], source: "homepage" };
}

/** Fetches one page, extracts text and sentences. Failures are stored on the page. */
async function fetchPage(pageId: number): Promise<void> {
  const db = getDb();
  const page = db.select().from(pages).where(eq(pages.id, pageId)).get();
  if (!page) return;
  db.update(pages).set({ status: "fetching" }).where(eq(pages.id, pageId)).run();

  try {
    const doc = await fetchDoc(page.url);
    if (doc.status >= 400) throw new Error(`HTTP ${doc.status}`);
    if (!/html/i.test(doc.contentType)) throw new Error(`Not an HTML page (${doc.contentType || "unknown type"})`);

    const { title, text } = htmlToText(doc.body);
    const split = splitSentences(text);

    db.transaction((tx) => {
      tx.delete(sentences).where(eq(sentences.pageId, pageId)).run();
      if (split.length > 0) {
        tx.insert(sentences)
          .values(split.map((s) => ({ pageId, idx: s.idx, start: s.start, end: s.end, text: s.text })))
          .run();
      }
      tx.update(pages)
        .set({
          status: "ok",
          finalUrl: doc.finalUrl,
          httpStatus: doc.status,
          title,
          text,
          error: text.length < MIN_TEXT_CHARS ? "Very little text: the page may need JavaScript to render" : null,
          fetchedAt: new Date(),
        })
        .where(eq(pages.id, pageId))
        .run();
    });
  } catch (err) {
    db.update(pages)
      .set({ status: "error", error: err instanceof Error ? err.message : String(err), fetchedAt: new Date() })
      .where(eq(pages.id, pageId))
      .run();
  }
}

function setStatus(projectId: number, status: Project["corpusStatus"], error: string | null = null): void {
  getDb()
    .update(projects)
    .set({ corpusStatus: status, corpusError: error, ...(status === "done" ? { corpusUpdatedAt: new Date() } : {}) })
    .where(eq(projects.id, projectId))
    .run();
}
