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

Each run stores the prompt text sent, model, timestamps, answer, cited URLs, tokens and cost.

## Known limits (so far)

- **Brand name ambiguity.** "Fathom" is also an AI notetaker (fathom.video, fathom.ai) and other companies. Mention detection matches the name, not the product. Perplexity sources included those other companies' pages.
- **Paused Anthropic searches.** If Claude's server-side search loop pauses (`pause_turn`), the AI SDK treats it as finished and does not resume, so the answer could be cut short. Rare with 3 searches max.
- **API answers are a stand-in** for what the ChatGPT, Claude or Perplexity apps show. Apps add their own system prompts, memory and location.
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
