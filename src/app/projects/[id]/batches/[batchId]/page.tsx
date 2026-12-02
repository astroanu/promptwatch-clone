import Link from "next/link";
import { notFound } from "next/navigation";
import { retryFailedRuns } from "@/app/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { buttonSecondary, Card, pct, StatusBadge, usd } from "@/components/ui";
import { isActive, visibilityByProvider } from "@/lib/visibility";
import { getBatch, getProject } from "@/server/queries";

export const dynamic = "force-dynamic";

export default async function BatchPage({ params }: { params: Promise<{ id: string; batchId: string }> }) {
  const { id, batchId } = await params;
  const project = getProject(Number(id));
  const batch = getBatch(Number(batchId));
  if (!project || !batch || batch.projectId !== project.id) notFound();

  const active = isActive(batch.runs);
  const failed = batch.runs.filter((r) => r.status === "error").length;
  const vis = visibilityByProvider(batch.runs);

  return (
    <div className="space-y-6">
      <AutoRefresh active={active} />
      <div>
        <Link href={`/projects/${project.id}`} className="text-sm text-gray-500 hover:underline">
          ← {project.brand}
        </Link>
        <h1 className="text-2xl font-semibold">
          Batch #{batch.id} {active && <span className="text-base font-normal text-blue-700">running…</span>}
        </h1>
        <p className="text-sm text-gray-500">{batch.createdAt.toLocaleString()}</p>
      </div>

      <Card
        title="Visibility in this batch"
        actions={
          failed > 0 && !active ? (
            <form action={retryFailedRuns.bind(null, project.id, batch.id)}>
              <button className={buttonSecondary}>Retry {failed} failed</button>
            </form>
          ) : null
        }
      >
        <div className="flex flex-wrap gap-8">
          {vis.map((v) => (
            <div key={v.provider}>
              <div className="text-sm text-gray-500">
                {v.provider} · {v.model}
              </div>
              <div className="text-2xl font-semibold">{pct(v.visibility)}</div>
              <div className="text-xs text-gray-500">
                {v.mentioned}/{v.answered} answers mention the brand · {usd(v.costUsd)}
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Answers">
        <ul className="divide-y">
          {batch.runs.map((r) => (
            <li key={r.id} className="py-3">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-3 text-sm">
                  <StatusBadge status={r.status} />
                  <span className="w-24 font-medium">{r.provider}</span>
                  <span className="flex-1">{r.promptText}</span>
                  {r.status === "success" && (
                    <>
                      <span className={r.brandMentioned ? "text-green-700" : "text-gray-400"}>
                        {r.brandMentioned ? "mentioned" : "not mentioned"}
                      </span>
                      <span className="text-gray-500">{r.citations.length} citations</span>
                      <span className="text-gray-500">{usd(r.costUsd)}</span>
                    </>
                  )}
                </summary>
                <div className="mt-3 space-y-3 pl-4 text-sm">
                  <div className="text-xs text-gray-500">
                    {r.model} · {r.finishedAt?.toLocaleString() ?? "not finished"}
                    {r.latencyMs != null && ` · ${(r.latencyMs / 1000).toFixed(1)}s`}
                    {r.inputTokens != null && ` · ${r.inputTokens} in / ${r.outputTokens} out tokens`}
                  </div>
                  {r.error && <p className="text-red-700">{r.error}</p>}
                  {r.answer && <pre className="whitespace-pre-wrap font-sans">{r.answer}</pre>}
                  {r.competitorsMentioned.length > 0 && (
                    <p>
                      <span className="text-gray-500">Competitors mentioned:</span> {r.competitorsMentioned.join(", ")}
                    </p>
                  )}
                  {r.citations.length > 0 && (
                    <ol className="list-decimal pl-5 text-xs">
                      {r.citations.map((u) => (
                        <li key={u}>
                          <a href={u} target="_blank" rel="noreferrer" className="text-blue-700 hover:underline">
                            {u}
                          </a>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
