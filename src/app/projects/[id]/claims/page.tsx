import Link from "next/link";
import { notFound } from "next/navigation";
import { extractClaims, runFactCheck } from "@/app/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { button, buttonSecondary, Card, pct, usd } from "@/components/ui";
import { OutcomeBadge } from "@/components/verdict-badges";
import { accuracyScore } from "@/lib/check/verdicts";
import { conflictingTopics, oppositeTopics } from "@/lib/claims/grouping";
import { currentAnswers, listClaimGroups } from "@/server/claims";
import { getProject } from "@/server/queries";

export const dynamic = "force-dynamic";

export default async function ClaimsPage({ params }: { params: Promise<{ id: string }> }) {
  const projectId = Number((await params).id);
  const project = getProject(projectId);
  if (!project) notFound();

  const groups = listClaimGroups(projectId);
  const running = project.claimsStatus === "running";
  const checking = project.checkStatus === "running";
  const accuracy = accuracyScore(groups);
  const opposite = oppositeTopics(groups);
  const conflicting = conflictingTopics(groups);
  const answerCount = currentAnswers(projectId).length;
  const totalMentions = groups.reduce((s, g) => s + g.mentionCount, 0);

  return (
    <div className="space-y-6">
      <AutoRefresh active={running || checking} />
      <div>
        <Link href={`/projects/${projectId}`} className="text-sm text-gray-500 hover:underline">
          ← {project.brand}
        </Link>
        <h1 className="text-2xl font-semibold">Claims</h1>
        <p className="text-sm text-gray-500">
          Atomic facts about {project.brand} extracted from the latest answer per prompt and provider that mentions the
          brand ({answerCount} answers), grouped when they state the same fact.
        </p>
      </div>

      <Card
        title={
          running ? (
            "Extracting and grouping claims…"
          ) : project.claimsStatus === "error" ? (
            <span className="text-red-700">Extraction failed: {project.claimsError}</span>
          ) : project.claimsStatus === "done" ? (
            `Extracted ${project.claimsUpdatedAt?.toLocaleString() ?? ""}`
          ) : (
            "Not extracted yet"
          )
        }
        actions={
          <form action={extractClaims.bind(null, projectId)}>
            <button className={button} disabled={running || answerCount === 0}>
              {groups.length ? "Re-extract claims" : "Extract claims"}
            </button>
          </form>
        }
      >
        <p className="text-sm text-gray-600">
          {project.claimsNote ?? "Run prompts first, then extract."}
          {groups.length > 0 && ` · ${totalMentions} claim mentions.`}
          {conflicting.size > 0 &&
            ` · Answers disagree on ${conflicting.size} topics (${opposite.size} with directly opposite claims).`}
        </p>
      </Card>

      {groups.length > 0 && (
        <Card
          title="Fact check"
          actions={
            <form action={runFactCheck.bind(null, projectId)}>
              <button className={buttonSecondary} disabled={checking || running}>
                {project.checkStatus === "idle" ? "Run fact check" : "Re-run fact check"}
              </button>
            </form>
          }
        >
          {checking ? (
            <p className="text-sm text-gray-600">
              Checking claims against the evidence corpus… {groups.filter((g) => g.checkedAt).length} of {groups.length} done.
            </p>
          ) : project.checkStatus === "error" ? (
            <p className="text-sm text-red-700">Fact check failed: {project.checkError}</p>
          ) : accuracy.total === 0 ? (
            <p className="text-sm text-gray-600">Not checked yet. Build the evidence corpus first, then run the check.</p>
          ) : (
            <div className="flex flex-wrap items-end gap-8">
              <div>
                <div className="text-sm text-gray-500">Accuracy score</div>
                <div className="text-3xl font-semibold">{pct(accuracy.score)}</div>
                <div className="text-xs text-gray-500">confirmed claim mentions / all claim mentions</div>
              </div>
              <div className="text-sm">
                <div className="text-green-700">{accuracy.confirmed} confirmed mentions</div>
                <div className="text-red-700">{accuracy.conflicting} conflicting</div>
                <div className="text-gray-600">{accuracy.inconclusive} inconclusive</div>
              </div>
              <div className="text-sm text-gray-500">
                Of mentions the brand site settles: {pct(accuracy.confirmed / Math.max(1, accuracy.confirmed + accuracy.conflicting))}{" "}
                confirmed.
                <div className="text-xs">{project.checkNote}</div>
                {project.checkCostUsd != null && (
                  <div className="text-xs">
                    Check cost {usd(project.checkCostUsd)} ({usd(project.checkCostUsd / Math.max(1, groups.length))} per claim
                    group){project.claimsCostUsd != null && `; extraction and grouping ${usd(project.claimsCostUsd)}`}.
                  </div>
                )}
              </div>
            </div>
          )}
        </Card>
      )}

      {groups.length > 0 && (
        <Card title={`Claim groups (${groups.length})`}>
          <ul className="divide-y">
            {groups.map((g) => (
              <li key={g.id} className="py-3">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-baseline gap-3 text-sm">
                    <span className="w-10 text-right text-lg font-semibold">{g.mentionCount}×</span>
                    <span className="flex-1 font-medium">
                      <Link href={`/projects/${projectId}/claims/${g.id}`} className="hover:underline">
                        {g.canonical}
                      </Link>
                    </span>
                    <OutcomeBadge outcome={g.outcome} lean={g.lean} />
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{g.category}</span>
                    {conflicting.has(g.topicKey) && (
                      <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800" title={g.topicKey}>
                        {opposite.has(g.topicKey)
                          ? "opposite claim exists"
                          : `${conflicting.get(g.topicKey)! - 1} conflicting version${conflicting.get(g.topicKey)! > 2 ? "s" : ""}`}
                      </span>
                    )}
                    <span className="text-xs text-gray-500">
                      {[...new Set(g.members.map((m) => m.run.provider))].join(", ")}
                    </span>
                  </summary>
                  <div className="mt-2 space-y-2 pl-14 text-sm">
                    <div className="text-xs text-gray-500">
                      topic: <code>{g.topicKey}</code> · {g.polarity}
                    </div>
                    {g.members.map((m) => (
                      <div key={m.claim.id} className="border-l-2 border-gray-200 pl-3">
                        <div>{m.claim.text}</div>
                        <div className="text-xs text-gray-500">
                          {m.run.provider} ·{" "}
                          <Link
                            href={`/projects/${projectId}/batches/${m.run.batchId}`}
                            className="hover:underline"
                          >
                            “{m.run.promptText}”
                          </Link>
                        </div>
                        <blockquote className="mt-1 text-xs italic text-gray-600">“{m.claim.answerSpan}”</blockquote>
                      </div>
                    ))}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
