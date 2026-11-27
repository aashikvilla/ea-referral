import {
  normalizeCanonicalJobId,
  validateEaJobUrl,
} from "@/lib/domain/validation";

export type EaListingAvailabilityStatus = "open" | "closed" | "unknown";

export type EaListingAvailabilityReason =
  "active_listing" | "listing_not_found" | "unverifiable";

export type EaJobListing = {
  canonicalJobId: string;
  title: string;
  team: string;
  location: string;
  locations: string[];
  employmentType: string;
  officialUrl: string;
  description: string;
};

export type EaListingAvailability = {
  canonicalJobId: string;
  status: EaListingAvailabilityStatus;
  checkedAt: string;
  source: "official" | "unknown";
  reason: EaListingAvailabilityReason;
  listing: EaJobListing | null;
};

type CheckOptions = {
  fetcher?: typeof fetch;
  now?: Date;
  timeoutMs?: number;
};

const EA_ORIGIN = "https://jobs.ea.com";
const SEARCH_URL = new URL("/en_US/careers/SearchJobs", EA_ORIGIN);
const MAX_HTML_BYTES = 1_048_576;
const MAX_REDIRECTS = 3;
const REQUEST_TIMEOUT_MS = 12_000;
const CANONICAL_JOB_ID = /^EA:(\d{1,32})$/;

function result(
  canonicalJobId: string,
  checkedAt: string,
  status: EaListingAvailabilityStatus,
  source: EaListingAvailability["source"],
  reason: EaListingAvailabilityReason,
  listing: EaJobListing | null = null,
): EaListingAvailability {
  return { canonicalJobId, checkedAt, status, source, reason, listing };
}

function isSafeOfficialUrl(url: URL): boolean {
  return (
    url.protocol === "https:" &&
    url.hostname === "jobs.ea.com" &&
    (!url.port || url.port === "443") &&
    !url.username &&
    !url.password &&
    !url.hash &&
    url.href.length <= 2048
  );
}

function normalizedDetailUrl(
  value: string,
  canonicalJobId: string,
): string | null {
  if (value.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(value, EA_ORIGIN);
  } catch {
    return null;
  }
  if (
    !isSafeOfficialUrl(url) ||
    !validateEaJobUrl(url.href) ||
    normalizeCanonicalJobId(url.href) !== canonicalJobId
  )
    return null;
  return `${url.origin}${url.pathname}`;
}

async function discardResponseBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // A body that cannot be discarded is not safe to follow.
  }
}

async function readBoundedHtml(response: Response): Promise<string | null> {
  const lengthHeader = response.headers.get("content-length");
  if (lengthHeader !== null) {
    const length = Number(lengthHeader);
    if (
      !Number.isSafeInteger(length) ||
      length < 0 ||
      length > MAX_HTML_BYTES
    ) {
      await discardResponseBody(response);
      return null;
    }
  }

  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_HTML_BYTES) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8").decode(bytes);
}

async function fetchOfficialHtml(
  inputUrl: URL,
  init: RequestInit,
  fetcher: typeof fetch,
  signal: AbortSignal,
  allowSearchRedirect: boolean,
): Promise<{ response: Response; html: string } | null> {
  let url = inputUrl;
  let method = init.method ?? "GET";
  let body = init.body;

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount++) {
    if (!isSafeOfficialUrl(url)) return null;
    const response = await fetcher(url, {
      ...init,
      method,
      body,
      redirect: "manual",
      signal,
      cache: "no-store",
    });

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await discardResponseBody(response);
      if (redirectCount === MAX_REDIRECTS) return null;
      const location = response.headers.get("location");
      if (!location || location.length > 2048) return null;
      let nextUrl: URL;
      try {
        nextUrl = new URL(location, url);
      } catch {
        return null;
      }
      if (!isSafeOfficialUrl(nextUrl)) return null;
      const isSearchRedirect =
        allowSearchRedirect &&
        nextUrl.pathname.startsWith("/en_US/careers/SearchJobs");
      const isDetailRedirect =
        url.pathname.includes("/JobDetail/") &&
        nextUrl.pathname.includes("/JobDetail/");
      if (!isSearchRedirect && !isDetailRedirect) return null;
      if (
        response.status === 303 ||
        response.status === 301 ||
        response.status === 302
      ) {
        method = "GET";
        body = undefined;
      }
      url = nextUrl;
      continue;
    }

    if (!response.ok) {
      await discardResponseBody(response);
      return null;
    }
    const contentType = response.headers
      .get("content-type")
      ?.split(";")[0]
      ?.trim()
      .toLowerCase();
    if (
      contentType !== "text/html" &&
      contentType !== "application/xhtml+xml"
    ) {
      await discardResponseBody(response);
      return null;
    }
    const html = await readBoundedHtml(response);
    return html === null ? null : { response, html };
  }
  return null;
}

