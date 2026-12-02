function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * True when any name appears in the text as a whole word, case-insensitive.
 * "Fathom" matches "Fathom's" and "fathom," but not "Fathoms".
 */
export function mentionsAny(text: string, names: string[]): boolean {
  const cleaned = names.map((n) => n.trim()).filter(Boolean);
  if (cleaned.length === 0) return false;
  // Letters/digits on either side mean we are inside a longer word.
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${cleaned.map(escapeRegex).join("|")})(?![\\p{L}\\p{N}])`,
    "iu",
  );
  return pattern.test(text);
}

/** "https://www.usefathom.com/pricing" -> "usefathom.com" */
export function hostnameOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Every name that counts as a brand mention: brand, aliases and the site's domain. */
export function brandNames(project: { brand: string; aliases: string[]; website: string }): string[] {
  const host = hostnameOf(project.website);
  return [project.brand, ...project.aliases, ...(host ? [host] : [])];
}

export function competitorsMentioned(text: string, competitors: string[]): string[] {
  return competitors.filter((c) => mentionsAny(text, [c]));
}
