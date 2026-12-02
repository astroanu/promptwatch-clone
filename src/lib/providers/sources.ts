import type { generateText } from "ai";

type Source = Awaited<ReturnType<typeof generateText>>["sources"][number];

/** Unique URLs from AI SDK sources, in order. Document sources are ignored. */
export function urlSources(sources: Source[]): string[] {
  return [...new Set(sources.flatMap((s) => (s.sourceType === "url" ? [s.url] : [])))];
}