function decodeHtml(value: string): string {
  const named: Record<string, string> = {
    amp: "&",
    apos: "'",
    bullet: "•",
    copy: "©",
    gt: ">",
    hellip: "…",
    ldquo: "“",
    lsquo: "‘",
    lt: "<",
    mdash: "—",
    nbsp: " ",
    ndash: "–",
    quot: '"',
    rdquo: "”",
    rsquo: "’",
    trade: "™",
  };
  return value.replace(
    /&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi,
    (entity, key: string) => {
      if (key[0] === "#") {
        const hex = key[1]?.toLowerCase() === "x";
        const point = Number.parseInt(key.slice(hex ? 2 : 1), hex ? 16 : 10);
        if (Number.isInteger(point) && point > 0 && point <= 0x10ffff) {
          try {
            return String.fromCodePoint(point);
          } catch {
            return entity;
          }
        }
        return entity;
      }
      return named[key.toLowerCase()] ?? entity;
    },
  );
}

function htmlText(value: string): string {
  return decodeHtml(
    value
      .replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
      .replace(/<\/(p|li|div|br|h[1-6]|article|section)\s*>/gi, "\n")
      .replace(/<[^>]*>/g, " "),
  )
    .replace(/[\t\f\v ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

function attr(html: string, name: string): string | null {
  const match = new RegExp(
    `\\b${name}\\s*=\\s*(["'])([\\s\\S]*?)\\1`,
    "i",
  ).exec(html);
  return match ? decodeHtml(match[2] ?? "") : null;
}

function classText(html: string, className: string): string {
  const escaped = className.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(
    `<[^>]+class=(['"])[^'"]*\\b${escaped}\\b[^'"]*\\1[^>]*>([\\s\\S]*?)<\\/[^>]+>`,
    "i",
  ).exec(html);
  return match ? htmlText(match[2] ?? "") : "";
}

type SearchResult = {
  canonicalJobId: string;
  title: string;
  location: string;
  employmentType: string;
  team: string;
  officialUrl: string;
};

function searchResult(
  html: string,
  canonicalJobId: string,
): SearchResult | null {
  const articles = html.match(
    /<article\b[^>]*class=["'][^"']*\barticle--result\b[^"']*["'][^>]*>[\s\S]*?<\/article\s*>/gi,
  );
  if (!articles) return null;
  const id = CANONICAL_JOB_ID.exec(canonicalJobId)?.[1];
  if (!id) return null;

  const matches: SearchResult[] = [];
  for (const article of articles) {
    const links =
      article.match(/<a\b[^>]*href=["'][^"']*["'][^>]*>[\s\S]*?<\/a\s*>/gi) ??
      [];
    const detailLink = links
      .map((link) => ({
        link,
        href: attr(link, "href"),
      }))
      .find(({ href }) => {
        if (!href) return false;
        const safe = normalizedDetailUrl(href, canonicalJobId);
        return safe !== null && new URL(safe).pathname.endsWith(`/${id}`);
      });
    if (!detailLink?.href) continue;

    const officialUrl = normalizedDetailUrl(detailLink.href, canonicalJobId);
    const title = htmlText(
      detailLink.link.replace(/^<a\b[^>]*>/i, "").replace(/<\/a\s*>$/i, ""),
    );
    const roleId = classText(article, "list-item-id");
    if (!officialUrl || !title || !roleId.includes(id)) continue;
    matches.push({
      canonicalJobId,
      title,
      location: classText(article, "list-item-location"),
      employmentType: classText(article, "list-item-workerType"),
      team: classText(article, "list-item-department"),
      officialUrl,
    });
  }
  return matches.length === 1 ? (matches[0] ?? null) : null;
}

function hasExplicitZeroResults(html: string): boolean {
  const zeroResultLabel =
    /aria-label=["']0\s+results["']/i.test(html) ||
    /\b0\s*[-–]\s*0\s+of\s+0\s+results\b/i.test(html);
  const noResultsMessage = /\bno (?:jobs|results|matches) found\b/i.test(
    htmlText(html),
  );
  return zeroResultLabel && noResultsMessage;
}

function fieldValue(html: string, label: string): string {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const expression = new RegExp(
    `<div\\b[^>]*class=["'][^"']*article__content__view__field__label[^"']*["'][^>]*>\\s*${escaped}\\s*<\\/div>\\s*<div\\b[^>]*class=["'][^"']*article__content__view__field__value[^"']*["'][^>]*>([\\s\\S]*?)<\\/div>`,
    "i",
  );
  const match = expression.exec(html);
  return match ? htmlText(match[1] ?? "") : "";
}

function locationsFromDetail(html: string, fallback: string): string[] {
  const expression =
    /<div\b[^>]*class=["'][^"']*\bfield--locations\b[^"']*["'][^>]*>([\s\S]*?)<\/div\s*>/gi;
  const fields = [...html.matchAll(expression)].map((match) =>
    htmlText(match[1] ?? "").replace(/^Locations\s*:?\s*/i, ""),
  );
  const values = fields.flatMap((value) => value.split(/\n+/)).filter(Boolean);
  return [
    ...new Set(values.length ? values : fallback ? [fallback] : []),
  ].slice(0, 20);
}

function detailListing(
  html: string,
  search: SearchResult,
  canonicalJobId: string,
): EaJobListing | null {
  const id = CANONICAL_JOB_ID.exec(canonicalJobId)?.[1];
  const roleId = fieldValue(html, "Role ID");
  const titleMeta = /<meta\b[^>]*property=["']og:title["'][^>]*>/i.exec(
    html,
  )?.[0];
  const pageTitle = titleMeta ? attr(titleMeta, "content") : null;
  const canonicalMeta = /<meta\b[^>]*property=["']og:url["'][^>]*>/i.exec(
    html,
  )?.[0];
  const pageUrl = canonicalMeta ? attr(canonicalMeta, "content") : null;
  const normalizedPageUrl = pageUrl
    ? normalizedDetailUrl(pageUrl, canonicalJobId)
    : null;
  if (
    !id ||
    roleId !== id ||
    pageTitle?.trim() !== search.title ||
    normalizedPageUrl !== search.officialUrl
  )
    return null;

  const articles = html.match(
    /<article\b[^>]*class=["'][^"']*\barticle--details\b[^"']*["'][^>]*>[\s\S]*?<\/article\s*>/gi,
  );
  if (!articles?.length) return null;
  const description = articles.map(htmlText).join("\n").slice(0, 50_000);
  if (!description || !description.includes(search.title)) return null;

  const locations = locationsFromDetail(html, search.location);
  if (locations.length === 0) return null;
  return {
    canonicalJobId,
    title: search.title,
    team: fieldValue(html, "Studio/Department") || search.team,
    location: locations.join(" · "),
    locations,
    employmentType: fieldValue(html, "Worker Type") || search.employmentType,
    officialUrl: search.officialUrl,
    description,
  };
}

/**
 * Checks EA's live public search results for an exact job ID, then retrieves
 * that result's official detail page. No cached or owner-entered availability
 * can make a listing open. A search result without a matching detail page is
 * unknown; a confirmed zero-result search is not listed/open.
 */
export async function checkEaListingAvailability(
  canonicalJobId: string,
  options: CheckOptions = {},
): Promise<EaListingAvailability> {
  const now = options.now ?? new Date();
  const checkedAt = now.toISOString();
  if (!CANONICAL_JOB_ID.test(canonicalJobId))
    return result(
      canonicalJobId,
      checkedAt,
      "unknown",
      "unknown",
      "unverifiable",
    );

  const fetcher = options.fetcher ?? fetch;
  const signal = AbortSignal.timeout(options.timeoutMs ?? REQUEST_TIMEOUT_MS);
  try {
    const id = CANONICAL_JOB_ID.exec(canonicalJobId)?.[1];
    if (!id)
      return result(
        canonicalJobId,
        checkedAt,
        "unknown",
        "unknown",
        "unverifiable",
      );

    const form = new URLSearchParams({
      search: id,
      listFilterMode: "true",
      jobSort: "",
      jobSortDirection: "",
      action: "search",
    });
    const searchPage = await fetchOfficialHtml(
      SEARCH_URL,
      {
        method: "POST",
        headers: {
          Accept: "text/html,application/xhtml+xml;q=0.9",
          "Content-Type": "application/x-www-form-urlencoded",
          "User-Agent": "EA-Referral-Assistant/1.0",
        },
        body: form,
      },
      fetcher,
      signal,
      true,
    );
    if (!searchPage)
      return result(
        canonicalJobId,
        checkedAt,
        "unknown",
        "unknown",
        "unverifiable",
      );

    const searchResultForId = searchResult(searchPage.html, canonicalJobId);
    if (!searchResultForId) {
      if (hasExplicitZeroResults(searchPage.html))
        return result(
          canonicalJobId,
          checkedAt,
          "closed",
          "official",
          "listing_not_found",
        );
      return result(
        canonicalJobId,
        checkedAt,
        "unknown",
        "unknown",
        "unverifiable",
      );
    }

    const detailUrl = new URL(searchResultForId.officialUrl);
    const detailPage = await fetchOfficialHtml(
      detailUrl,
      {
        method: "GET",
        headers: {
          Accept: "text/html,application/xhtml+xml;q=0.9",
          "User-Agent": "EA-Referral-Assistant/1.0",
        },
      },
      fetcher,
      signal,
      false,
    );
    if (!detailPage)
      return result(
        canonicalJobId,
        checkedAt,
        "unknown",
        "unknown",
        "unverifiable",
      );

    const listing = detailListing(
      detailPage.html,
      searchResultForId,
      canonicalJobId,
    );
    if (!listing)
      return result(
        canonicalJobId,
        checkedAt,
        "unknown",
        "unknown",
        "unverifiable",
      );

    return result(
      canonicalJobId,
      checkedAt,
      "open",
      "official",
      "active_listing",
      listing,
    );
  } catch {
    return result(
      canonicalJobId,
      checkedAt,
      "unknown",
      "unknown",
      "unverifiable",
    );
  }
}
