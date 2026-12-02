/**
 * Lenient form for matching a model-copied span against the answer: ignores markdown
 * emphasis, curly vs straight quotes, dash variants, case and whitespace.
 */
export function looseForm(s: string): string {
  return s
    .replace(/[*_`]+/g, "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** True when the span appears in the answer, up to formatting differences. */
export function spanInAnswer(span: string, answer: string): boolean {
  const s = looseForm(span);
  return s.length > 0 && looseForm(answer).includes(s);
}
