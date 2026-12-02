import Link from "next/link";
import { notFound } from "next/navigation";
import { buildCorpus, retryPages } from "@/app/actions";
import { AutoRefresh } from "@/components/auto-refresh";
import { button, buttonSecondary, Card, StatusBadge } from "@/components/ui";
import { getProject, listPages, pagesNeedingUpdate } from "@/server/queries";

export const dynamic = "force-dynamic";

export default async function PagesPage({ params }: { params: Promise<{ id: string }> }) {
  const projectId = Number((await params).id);
  const project = getProject(projectId);
  if (!project) notFound();

  const rows = listPages(projectId);
  const flagged = pagesNeedingUpdate(projectId);
  const building = project.corpusStatus === "discovering" || project.corpusStatus === "fetching";
  const fetching = rows.some((p) => p.status === "pending" || p.status === "fetching");
  const failed = rows.filter((p) => p.status === "error").length;
  const brand = rows.filter((p) => p.kind === "brand");
  const thirdParty = rows.filter((p) => p.kind === "third_party");

  return (
    <div className="space-y-6">
      <AutoRefresh active={building || fetching} />
      <div>
        <Link href={`/projects/${projectId}`} className="text-sm text-gray-500 hover:underline">
          ← {project.brand}
        </Link>
        <h1 className="text-2xl font-semibold">Evidence corpus</h1>
        <p className="text-sm text-gray-500">
          Pages from {project.website} (ranked from its sitemap) plus pages cited by answers that mention the brand.
        </p>
      </div>

      <Card
        title={<CorpusStatusLine status={project.corpusStatus} error={project.corpusError} updatedAt={project.corpusUpdatedAt} />}
        actions={
          <div className="flex gap-2">
            {failed > 0 && !building && !fetching && (
              <form action={retryPages.bind(null, projectId)}>
                <button className={buttonSecondary}>Retry {failed} failed</button>
              </form>
            )}
            <form action={buildCorpus.bind(null, projectId)}>
              <button className={button} disabled={building}>
                {rows.length ? "Rebuild corpus" : "Build corpus"}
              </button>
            </form>
          </div>
        }
      >
        <p className="text-sm text-gray-600">
          {brand.length} brand pages, {thirdParty.length} cited third-party pages,{" "}
          {rows.reduce((s, p) => s + p.sentenceCount, 0)} sentences.
          {rows.length > 0 && " Rebuilding replaces all pages."}
        </p>
      </Card>

      <PageTable title="Brand pages" projectId={projectId} rows={brand} flagged={flagged} />
      <PageTable title="Cited third-party pages" projectId={projectId} rows={thirdParty} flagged={flagged} />
    </div>
  );
}

function CorpusStatusLine({ status, error, updatedAt }: { status: string; error: string | null; updatedAt: Date | null }) {
  const label: Record<string, string> = {
    idle: "Not built yet",
    discovering: "Discovering pages…",
    fetching: "Fetching pages…",
    done: `Built ${updatedAt?.toLocaleString() ?? ""}`,
    error: `Build failed: ${error ?? "unknown error"}`,
  };
  return <span className={status === "error" ? "text-red-700" : ""}>{label[status] ?? status}</span>;
}

function PageTable({
  title,
  projectId,
  rows,
  flagged,
}: {
  title: string;
  projectId: number;
  rows: ReturnType<typeof listPages>;
  flagged: ReturnType<typeof pagesNeedingUpdate>;
}) {
  if (rows.length === 0) return null;
  return (
    <Card title={`${title} (${rows.length})`}>
      <table className="w-full text-sm">
        <thead className="text-left text-gray-500">
          <tr>
            <th className="py-1">Page</th>
            <th>Found via</th>
            <th>Cited by</th>
            <th>Sentences</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((p) => (
            <tr key={p.id} className="align-top">
              <td className="max-w-xl py-2 pr-4">
                <Link href={`/projects/${projectId}/pages/${p.id}`} className="font-medium hover:underline">
                  {p.title || p.url}
                </Link>
                <div className="truncate text-xs text-gray-500">{p.url}</div>
                {p.error && <div className="text-xs text-amber-700">{p.error}</div>}
                {flagged.get(p.id)?.map((f) => (
                  <div key={f.groupId} className="mt-1 text-xs">
                    <span className="mr-1 rounded bg-red-600 px-1.5 py-0.5 font-medium text-white">Needs update</span>
                    on{" "}
                    <Link href={`/projects/${projectId}/claims/${f.groupId}`} className="text-red-700 hover:underline">
                      “{f.canonical}”
                    </Link>
                    {" "}(brand pages disagree; see the claim)
                  </div>
                ))}
              </td>
              <td>{p.source}</td>
              <td>{p.citedBy ? `${p.citedBy} answers` : "-"}</td>
              <td>{p.sentenceCount}</td>
              <td>
                <StatusBadge status={p.status === "ok" ? "success" : p.status === "fetching" ? "running" : p.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
