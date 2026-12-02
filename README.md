# Mini Promptwatch

Prompt tracker and fact check engine. It asks AI models (Anthropic Claude, Perplexity) buyer questions about a brand, tracks how often the brand is mentioned, and checks the claims the models make against the brand's own website.

See [PLAN.md](PLAN.md) for milestones and progress.

## Requirements

- Node.js 22.9 or later (`node -v`)
- npm 10 or later
- API keys for [Anthropic](https://console.anthropic.com/) and [Perplexity](https://www.perplexity.ai/settings/api)

No database server is needed. Data is stored in a local SQLite file.

## Run it

```bash
git clone <repo-url> mini-promptwatch
cd mini-promptwatch
cp .env.example .env.local   # then add your API keys
npm install && npm run dev
```

Open http://localhost:3000.

On first start, the app creates `data/app.db` and applies all migrations. There is no separate migration step.

### Demo data (optional)

To create the Fathom Analytics demo project with 8 buyer prompts:

```bash
npm run seed
```

Then open the project, click **Run all prompts**, and watch the batch page fill in. A full batch is 16 runs (8 prompts x 2 providers). Each run's cost is shown on the batch page.

## Configuration

Set these in `.env.local`. `.env.example` lists them all.

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `ANTHROPIC_API_KEY` | yes | | Answers prompts (with web search) |
| `PERPLEXITY_API_KEY` | yes | | Answers prompts (with web search, returns sources) |
| `ANTHROPIC_ANSWER_MODEL` | no | `claude-opus-5-5` | Claude model that answers prompts |
| `PERPLEXITY_MODEL` | no | `perplexity/sonar` | Perplexity model that answers prompts |
| `CHECK_MODEL` | no | `claude-opus-5-5` | Model for claim extraction, grouping and judging |
| `ANTHROPIC_CONCURRENCY` | no | `4` | Max parallel Anthropic requests |
| `PERPLEXITY_CONCURRENCY` | no | `2` | Max parallel Perplexity requests |
| `DATABASE_PATH` | no | `./data/app.db` | SQLite file location |

If a key is missing, the app still runs. Runs for that provider fail with a clear error and the other provider's runs still complete.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the app on port 3000 |
| `npm run seed` | Create the Fathom demo project |
| `npm test` | Run unit tests (Vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm run db:generate` | Generate a migration after editing `src/db/schema.ts` |

## How it works so far

1. **Project and prompts.** A project has a brand, website, aliases and competitors. Prompts are buyer questions.
2. **Run.** "Run all prompts" creates a batch: one run per prompt per provider. Runs execute in the background with a separate queue per provider, so one provider failing or being rate limited never loses the other's results. Failed runs can be retried.
3. **Providers.** Both go through the Vercel AI SDK with web search on.
   - Anthropic `claude-opus-5-5`, low effort, up to 3 searches. Citations are the URLs the answer text cites.
   - Perplexity `perplexity/sonar` (Agent API), up to 3 searches. Citations are the search results it used, since its answers carry no inline citation markers.
4. **Mentions.** Whole-word, case-insensitive match on brand, aliases and the website's domain. Competitor mentions are tracked the same way.
5. **Visibility per model** = answers that mention the brand / successful answers. Failed runs are excluded.
6. **Evidence corpus.** "Build corpus" collects the pages claims are checked against:
   - **Brand pages:** URLs from the site's sitemap (or homepage links if there is none), ranked by words in the path that usually mean product facts (pricing, features, compliance, about...) plus words from the prompts. Blog, changelog, docs and similar sections are pushed down. Top 20 are kept.
   - **Cited pages:** URLs cited by answers that mention the brand, ranked by how many answers cite them. Top 25 are kept. A cited page on the brand's domain or a subdomain counts as a brand page.
   - Each page is converted to plain text, one block (heading, paragraph, list item, table row, button) per line, then split into sentences. Each sentence stores its exact start and end offset in the page text, so a quote can always be checked against the page.

   Build the corpus after running prompts, so cited pages are included. Rebuilding replaces all pages.
7. **Claims.** "Extract claims" reads the latest successful answer per prompt and provider that mentions the brand (so re-running prompts doesn't inflate counts).
   - **Extraction:** one LLM call per answer returns atomic, standalone claims with the brand as subject (`"Fathom's plans start at $15/month."`), a category, and the exact span of the answer that states it. Opinions, hedges and claims too vague to contradict are skipped. A claim whose span can't be found in the answer (ignoring markdown, quote style, case and whitespace) is dropped as invented.
   - **Grouping:** one LLM call over all claims groups those that state the same fact with the same value. Each group gets a canonical wording, a `topicKey` (the question it answers, e.g. `trial_length`) and a polarity (`affirms` / `denies`). Code then makes sure every claim is in exactly one group.
   - **Counts:** a group's count is the number of answers that made the claim.
   - **Disagreements:** groups that share a topic key disagree (e.g. "7-day trial" vs "30-day trial"). If their polarities differ, it is flagged as an opposite claim ("requires a card" vs "does not require a card").
   - All structured LLM output is validated against Zod schemas. Every call's tokens and cost are logged in `llm_calls`.
8. **Fact check.** "Run fact check" checks every claim group against the evidence corpus:
   - **Retrieval:** BM25 keyword search over all page sentences, using the canonical claim plus every wording of it. Numbers are normalized (`200K` = `200,000`), words are cut to a 5-letter stem (`Canadian` matches `Canada`), and the brand name is ignored since it is everywhere. Brand pages and third-party pages get separate budgets (12 and 8 hits), so review sites can't crowd out the brand. Each hit comes with one sentence of context either side. Boilerplate repeated across pages is kept once.
   - **Judge:** one LLM call per claim group labels the sentences that matter as `supports`, `contradicts` or `related` (with a lean when it only hints). The judge returns **sentence ids, never quote text**. The quote is the stored sentence, and code checks it is an exact substring of the page text at its stored offsets before saving it. A quote that fails the check is dropped, not shown.
   - **Verdict per source** (computed in code): a page with only supporting quotes is **Supports**, only contradicting is **Contradicts**, both is **Mixed**, neither is **Nothing relevant**. Every page the judge was shown gets a verdict.
   - **Overall outcome** (computed in code). The brand's own site is the authority on facts about the brand:
     - **Confirmed:** a brand page supports the claim and none contradicts it.
     - **Conflicting:** a brand page contradicts it.
     - **Inconclusive:** no brand page states it either way. Third-party pages alone never confirm or refute. They, plus brand sentences that only hint, set a lean: **leans confirmed** / **leans conflicting**.
   - **Needs update:** a brand page that states something wrong about a claim.
     - If you mark the claim **Accurate**, brand pages that contradict it are flagged. If you mark it **Inaccurate**, brand pages that support it are flagged.
     - Without a mark, pages are flagged only when the brand site disagrees with itself. Code can't know which side is right, so the minority side is flagged (both sides on a tie). A page that contradicts itself is always flagged.
     - Flags are recomputed from stored verdicts when the mark changes, with no LLM call.
   - **Your mark** is shown against the evidence ("The brand site contradicts your mark…").

## Accuracy score

**Accuracy = confirmed claim mentions / all checked claim mentions.**

A *claim mention* is one answer making one claim, so a claim group made in 4 answers counts 4 times. Conflicting and inconclusive mentions are in the denominator: a claim the brand site doesn't back up is not counted as accurate. Groups whose check failed are left out of both sides. The claims page also shows the share confirmed among mentions the brand site settles (confirmed / (confirmed + conflicting)).

## Cost per check

Measured on the Fathom demo (8 prompts, 2 providers, `claude-opus-5-5` for checking), December 2026:

| Step | Calls | Cost |
|---|---|---|
| Answers (16 runs: Anthropic with web search, Perplexity sonar) | 16 | see each batch page (about $0.004 per Perplexity answer) |
| Claim extraction (15 answers) | 15 | $0.29 |
| Claim grouping (152 claims) | 1 | $0.18 |
| Fact check (87 claim groups) | 87 | $1.78 |

The fact check costs about **$0.02 per claim group**. Corpus building is plain HTTP and costs nothing.

Costs are shown in the app:
- **Project page:** total spend, spend by step (answers, extraction, grouping, judge), and the cost of the last extraction and the last fact check (with cost per claim).
- **Claims page:** last fact check cost and extraction cost.
- **Each claim:** what its own check cost.
- **Each batch and answer:** what it cost.

Token costs use list prices from `src/lib/pricing.ts`; Perplexity costs are the ones its API reports.

Each run stores the prompt text sent, model, timestamps, answer, cited URLs, tokens and cost.

## Known limits (so far)

- **Brand name ambiguity.** "Fathom" is also an AI notetaker (fathom.video, fathom.ai) and other companies. Mention detection matches the name, not the product. Perplexity sources included those other companies' pages.
- **Paused Anthropic searches.** If Claude's server-side search loop pauses (`pause_turn`), the AI SDK treats it as finished and does not resume, so the answer could be cut short. Rare with 3 searches max.
- **API answers are a stand-in** for what the ChatGPT, Claude or Perplexity apps show. Apps add their own system prompts, memory and location.
- **The brand site is treated as the authority.** If the site itself is wrong and every review site is right, the claim still shows as Conflicting, and the site page shows as Needs update only when other brand pages or your mark say so.
- **The judge can be generous.** It sometimes counts a sentence that is compatible with a claim as support ("our US infrastructure" for "runs on its own infrastructure"). Every quote is shown so a reader can disagree.
- **Keyword retrieval misses pure synonyms.** If a page states a fact in completely different words, BM25 may not surface it and the claim ends up Inconclusive. Embeddings would help.
- **Grouping is a model judgment.** Near-duplicates occasionally stay in separate groups, and related contradictions can land under different topic keys, so the disagreement flag can miss them. Each group is still fact-checked on its own.
- **Some sites block crawlers.** Review sites like G2 and Software Advice return HTTP 403. Those pages are listed as failed and not used as evidence.
- **No JavaScript rendering.** Pages that render content client-side yield little or no text and are flagged. Fathom's marketing pages render server-side.
- **robots.txt is only read for sitemap locations.** Crawl rules are not enforced; the crawler fetches at most about 45 pages per build.
- **Changing inputs clears dependent results.** Rebuilding the corpus clears fact check results, because evidence points at the old pages. Re-extracting claims replaces the claim groups, which need a new check. If a job fails (e.g. the API is out of credits), the previous results stay in place.
- **Runs live in the server process.** A restart mid-batch marks unfinished runs as interrupted.

## Reset data

Stop the server, then:

```bash
rm -rf data
```

The database is recreated on the next start.

## Troubleshooting

- **`better-sqlite3` fails to load or build.** It is a native module. Run `npm rebuild better-sqlite3`. On macOS, install Xcode command line tools first (`xcode-select --install`) if no prebuilt binary matches your Node version.
- **Runs show "Interrupted (server restarted)".** Runs execute inside the server process, so restarting the server mid-batch stops them. Use **Retry failed** on the batch page.
- **"Request rate limit exceeded" on runs.** Each provider has its own concurrency limit, and Perplexity calls retry with backoff up to 5 times. If runs still fail, lower `PERPLEXITY_CONCURRENCY` (or `ANTHROPIC_CONCURRENCY`) to `1`, restart, and click **Retry failed** on the batch page.
- **Port 3000 in use.** Run `npm run dev -- -p 3001`.
