const USER_AGENT = "Mozilla/5.0 (compatible; MiniPromptwatch/0.1; evidence crawler)";
const MAX_BYTES = 3_000_000;

export interface FetchedDoc {
  finalUrl: string;
  status: number;
  contentType: string;
  body: string;
}

/** GET with timeout, redirects and a size cap. Throws on network errors only. */
export async function fetchDoc(url: string, timeoutMs = 15_000): Promise<FetchedDoc> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5" },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
  });
  const contentType = res.headers.get("content-type") ?? "";
  const length = Number(res.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) {
    await res.body?.cancel();
    throw new Error(`Too large (${length} bytes)`);
  }
  const body = await res.text();
  return { finalUrl: res.url || url, status: res.status, contentType, body: body.slice(0, MAX_BYTES) };
}
