import Link from "next/link";
import { notFound } from "next/navigation";
import { Card } from "@/components/ui";
import { getPageWithSentences, getProject } from "@/server/queries";

export const dynamic = "force-dynamic";

export default async function PageDetail({ params }: { params: Promise<{ id: string; pageId: string }> }) {
  const { id, pageId } = await params;
  const project = getProject(Number(id));
  const page = getPageWithSentences(Number(pageId));
  if (!project || !page || page.projectId !== project.id) notFound();

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/projects/${project.id}/pages`} className="text-sm text-gray-500 hover:underline">
          ← Evidence corpus
        </Link>
        <h1 className="text-2xl font-semibold">{page.title || page.url}</h1>
        <a href={page.finalUrl ?? page.url} target="_blank" rel="noreferrer" className="text-sm text-blue-700 hover:underline">
          {page.finalUrl ?? page.url}
        </a>
        <p className="text-xs text-gray-500">
          {page.kind === "brand" ? "Brand page" : "Third-party page"} · found via {page.source}
          {page.httpStatus != null && ` · HTTP ${page.httpStatus}`}
          {page.fetchedAt && ` · fetched ${page.fetchedAt.toLocaleString()}`}
        </p>
        {page.error && <p className="mt-1 text-sm text-amber-700">{page.error}</p>}
      </div>

      <Card title={`Sentences (${page.sentences.length})`}>
        {page.sentences.length === 0 ? (
          <p className="text-sm text-gray-500">No text extracted.</p>
        ) : (
          <ol className="space-y-1 text-sm">
            {page.sentences.map((s) => (
              <li key={s.id} id={`s${s.idx}`} className="flex scroll-mt-20 gap-3 target:bg-yellow-100">
                <span className="w-12 shrink-0 text-right font-mono text-xs text-gray-400">s{s.idx}</span>
                <span>{s.text}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </div>
  );
}
