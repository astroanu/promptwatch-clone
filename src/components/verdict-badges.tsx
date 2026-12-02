import type { Outcome, OutcomeLean, SourceVerdict, Stance } from "@/lib/check/verdicts";

const outcomeStyle: Record<Outcome, string> = {
  confirmed: "bg-green-100 text-green-800",
  conflicting: "bg-red-100 text-red-800",
  inconclusive: "bg-gray-100 text-gray-700",
};

export function OutcomeBadge({ outcome, lean }: { outcome: Outcome | null; lean?: OutcomeLean }) {
  if (!outcome) return <span className="rounded bg-gray-50 px-2 py-0.5 text-xs text-gray-400">not checked</span>;
  const label = outcome[0].toUpperCase() + outcome.slice(1);
  return (
    <span className={`rounded px-2 py-0.5 text-xs font-medium ${outcomeStyle[outcome]}`}>
      {label}
      {lean && <span className="font-normal"> · {lean === "leans_confirmed" ? "leans confirmed" : "leans conflicting"}</span>}
    </span>
  );
}

const verdictLabel: Record<SourceVerdict, [string, string]> = {
  supports: ["Supports", "bg-green-100 text-green-800"],
  contradicts: ["Contradicts", "bg-red-100 text-red-800"],
  mixed: ["Mixed", "bg-amber-100 text-amber-800"],
  nothing_relevant: ["Nothing relevant", "bg-gray-100 text-gray-600"],
};

export function VerdictBadge({ verdict }: { verdict: SourceVerdict }) {
  const [label, cls] = verdictLabel[verdict];
  return <span className={`rounded px-2 py-0.5 text-xs font-medium ${cls}`}>{label}</span>;
}

const stanceStyle: Record<Stance, string> = {
  supports: "border-green-500",
  contradicts: "border-red-500",
  related: "border-gray-300",
};

export function stanceBorder(stance: Stance): string {
  return stanceStyle[stance];
}
