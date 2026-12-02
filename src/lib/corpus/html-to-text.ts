import * as cheerio from "cheerio";

// Never content: scripts, styles, media, forms, and site chrome repeated on every page.
// Buttons and [hidden] are kept: pricing tiers often live in plan-picker buttons and
// "show more" sections that are collapsed but still published on the page.
const REMOVE = [
  "script",
  "style",
  "noscript",
  "template",
  "svg",
  "canvas",
  "iframe",
  "object",
  "form",
  "nav",
  "header",
  "footer",
  "aside",
  "[role=navigation]",
  "[role=banner]",
  "[role=contentinfo]",
  "[aria-hidden=true]",
].join(",");

// Elements that end a line of text. Everything else is inline.
const BLOCK = [
  "address", "article", "blockquote", "button", "dd", "details", "div", "dl", "dt", "figcaption", "figure",
  "h1", "h2", "h3", "h4", "h5", "h6", "hr", "li", "main", "ol", "p", "pre", "section", "summary",
  "table", "tbody", "thead", "tfoot", "tr", "ul",
].join(",");

export interface ExtractedPage {
  title: string;
  /** One block per line, whitespace collapsed. Quotes are verified against this exact string. */
  text: string;
}

export function htmlToText(html: string): ExtractedPage {
  const $ = cheerio.load(html);
  const title = $("title").first().text().replace(/\s+/g, " ").trim();

  $(REMOVE).remove();
  // Prefer the main content area when the page marks one.
  const root = $("main").length ? $("main").first() : $("body");

  root.find("br").replaceWith("\n");
  root.find("td, th").after(" ");
  root.find(BLOCK).after("\n").before("\n");

  const lines: string[] = [];
  for (const raw of root.text().split("\n")) {
    const line = raw.replace(/\s+/g, " ").trim();
    // Drop empty lines and immediate repeats (e.g. duplicated mobile/desktop markup).
    if (line && line !== lines[lines.length - 1]) lines.push(line);
  }

  return { title, text: lines.join("\n") };
}
