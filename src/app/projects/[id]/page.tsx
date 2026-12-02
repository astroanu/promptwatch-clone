import Link from "next/link";
import { notFound } from "next/navigation";
import { addPrompt, deletePrompt, runAllPrompts, updateProject, updatePrompt } from "@/app/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { ProjectFields } from "@/components/project-fields";
import { button, buttonSecondary, Card, input, pct, usd } from "@/components/ui";
import { isActive, visibilityByProvider } from "@/lib/visibility";
import { getProject, listBatchesWithRuns, listPrompts } from "@/server/queries";

export const dynamic = "force-dynamic";

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const projectId = Number((await params).id);
  const project = getProject(projectId);
  if (!project) notFound();

  const prompts = listPrompts(projectId);
  const batches = listBatchesWithRuns(projectId);
  const latest = batches[0];
  const allRuns = batches.flatMap((b) => b.runs);

  return (
    <div className="space-y-6">
      <AutoRefresh active={latest ? isActive(latest.runs) : false} />
      <div>
        <h1 className="text-2xl font-semibold">{project.brand}</h1>
        <p className="text-sm text-gray-500">{project.website}</p>
      </div>

      <Card title="Visibility per model" actions={<span className="text-xs text-gray-500">all runs</span>}>
        <VisibilityTable runs={allRuns} />
      </Card>

      <Card
        title={`Prompts (${prompts.length})`}
        actions={
          <form action={runAllPrompts.bind(null, projectId)}>
            <button className={button} disabled={prompts.length === 0}>
              Run all prompts
            </button>
          </form>
        }
      >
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

      <Card
        title="Evidence corpus"
        actions={
          <Link href={`/projects/${projectId}/pages`} className={buttonSecondary}>
            View pages
          </Link>
        }
      >
        <p className="text-sm text-gray-600">
          {project.corpusStatus === "idle"
            ? "Not built yet. Build it after running prompts, so cited pages are included."
            : project.corpusStatus === "done"
              ? `Built ${project.corpusUpdatedAt?.toLocaleString() ?? ""}.`
              : project.corpusStatus === "error"
                ? `Build failed: ${project.corpusError}`
                : "Building…"}
        </p>
      </Card>

      <Card
        title="Claims"
        actions={
          <Link href={`/projects/${projectId}/claims`} className={buttonSecondary}>
            View claims
          </Link>
        }
      >
        <p className="text-sm text-gray-600">
          {project.claimsStatus === "done"
            ? `${project.claimsNote}.${project.checkStatus === "done" ? ` Fact check: ${project.checkNote}.` : ""}`
            : project.claimsStatus === "running"
              ? "Extracting…"
              : project.claimsStatus === "error"
                ? `Extraction failed: ${project.claimsError}`
                : "Not extracted yet."}
        </p>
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

function VisibilityTable({ runs }: { runs: Parameters<typeof visibilityByProvider>[0] }) {
  const rows = visibilityByProvider(runs);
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
            <td>{v.model}</td>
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
