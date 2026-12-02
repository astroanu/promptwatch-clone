import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import {
  addPrompt,
  buildCorpus,
  deletePrompt,
  extractClaims,
  runAllPrompts,
  runFactCheck,
  updateProject,
  updatePrompt,
} from "@/app/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { ProjectFields } from "@/components/project-fields";
import { button, buttonSecondary, Card, input, pct, usd } from "@/components/ui";
import { accuracyScore } from "@/lib/check/verdicts";
import { isActive, visibilityByProvider } from "@/lib/visibility";
import { listClaimGroups } from "@/server/claims";
import {
  costSummary,
  getProject,
  latestAnswerAt,
  listBatchesWithRuns,
  listPages,
  listPrompts,
} from "@/server/queries";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const projectId = Number((await params).id);
  const project = getProject(projectId);
  if (!project) notFound();

  const prompts = listPrompts(projectId);
  const batches = listBatchesWithRuns(projectId);
  const latest = batches[0];
  const allRuns = batches.flatMap((b) => b.runs);
  const visibility = visibilityByProvider(allRuns);
  const pageRows = listPages(projectId);
  const groups = listClaimGroups(projectId);
  const accuracy = accuracyScore(groups);
  const costs = costSummary(projectId);
  const newestAnswer = latestAnswerAt(projectId);

  const runsActive = latest ? isActive(latest.runs) : false;
  const corpusActive = project.corpusStatus === "discovering" || project.corpusStatus === "fetching";
  const claimsActive = project.claimsStatus === "running";
  const checkActive = project.checkStatus === "running";
  const anyActive = runsActive || corpusActive || claimsActive || checkActive;

  const answered = visibility.reduce((s, v) => s + v.answered, 0);
  const mentioned = visibility.reduce((s, v) => s + v.mentioned, 0);
  const claimsStale =
    project.claimsUpdatedAt && newestAnswer && newestAnswer > project.claimsUpdatedAt ? true : false;
  const brandPages = pageRows.filter((p) => p.kind === "brand" && p.status === "ok").length;
  const citedPages = pageRows.filter((p) => p.kind === "third_party" && p.status === "ok").length;

  return (
    <div className="space-y-6">
      <AutoRefresh active={anyActive} />
      <div>
        <h1 className="text-2xl font-semibold">{project.brand}</h1>
        <a href={project.website} target="_blank" rel="noreferrer" className="text-sm text-gray-500 hover:underline">
          {project.website}
        </a>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Visibility" value={answered ? pct(mentioned / answered) : "n/a"} sub="answers mentioning the brand, all models" />
        <Kpi
          label="Accuracy"
          value={pct(accuracy.score)}
          sub={accuracy.total ? `${accuracy.confirmed} of ${accuracy.total} claim mentions confirmed` : "run the fact check"}
        />
        <Kpi
          label="Claims"
          value={groups.length ? String(groups.length) : "n/a"}
          sub={groups.length ? `distinct claims, ${groups.reduce((s, g) => s + g.mentionCount, 0)} mentions` : "extract claims"}
        />
        <Kpi label="Spend" value={usd(costs.total)} sub="all answers and checks so far" />
      </div>

      <Card title="Pipeline">
        <ol className="divide-y">
          <Step
            n={1}
            title="Run prompts"
            status={
              runsActive
                ? "Running…"
                : latest
                  ? `Batch #${latest.id}: ${latest.runs.filter((r) => r.status === "success").length} of ${latest.runs.length} answers`
                  : `${prompts.length} prompts ready`
            }
            action={
              <form action={runAllPrompts.bind(null, projectId)}>
                <button className={button} disabled={prompts.length === 0 || runsActive}>
                  Run all prompts
                </button>
              </form>
            }
            link={latest && <Link href={`/projects/${projectId}/batches/${latest.id}`}>View answers</Link>}
          />
          <Step
            n={2}
            title="Build evidence corpus"
            status={
              corpusActive
                ? "Building…"
                : project.corpusStatus === "error"
                  ? `Failed: ${project.corpusError}`
                  : project.corpusStatus === "done"
                    ? `${brandPages} brand pages, ${citedPages} cited pages`
                    : "Not built"
            }
            error={project.corpusStatus === "error"}
            action={
              <form action={buildCorpus.bind(null, projectId)}>
                <button className={buttonSecondary} disabled={corpusActive || !latest}>
                  {pageRows.length ? "Rebuild" : "Build"}
                </button>
              </form>
            }
            link={pageRows.length > 0 && <Link href={`/projects/${projectId}/pages`}>View pages</Link>}
          />
          <Step
            n={3}
            title="Extract claims"
            status={
              claimsActive
                ? "Extracting…"
                : project.claimsStatus === "error"
                  ? `Failed: ${project.claimsError}`
                  : project.claimsStatus === "done"
                    ? `${project.claimsNote} · ${usd(project.claimsCostUsd)}${claimsStale ? " · newer answers exist, re-extract to include them" : ""}`
                    : "Not extracted"
            }
            error={project.claimsStatus === "error"}
            action={
              <form action={extractClaims.bind(null, projectId)}>
                <button className={buttonSecondary} disabled={claimsActive || !latest}>
                  {groups.length ? "Re-extract" : "Extract"}
                </button>
              </form>
            }
            link={groups.length > 0 && <Link href={`/projects/${projectId}/claims`}>View claims</Link>}
          />
          <Step
            n={4}
            title="Fact check"
            status={
              checkActive
                ? `Checking… ${groups.filter((g) => g.checkedAt).length} of ${groups.length}`
                : project.checkStatus === "error"
                  ? `Failed: ${project.checkError}`
                  : project.checkStatus === "done"
                    ? `${project.checkNote} · ${usd(project.checkCostUsd)} (${usd((project.checkCostUsd ?? 0) / Math.max(1, groups.length))} per claim)`
                    : groups.length && project.corpusStatus === "done"
                      ? "Not run for the current claims and corpus"
                      : "Needs claims and a corpus"
            }
            error={project.checkStatus === "error"}
            action={
              <form action={runFactCheck.bind(null, projectId)}>
                <button
                  className={buttonSecondary}
                  disabled={checkActive || claimsActive || corpusActive || groups.length === 0 || project.corpusStatus !== "done"}
                >
                  {project.checkStatus === "done" ? "Re-run" : "Run"}
                </button>
              </form>
            }
            link={project.checkStatus === "done" && <Link href={`/projects/${projectId}/claims`}>View results</Link>}
          />
        </ol>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Visibility per model" actions={<span className="text-xs text-gray-500">all runs</span>}>
          <VisibilityTable rows={visibility} />
        </Card>

        <Card title="Spend by step" actions={<span className="text-xs text-gray-500">all time</span>}>
          <table className="w-full text-sm">
            <tbody className="divide-y">
              <CostRow label="Answers (prompt runs)" value={costs.answers} sub={`${allRuns.length} runs`} />
              <CostRow label="Claim extraction" value={costs.byPurpose.get("extract_claims")?.total ?? 0} sub={`${costs.byPurpose.get("extract_claims")?.calls ?? 0} calls`} />
              <CostRow label="Claim grouping" value={costs.byPurpose.get("group_claims")?.total ?? 0} sub={`${costs.byPurpose.get("group_claims")?.calls ?? 0} calls`} />
              <CostRow label="Fact check (judge)" value={costs.byPurpose.get("judge_claim")?.total ?? 0} sub={`${costs.byPurpose.get("judge_claim")?.calls ?? 0} calls`} />
              <tr className="font-semibold">
                <td className="py-2">Total</td>
                <td />
                <td className="text-right">{usd(costs.total)}</td>
              </tr>
            </tbody>
          </table>
          <p className="mt-2 text-xs text-gray-500">Corpus building is plain HTTP and costs nothing. Prices are list prices.</p>
        </Card>
      </div>

      <Card title={`Prompts (${prompts.length})`}>
        {prompts.length === 0 && <p className="mb-3 text-sm text-gray-500">Add the questions a buyer would ask an AI assistant.</p>}
        <ul className="space-y-2">
          {prompts.map((p) => (
            <li key={p.id}>
              <form action={updatePrompt.bind(null, projectId, p.id)} className="flex gap-2">
                <input name="text" defaultValue={p.text} required className={input} />
                <button className={buttonSecondary}>Save</button>
                <button formAction={deletePrompt.bind(null, projectId, p.id)} className={buttonSecondary}>
                  Delete
                </button>
              </form>
            </li>
          ))}
        </ul>
        <form action={addPrompt.bind(null, projectId)} className="mt-4 flex gap-2">
          <input name="text" required className={input} placeholder="What's the best privacy-friendly analytics tool?" />
          <button className={button}>Add</button>
        </form>
      </Card>

      <Card title="Run history">
        {batches.length === 0 ? (
          <p className="text-sm text-gray-500">No runs yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead className="text-left text-gray-500">
              <tr>
                <th className="py-1">Batch</th>
                <th>Started</th>
                <th>Runs</th>
                <th>Visibility</th>
                <th>Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {batches.map((b) => {
                const vis = visibilityByProvider(b.runs);
                const failed = b.runs.filter((r) => r.status === "error").length;
                return (
                  <tr key={b.id}>
                    <td className="py-2">
                      <Link href={`/projects/${projectId}/batches/${b.id}`} className="font-medium hover:underline">
                        #{b.id}
                      </Link>
                    </td>
                    <td>{b.createdAt.toLocaleString()}</td>
                    <td>
                      {b.runs.length}
                      {isActive(b.runs) && <span className="ml-2 text-blue-700">running</span>}
                      {failed > 0 && <span className="ml-2 text-red-700">{failed} failed</span>}
                    </td>
                    <td>{vis.map((v) => `${v.provider} ${pct(v.visibility)}`).join(", ")}</td>
                    <td>{usd(vis.reduce((s, v) => s + v.costUsd, 0))}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card title="Project settings">
        <form action={updateProject.bind(null, projectId)} className="space-y-3">
          <ProjectFields project={project} />
          <button className={button}>Save</button>
        </form>
      </Card>
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-lg border bg-white p-4">
      <div className="text-sm text-gray-500">{label}</div>
      <div className="text-3xl font-semibold">{value}</div>
      <div className="text-xs text-gray-500">{sub}</div>
    </div>
  );
}

function Step({
  n,
  title,
  status,
  action,
  link,
  error,
}: {
  n: number;
  title: string;
  status: string;
  action: ReactNode;
  link?: ReactNode;
  error?: boolean;
}) {
  return (
    <li className="flex flex-wrap items-center gap-4 py-3">
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-900 text-sm font-medium text-white">{n}</span>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{title}</div>
        <div className={`text-sm ${error ? "text-red-700" : "text-gray-600"}`}>{status}</div>
      </div>
      {link && <span className="text-sm text-blue-700 hover:underline">{link}</span>}
      {action}
    </li>
  );
}

function CostRow({ label, value, sub }: { label: string; value: number; sub: string }) {
  return (
    <tr>
      <td className="py-2">{label}</td>
      <td className="text-xs text-gray-500">{sub}</td>
      <td className="text-right">{usd(value)}</td>
    </tr>
  );
}

function VisibilityTable({ rows }: { rows: ReturnType<typeof visibilityByProvider> }) {
  if (rows.length === 0) return <p className="text-sm text-gray-500">Run your prompts to see visibility.</p>;
  return (
    <table className="w-full text-sm">
      <thead className="text-left text-gray-500">
        <tr>
          <th className="py-1">Provider</th>
          <th>Model</th>
          <th>Visibility</th>
          <th>Mentioned / answered</th>
          <th>Failed</th>
        </tr>
      </thead>
      <tbody className="divide-y">
        {rows.map((v) => (
          <tr key={v.provider}>
            <td className="py-2 font-medium">{v.provider}</td>
            <td className="text-xs">{v.model}</td>
            <td className="text-lg font-semibold">{pct(v.visibility)}</td>
            <td>
              {v.mentioned} / {v.answered}
            </td>
            <td>{v.failed}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
