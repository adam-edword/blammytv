/**
 * Every page of one of Trakt's lists (`/sync/watched/*`, `/sync/watchlist/*`).
 * Trakt's own notes (trakt-api discussions 775 and 681): a request with no
 * `page` and `limit` answers page 1 of 100, a `limit` is capped (250, and
 * lower for `extended=progress`), stop on an empty page, and an out-of-range
 * progress page has answered the same titles again instead of `[]`.
 *
 * So it asks `limit=100` a page at a time and stops at an empty page, or at a
 * page that adds no title it has not seen. Not at a short page: the server may
 * cap below what was asked. A page that fails fails the whole read (the caller
 * replaces a ledger from it, and a missing page would un-tick everything past
 * it), and so does a list still going after `MAX_PAGES`.
 */

import { traktJson } from "./client";

const LIMIT = 100;
export const MAX_PAGES = 100;

export interface Paged<T> {
  /** Every item, a title once (the first page that had it); null when any page failed. */
  items: T[] | null;
  /** The status that failed it. 0 when the list ran past `MAX_PAGES`. */
  status: number;
}

/** `keyOf` names an item's title: its own ids, so the same title on two pages is one. */
export async function readPages<T>(path: string, query: string, keyOf: (item: T) => string): Promise<Paged<T>> {
  const items: T[] = [];
  const seen = new Set<string>();
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await traktJson<T[]>("GET", `${path}?${query ? `${query}&` : ""}page=${page}&limit=${LIMIT}`);
    if (!Array.isArray(r.data)) return { items: null, status: r.status };
    let added = 0;
    for (const it of r.data) {
      const k = keyOf(it);
      if (seen.has(k)) continue;
      seen.add(k);
      items.push(it);
      added++;
    }
    if (!added) return { items, status: r.status };
  }
  return { items: null, status: 0 };
}

/** A title's key from its Trakt ids: the first one it has. */
export const titleKey = (ids: { trakt?: number; imdb?: string; tmdb?: number; tvdb?: number; slug?: string } | undefined): string =>
  String(ids?.trakt ?? ids?.imdb ?? ids?.tmdb ?? ids?.tvdb ?? ids?.slug ?? "?");
