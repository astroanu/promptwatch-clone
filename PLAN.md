# Mini Promptwatch: project plan

## Decisions

| Area | Choice |
|---|---|
| App | Next.js 15 (App Router), TypeScript, Tailwind |
| DB | SQLite (better-sqlite3) + Drizzle ORM, migrations applied on boot |
| LLM SDK | Vercel AI SDK (`ai`, `@ai-sdk/anthropic`, `@ai-sdk/perplexity`) |
| Answer providers | Anthropic `claude-opus-5-5` + web search, Perplexity `perplexity/sonar` via the Agent API, web search tool on |
| Extraction / judging | Anthropic via AI SDK structured output, validated with Zod |
| Page fetching | `fetch` + cheerio, sitemap index aware |
| Jobs | In-process async, `status` columns, UI polls |
| Tests | Vitest for pure logic (mentions, verdict rules, quote verification) |
| Demo brand | Fathom Analytics (usefathom.com): server-rendered pricing, sitemap available |

Start command: `npm install && npm run dev`.

## Workflow

Each milestone ends with a review stop. Code is committed only after the user verifies it.

## Milestones

### M0 Skeleton
- [x] Next.js scaffold, Tailwind, ESLint
- [x] SQLite + Drizzle, auto-migrate on first DB access
- [x] `.env.example`, `.gitignore` for `.env` and `data/`
- [x] App shell layout, DB health check on home page
- [x] Vitest wired up

### M1 Tracker (req 1-6)
- [x] Project CRUD: brand, website, aliases, competitors
- [x] Prompt CRUD
- [x] Provider adapters: Anthropic + web search, Perplexity Sonar; normalized `{answer, citations, usage}`
- [x] Run batch: every prompt x every provider, per-provider queues with concurrency caps, per-run status and error
- [x] Rate limits: Perplexity concurrency 2 and 5 retries with backoff; both caps configurable
- [x] Store prompt text snapshot, model, timestamp, answer, citations
- [x] Mention detection (brand + aliases, word boundary) and competitor mentions
- [x] Visibility per model; run history and answer detail views
- [x] Re-run on demand

### M2 Evidence corpus (req 9, part)
- [x] Sitemap discovery (robots.txt, /sitemap.xml, index files), homepage links as fallback
- [x] Rank brand URLs by fact words in the path + prompt keywords, penalize blog/changelog/docs; keep top 20
- [x] Cited URLs from brand-mentioning answers, ranked by answer count, top 25; brand-domain (and subdomain) citations count as brand pages
- [x] HTML to text (keeps plan-picker buttons and collapsed sections, strips chrome), sentences with exact offsets
- [x] Pages list and page detail (numbered sentences); rebuild and retry failed

### M3 Claims (req 7-8)
- [x] Extract atomic claims per answer (latest brand-mentioning answer per prompt x provider), Zod schema, few-shot
- [x] Drop claims whose answer span is not found in the answer
- [x] Group all claims in one LLM call: canonical text, topic key, polarity; code guarantees each claim in exactly one group
- [x] Mention counts per group; disagreement and opposite-claim flags; claims page
- [x] `llm_calls` table logs tokens and cost for every extraction/judging call

### M4 Fact check (req 9-13)
- [x] Retrieval: BM25 over sentences (number normalization, 5-letter stems, brand name ignored), separate brand / third-party budgets, context sentences, boilerplate dedupe
- [x] Judge returns sentence ids + stance + lean; quotes come from the sentence store
- [x] Verbatim check: page text at stored offsets equals the quote, and the page text contains it; failures dropped
- [x] Per-source verdict and overall outcome computed in code (brand site is the authority)
- [x] "Needs update" for brand pages, driven by the user's mark or, without one, the minority side when brand pages disagree
- [x] Accuracy score (confirmed mentions / checked mentions); claim detail view with quotes per source

### M5 Cost and polish
- [x] Every LLM call logged (tokens, cost, claim group); last job cost stored per project
- [x] Cost per check in the UI: project spend by step, per job, per claim, per batch and answer
- [x] Project page as a pipeline: KPIs (visibility, accuracy, claims, spend) and four steps with status and actions
- [x] Stale results: corpus rebuild clears check results; re-extract resets check; hint when newer answers exist
- [x] Failed jobs keep previous results and notes

### M6 Submission
- [ ] Full run on Fathom, screenshots or recording
- [ ] README: architecture, claims/evidence/verdicts, accuracy definition, cost, limits, next week

### Bonus (if time)
- [x] User marks claim Accurate / Inaccurate, verdict read relative to mark (also drives "Needs update")
- [x] Opposite claim detection (topic key + polarity, from M3)
- [x] Leans confirmed / leans conflicting
- [ ] Scheduled runs and check history
- [x] Cost per check in the UI (M5)

## Out of scope
Auth, multi-user, Postgres, job queue, headless browser rendering, embeddings, streaming.
