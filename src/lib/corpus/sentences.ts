export interface Sentence {
  idx: number;
  /** Offsets into the page text: text === pageText.slice(start, end). */
  start: number;
  end: number;
  text: string;
}

const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });

/**
 * Splits page text into sentences with exact offsets. Each line (a heading, list item,
 * table row or paragraph) is split on its own, so sentences never span blocks.
 */
export function splitSentences(pageText: string): Sentence[] {
  const out: Sentence[] = [];
  let lineStart = 0;

  for (const line of pageText.split("\n")) {
    for (const seg of segmenter.segment(line)) {
      const trimmed = seg.segment.trim();
      // Skip fragments with no letters or digits ("|", "·", "—").
      if (!/[\p{L}\p{N}]/u.test(trimmed)) continue;
      const start = lineStart + seg.index + seg.segment.indexOf(trimmed);
      out.push({ idx: out.length, start, end: start + trimmed.length, text: trimmed });
    }
    lineStart += line.length + 1; // + "\n"
  }
  return out;
}
