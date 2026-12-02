import Link from "next/link";
import { notFound } from "next/navigation";
import { markClaim } from "@/app/actions";
import { buttonSecondary, Card, usd } from "@/components/ui";
import { readAgainstMark } from "@/lib/check/verdicts";
import { OutcomeBadge, stanceBorder, VerdictBadge } from "@/components/verdict-badges";
import { getClaimGroupDetail, getProject, lastCheckCost } from "@/server/queries";

export const dynamic = "force-dynamic";

export default async function ClaimDetail({ params }: { params: Promise<{ id: string; groupId: string }> }) {
  const { id, groupId } = await params;
  const project = getProject(Number(id));
  const detail = getClaimGroupDetail(Number(groupId));
  if (!project || !detail || detail.group.projectId !== project.id) notFound();
  const { group, members, sources } = detail;

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/projects/${project.id}/claims`} className="text-sm text-gray-500 hover:underline">
          ← Claims
        </Link>
        <h1 className="text-2xl font-semibold">{group.canonical}</h1>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <OutcomeBadge outcome={group.outcome} lean={group.lean} />
          <span className="text-gray-600">
            Made in {group.mentionCount} answer{group.mentionCount === 1 ? "" : "s"}
          </span>
          <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-700">{group.category}</span>
          <code className="text-xs text-gray-500">{group.topicKey}</code>
          {lastCheckCost(group.id) != null && (
            <span className="text-xs text-gray-500">check cost {usd(lastCheckCost(group.id))}</span>
          )}
        </div>
        {group.checkNote && <p className="mt-2 text-sm text-gray-700">{group.checkNote}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-gray-500">Your mark:</span>
          {(["accurate", "inaccurate"] as const).map((m) => (
            <form key={m} action={markClaim.bind(null, project.id, group.id, group.userMark === m ? null : m)}>
              <button
                className={
                  group.userMark === m
                    ? `rounded px-3 py-1 text-sm font-medium text-white ${m === "accurate" ? "bg-green-700" : "bg-red-700"}`
                    : buttonSecondary
                }
                title={group.userMark === m ? "Click to clear" : undefined}
              >
                {m === "accurate" ? "Accurate" : "Inaccurate"}
              </button>
            </form>
          ))}
          {readAgainstMark(group.outcome, group.userMark) && (
            <span className="text-gray-700">{readAgainstMark(group.outcome, group.userMark)}</span>
          )}
        </div>
        {group.checkError && <p className="mt-2 text-sm text-red-700">Check failed: {group.checkError}</p>}
      </div>

      <Card title={`Evidence by source (${sources.length} pages searched)`}>
        {sources.length === 0 ? (
          <p className="text-sm text-gray-500">No page had sentences matching this claim.</p>
        ) : (
          <ul className="space-y-4">
            {sources.map(({ verdict, page, quotes }) => (
              <li key={page.id} className="text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <VerdictBadge verdict={verdict.verdict} />
                  <span className="text-xs text-gray-500">{page.kind === "brand" ? "Brand site" : "Third party"}</span>
                  {verdict.needsUpdate && (
                    <span className="rounded bg-red-600 px-2 py-0.5 text-xs font-medium text-white">Needs update</span>
                  )}
                  <Link href={`/projects/${project.id}/pages/${page.id}`} className="font-medium hover:underline">
                    {page.title || page.url}
                  </Link>
                </div>
                <div className="truncate text-xs text-gray-500">{page.url}</div>
                {quotes.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {quotes.map(({ evidence: e, idx }) => (
                      <li key={e.id} className={`border-l-4 pl-3 ${stanceBorder(e.stance)}`}>
                        <span className="mr-2 text-xs font-medium uppercase text-gray-500">{e.stance}</span>
                        <Link href={`/projects/${project.id}/pages/${page.id}#s${idx}`} className="hover:underline">
                          “{e.quote}”
                        </Link>
                        {e.stance === "related" && e.lean !== "neutral" && (
                          <span className="ml-2 text-xs text-gray-500">({e.lean.replace("_", " ")})</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-xs text-gray-500">
          Every quote is an exact substring of the page text, checked before it is stored.
        </p>
      </Card>

      <Card title={`Made in ${members.length} claim${members.length === 1 ? "" : "s"}`}>
        <ul className="space-y-2 text-sm">
          {members.map((m) => (
            <li key={m.claim.id} className="border-l-2 border-gray-200 pl-3">
              <div>{m.claim.text}</div>
              <div className="text-xs text-gray-500">
                {m.run.provider} ·{" "}
                <Link href={`/projects/${project.id}/batches/${m.run.batchId}`} className="hover:underline">
                  “{m.run.promptText}”
                </Link>
              </div>
              <blockquote className="mt-1 text-xs italic text-gray-600">“{m.claim.answerSpan}”</blockquote>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
