import { aioCatalog, aioManifest, aioMeta } from "../../data/aio";
import { fetchCatalog, type CatalogDef } from "../../data/stremio";
import { load, save } from "../../lib/storage";
import { broaden, rank } from "./match";
import { loadAioConn, type AioConn } from "../aiojf/conn";
import { fetchJfPage, loadJfDiscover, peekJfVod, searchJf } from "../jellyfin/vod";
import { loadJfConn } from "../jellyfin/store";
import { metaPreviewToVod } from "../stream/mapper";
import type { VodFrom, VodItem } from "../stream/model";
import { peekVod } from "../stream/source";
import { eligiblePlaylists } from "../xtvod/store";
import { loadXtDiscover, searchXt, xtDiscoverKey, xtPage } from "../xtvod/vod";

/**
 * Discover's data seam: one primary browseable catalog per content type
 * (the grid's feeds), the union of their declared genres (the rail), and
 * skip-paginated fetches that compose with a genre filter — all riding
 * the same Stremio catalog plumbing the Stream tab uses.
 */

export interface DiscoverCatalog {
  type: "movie" | "series";
  id: string;
  /** Set for a library of your own Jellyfin (plan 027, paged from the server) or
   * of an Xtream playlist (plan 028, paged from the library in memory): not the
   * addon, and what it yields is marked the same way. */
  from?: VodFrom;
  /** The catalog declares a genre extra at all (options or not). */
  genreCapable: boolean;
  /** The catalog's declared genre OPTIONS, verbatim (opaque strings).
   * Empty with genreCapable=true means "takes a genre, enumerates
   * nothing" — such catalogs serve ANY genre filter. */
  genres: string[];
}

export interface DiscoverConfig {
  /** Where the user's AIOStreams is read from: its manifest, or the sign-in.
   * Null when only a Jellyfin is signed in. */
  conn: AioConn | null;
  catalogs: DiscoverCatalog[];
  /** Rail order: movie catalog's genres first, series-only ones appended. */
  genres: string[];
  /** Catalogs declaring a `search` extra (search-only ones included —
   * they're excluded from browse but are exactly what search wants). */
  searchCatalogs: DiscoverCatalog[];
  /** The Xtream libraries these catalogs were made from (`xtDiscoverKey`), so a
   * screen can tell whether they moved. Empty with none. */
  xtKey: string;
}

/** Browseable = fetchable unfiltered: no required extra (search etc.) —
 * the same predicate the Stream tab's rows use. */
const browseable = (cat: CatalogDef): boolean =>
  (cat.extra ?? []).every((e) => !e.isRequired);

const genreOptions = (cat: CatalogDef): string[] =>
  (cat.extra ?? []).find((e) => e.name === "genre")?.options ?? [];

/** EVERY browseable movie/series catalog, manifest order. The rail's
 * genres union across all of them, and each genre's art pulls from a
 * random catalog that declares it — anchoring anything to just the
 * FIRST catalog made an anime-first manifest paint an all-anime
 * Discover. Exported for tests. */
export function pickCatalogs(catalogs: CatalogDef[]): DiscoverCatalog[] {
  return catalogs
    .filter(
      (c): c is CatalogDef & { type: "movie" | "series" } =>
        (c.type === "movie" || c.type === "series") && browseable(c),
    )
    .map((c) => ({
      type: c.type,
      id: c.id,
      genreCapable: (c.extra ?? []).some((e) => e.name === "genre"),
      genres: genreOptions(c),
    }));
}

/** Search pool: every movie/series catalog declaring a `search` extra,
 * whether required (search-only catalogs) or optional (Cinemeta-style
 * top catalogs are browseable AND searchable). Exported for tests. */
export function pickSearchCatalogs(catalogs: CatalogDef[]): DiscoverCatalog[] {
  return catalogs
    .filter(
      (c): c is CatalogDef & { type: "movie" | "series" } =>
        (c.type === "movie" || c.type === "series") &&
        (c.extra ?? []).some((e) => e.name === "search"),
    )
    .map((c) => ({
      type: c.type,
      id: c.id,
      genreCapable: false,
      genres: [],
    }));
}

/** The grid's feeds: EVERY catalog matching the type filter that can
 * serve the current genre — the grid is a conglomerate of all the
 * user's lists (round-robin interleaved, each with its own cursor),
 * not the first catalog wearing filters. Exported for tests. */
export function gridCatalogs(
  catalogs: DiscoverCatalog[],
  filter: "all" | "movie" | "series",
  genre: string | null,
): DiscoverCatalog[] {
  return catalogs.filter(
    (c) => (filter === "all" || c.type === filter) && servesGenre(c, genre),
  );
}

/** Order-preserving, case-insensitive union of the catalogs' genres. */
export function unionGenres(catalogs: DiscoverCatalog[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const cat of catalogs)
    for (const g of cat.genres) {
      const k = g.trim().toLowerCase();
      if (!k || seen.has(k)) continue;
      seen.add(k);
      out.push(g.trim());
    }
  return out;
}

/** What names the sources Discover reads, for a snapshot of it to be matched
 * against: the addon's connection, the Jellyfin sign-in and the Xtream libraries
 * that are on, no secret in any. The libraries come last and only when there are
 * some, so a key without them is what it always was. Empty when none is set. */
export function discoverKey(): string {
  const aio = loadAioConn()?.key ?? "";
  const jf = loadJfConn()?.key ?? "";
  const xt = xtDiscoverKey();
  return aio || jf || xt ? `${aio}|${jf}${xt ? `|${xt}` : ""}` : "";
}

/** One card's identity in a list. The same title from the addon and from your
 * Jellyfin shares an id and is two cards on purpose (which one is meant
 * travels with it), so the id alone would hide one of them. */
export const itemKey = (i: Pick<VodItem, "id" | "from">): string => `${i.from ?? ""}|${i.id}`;

type Read<T> = { ok: T } | { err: unknown };
const attempt = <T,>(f: () => Promise<T>): Promise<Read<T>> =>
  f().then(
    (ok) => ({ ok }),
    (err: unknown) => ({ err }),
  );

/**
 * Discover's catalogs: the addon's manifest, your Jellyfin's libraries and your
 * Xtream playlists' movies and shows, whichever of them are signed in or on
 * (plan 027, D1 and plan 028: side by side, never merged). All are read at once
 * and each is best-effort while the others work, as Stream's rows are; only
 * when none gives a catalog does this throw, with the first thing that went
 * wrong. A playlist that gives none is not a thing that went wrong (most are
 * live TV only), so with nothing else it is "no addon configured", the screen's
 * Nothing to Discover Yet.
 */
export async function loadDiscover(): Promise<DiscoverConfig> {
  const conn = loadAioConn();
  const jfConn = loadJfConn();
  const xtOn = eligiblePlaylists().length > 0;
  // Whatever a search answered under another sign-in is not this one's.
  clearSearchCache();
  if (!conn && !jfConn && !xtOn) {
    jfArt.clear();
    throw new Error("no addon configured");
  }
  if (!jfConn) jfArt.clear();
  const [manifest, jf, xt] = await Promise.all([
    conn ? attempt(() => aioManifest(conn)) : null,
    jfConn ? attempt(loadJfDiscover) : null,
    // Waited for only when nothing else can fill Discover meanwhile.
    xtOn ? loadXtDiscover(!conn && !jfConn) : null,
  ]);

  const aioCats = manifest && "ok" in manifest ? pickCatalogs(manifest.ok.catalogs ?? []) : [];
  const searchCatalogs = manifest && "ok" in manifest ? pickSearchCatalogs(manifest.ok.catalogs ?? []) : [];
  const jfRead = jf && "ok" in jf ? jf.ok : null;
  const jfCats: DiscoverCatalog[] = (jfRead?.catalogs ?? []).map((c) => ({
    type: c.type,
    id: c.id,
    from: "jf",
    // The server filters on any genre by name, so it takes any (see
    // `servesGenre`): the rail's genres are the addon's and what Jellyfin's
    // titles carry.
    genreCapable: true,
    genres: [],
  }));
  // A playlist's movie list carries no genres, so its feeds take none: they stay
  // out of every genre grid and the genre art (`servesGenre`), and add nothing to
  // the rail.
  const xtCats: DiscoverCatalog[] = (xt ?? []).map((c) => ({
    type: c.type,
    id: c.id,
    from: "xt",
    genreCapable: false,
    genres: [],
  }));
  const catalogs = [...aioCats, ...jfCats, ...xtCats];
  if (catalogs.length === 0) {
    const failed = [manifest, jf].find((r): r is { err: unknown } => !!r && "err" in r);
    if (failed) throw failed.err;
    if (!conn && !jfConn) throw new Error("no addon configured");
    throw new Error(
      conn
        ? "the addon declares no browseable catalogs"
        : "your Jellyfin has no movie or show libraries",
    );
  }
  if (manifest && "err" in manifest) console.warn(`[discover] the addon could not be read: ${String(manifest.err)}`);
  if (jf && "err" in jf) console.warn(`[discover] your Jellyfin could not be read: ${String(jf.err)}`);

  // Search asks each Jellyfin type it has a library for, across all of them,
  // and each Xtream type across every playlist's (in memory: no call).
  for (const type of ["movie", "series"] as const)
    if (jfCats.some((c) => c.type === type))
      searchCatalogs.push({ type, id: `jf.search.${type}`, from: "jf", genreCapable: false, genres: [] });
  for (const type of ["movie", "series"] as const)
    if (xtCats.some((c) => c.type === type))
      searchCatalogs.push({ type, id: `xt.search.${type}`, from: "xt", genreCapable: false, genres: [] });

  // Diagnostic (ids/names only — never the manifest URL): which catalogs
  // exist and how each declares genres, for by-hand reports like "the
  // rail is all X" — the answer is usually in this shape.
  console.info(
    `[discover] ${searchCatalogs.length} search catalogs; ${catalogs.length} browseable catalogs: ` +
      catalogs
        .map(
          (c) =>
            `${c.from === "jf" ? "jellyfin " : c.from === "xt" ? "playlist " : ""}${c.id}(${c.type}): ` +
            (c.genreCapable
              ? c.genres.length
                ? `${c.genres.length} genres`
                : "genre-capable, no options"
              : "no genre extra"),
        )
        .join(" | "),
  );
  // The addon's genres lead, then the ones only your server's titles carry.
  const genres = unionGenres([
    ...aioCats,
    { type: "movie", id: "", genreCapable: true, genres: jfRead?.genres ?? [] },
  ]);
  return { conn: conn ?? null, catalogs, genres, searchCatalogs, xtKey: xtDiscoverKey() };
}

/**
 * Repeat queries, answered from memory.
 *
 * Search is typed, so the same string arrives constantly: backspacing from
 * "iron man" to "iron ma" and back re-ran every catalog request. Small and
 * per-session on purpose — this is a keystroke cache, not a data store,
 * and a stale search result is worth far less than a stale catalog page.
 */
const SEARCH_TTL_MS = 60_000;
const SEARCH_KEEP = 40;
const searchCache = new Map<string, { at: number; items: VodItem[] }>();

/** Exported for tests, and for a filter change that invalidates nothing
 * else. */
export function clearSearchCache(): void {
  searchCache.clear();
}

/** What a search round got: the titles, how many sources it asked and how many
 * of those failed. A source that isn't set up isn't asked. */
interface Asked {
  items: VodItem[];
  asked: number;
  failed: number;
}

/** One page from every search-capable catalog of the filtered type,
 * interleaved and deduped. */
async function askCatalogs(
  cfg: DiscoverConfig,
  filter: "all" | "movie" | "series",
  query: string,
): Promise<Asked> {
  const cats = cfg.searchCatalogs.filter(
    (c) => filter === "all" || c.type === filter,
  );
  const conn = cfg.conn;
  let asked = 0;
  let failed = 0;
  const pages = await Promise.all(
    cats.map((c) => {
      if (c.from || conn) asked++;
      return (c.from === "jf"
        ? searchJf(c.type, query)
        : c.from === "xt"
          ? searchXt(c.type, query)
          : conn
            ? aioCatalog(conn, c.type, c.id, `search=${encodeURIComponent(query)}`).then(
                (r) =>
                  (r.metas ?? [])
                    .filter((m) => m?.id && m?.name)
                    .map(metaPreviewToVod),
              )
            : Promise.resolve([] as VodItem[])
      ).catch(() => {
        failed++;
        return [] as VodItem[];
      });
    }),
  );
  return { items: interleave(...pages), asked, failed };
}

/**
 * Stremio's own metadata addon, asked directly, as a SEARCH INDEX.
 *
 * WHY. Adam's board is eight mdblist lists, and an mdblist catalog
 * searches INSIDE its list. So "ironman" came back with the triathlon
 * documentary, "IRONMAN: Quest for Kona" and "Tetsuo: The Iron Man", and
 * no Marvel film at all — because no configured catalog carries it. The
 * ranking worked perfectly on a corpus that did not contain the answer.
 *
 * NO SCORE THRESHOLD COULD HAVE CAUGHT THAT. His top hit scored 100:
 * "Ironman" and "Iron Man" collapse to the same key, so "nothing matched
 * well" was false while the result was still wrong. A fallback gated on
 * score would never have fired.
 *
 * So this is not a fallback. It runs on EVERY search, in parallel, and its
 * results are merged and deduped by id. Curated lists are what someone
 * configures for browsing; an index is what search needs, and the two jobs
 * do not have to be done by the same catalogs.
 *
 * Keyless, public, and already trusted here: resolveVodItem has always
 * fallen back to this same addon for metadata, so this adds a use rather
 * than a dependency. Failure is silent by design — search still has the
 * configured catalogs' answer, and a dead third party must not take the
 * feature down with it.
 */
const CINEMETA = "https://v3-cinemeta.strem.io/manifest.json";
/** Cinemeta's search-capable catalog id, the same for both types. */
const CINEMETA_CATALOG = "top";

async function askCinemeta(
  filter: "all" | "movie" | "series",
  query: string,
): Promise<Asked> {
  const types: ("movie" | "series")[] =
    filter === "all" ? ["movie", "series"] : [filter];
  let failed = 0;
  const pages = await Promise.all(
    types.map((t) =>
      fetchCatalog(
        CINEMETA,
        t,
        CINEMETA_CATALOG,
        `search=${encodeURIComponent(query)}`,
      )
        .then((r) =>
          (r.metas ?? []).filter((m) => m?.id && m?.name).map(metaPreviewToVod),
        )
        .catch(() => {
          failed++;
          return [] as VodItem[];
        }),
    ),
  );
  return { items: interleave(...pages), asked: types.length, failed };
}

/**
 * One search, ranked here rather than taken as given.
 *
 * THE SHAPE, and it is the whole point: ask the network for what was
 * typed; if that came back thin, ask again for something DELIBERATELY
 * WIDER; then rank everything locally against real titles.
 *
 * Search used to be delegated whole — the typed string went out and
 * whatever came back was the answer, in arrival order. That works while
 * the user types the way the catalog's index is written and fails
 * completely when they do not: "ironman" found nothing, because the
 * catalogs match substrings of the title and "Iron Man" does not contain
 * that one. No amount of rewriting the query fixes that from the outside,
 * because we do not own the index. Comparing against the titles it
 * returns, we can.
 *
 * The broadened ask fires ONLY when the first was thin, so the common case
 * still costs exactly what it did: one request per catalog.
 */
const THIN = 5;

export async function searchDiscover(
  cfg: DiscoverConfig,
  filter: "all" | "movie" | "series",
  query: string,
): Promise<VodItem[]> {
  const cacheKey = `${filter}\u0000${query.trim().toLowerCase()}`;
  const hit = searchCache.get(cacheKey);
  if (hit && Date.now() - hit.at < SEARCH_TTL_MS) return hit.items;

  // Both at once. The configured catalogs know what the user chose to
  // browse; Cinemeta knows what exists. Neither alone answers a search.
  const [direct, index] = await Promise.all([
    askCatalogs(cfg, filter, query),
    askCinemeta(filter, query),
  ]);

  // Ranked but NOT dropped: a catalog's own answer to the query as typed is
  // its call to make, and scoring it out here would discard the one source
  // that knows its own data. Ranked as ONE list rather than two, so the
  // ordering is global; ties keep the configured catalogs first, because
  // rank is stable and they are interleaved first.
  const asked = direct.asked + index.asked;
  let failed = direct.failed + index.failed;
  // Every ask failed: that is not "no results", so say so (the screen's
  // "Search didn't go through" card, Try Again) and keep nothing.
  if (asked > 0 && failed === asked) throw new Error("Search failed");
  let items = rank(interleave(direct.items, index.items), query);

  if (items.length < THIN) {
    const wider = broaden(query);
    if (wider) {
      // Dropped, hard. This asked something the user did not type, so
      // everything that does not actually match has to come back out.
      // Both sources again: if the pair of them came back thin, the wider
      // ask has the same two places to look.
      const [w1, w2] = await Promise.all([
        askCatalogs(cfg, filter, wider),
        askCinemeta(filter, wider),
      ]);
      failed += w1.failed + w2.failed;
      const extra = rank(interleave(w1.items, w2.items), query, true);
      items = [...items, ...extra];
    }
  }

  const seen = new Set<string>();
  const out = items.filter((i) => {
    if (seen.has(itemKey(i))) return false;
    seen.add(itemKey(i));
    return true;
  });

  // An answer with a source missing is shown, not kept: the next ask, or
  // Try Again, goes out again instead of repeating it for a minute.
  if (failed > 0) return out;
  searchCache.set(cacheKey, { at: Date.now(), items: out });
  // Oldest-first eviction: a Map iterates in insertion order, and the
  // newest queries are the ones a typist comes back to.
  if (searchCache.size > SEARCH_KEEP)
    for (const k of searchCache.keys()) {
      searchCache.delete(k);
      if (searchCache.size <= SEARCH_KEEP) break;
    }
  return out;
}

/** The Stremio extra path segment for a page: `genre=X&skip=N` (either
 * part optional; undefined when both are). Exported for tests. */
export function catalogExtra(
  genre: string | null,
  skip: number,
): string | undefined {
  const parts: string[] = [];
  if (genre) parts.push(`genre=${encodeURIComponent(genre)}`);
  if (skip > 0) parts.push(`skip=${skip}`);
  return parts.length ? parts.join("&") : undefined;
}

/** Can this catalog serve this genre filter? Enumerated options bind
 * (only those genres); a genre extra with NO options means "takes any
 * genre" — treating that as unservable silently benched most of a real
 * manifest and left only the anime catalogs dealing rail art. No genre
 * extra at all = can't be filtered. */
export function servesGenre(cat: DiscoverCatalog, genre: string | null): boolean {
  if (!genre) return true;
  if (!cat.genreCapable) return false;
  if (cat.genres.length === 0) return true;
  return cat.genres.some((g) => g.trim().toLowerCase() === genre.toLowerCase());
}

/** The catalog's OWN casing for a rail genre ("comedy" catalog asked for
 * "Comedy" returns empty on case-sensitive addons) — matching is
 * case-insensitive, the request must not be. */
function genreForCatalog(
  cat: DiscoverCatalog,
  genre: string | null,
): string | null {
  if (!genre) return null;
  return (
    cat.genres.find((g) => g.trim().toLowerCase() === genre.toLowerCase()) ??
    genre
  );
}

export async function fetchDiscoverPage(
  cfg: DiscoverConfig,
  cat: DiscoverCatalog,
  genre: string | null,
  skip: number,
): Promise<VodItem[]> {
  if (cat.from === "jf") return fetchJfPage(cat, genre, skip);
  // A playlist's feed is the library in memory, and takes no genre.
  if (cat.from === "xt") return xtPage(cat, skip);
  if (!cfg.conn) return [];
  const res = await aioCatalog(
    cfg.conn,
    cat.type,
    cat.id,
    catalogExtra(genreForCatalog(cat, genre), skip),
  );
  return (res.metas ?? [])
    .filter((m) => m?.id && m?.name)
    .map(metaPreviewToVod);
}

/** Cursor/done key for a catalog. Id ALONE collides: Cinemeta-style
 * manifests reuse one id ("top") for the movie AND series catalog. An Xtream
 * catalog's key says where it is from, so it can never be an addon catalog's
 * (a playlist's id and a manifest's catalog id are both free text). The addon's
 * and Jellyfin's are what they have always been. */
export const catKey = (c: Pick<DiscoverCatalog, "type" | "id" | "from">): string =>
  `${c.from === "xt" ? "xt:" : ""}${c.type}:${c.id}`;

export interface GridSeed {
  /** Interleaved + deduped, ready to render. */
  items: VodItem[];
  /** catKey → how many items the cache already covers; infinite scroll
   * resumes each catalog's skip cursor from there. */
  cursors: Record<string, number>;
}

/**
 * Seed the UNFILTERED grid from the Stream tab's cache: its rows are the
 * same browseable catalogs' first rowCap items, already fetched (and
 * disk-hydrated) — re-requesting them made the tab feel slow. Genre and
 * search grids can't seed (those are SERVER-side filters; the cache only
 * holds each feed's first slice — client-filtering it would show "Comedy
 * = whatever comedies made the top 40" and quietly lie).
 */
export function seedFromStream(
  cfg: DiscoverConfig,
  filter: "all" | "movie" | "series",
): GridSeed | null {
  const lists: VodItem[][] = [];
  const cursors: Record<string, number> = {};
  // The addon's rows (`aio:<catalog>`) and your Jellyfin's (`jf:<library>`),
  // each against its own catalogs.
  for (const [data, fromJf] of [
    [peekVod(), false],
    [peekJfVod(), true],
  ] as const) {
    if (!data) continue;
    for (const row of data.rows) {
      const items = row.itemIds
        .map((id) => data.items.get(id))
        .filter((i): i is VodItem => !!i);
      if (items.length === 0) continue;
      // Rows are single-catalog, single-type; the row id carries the
      // catalog id and the items carry the type.
      const type = items[0].kind;
      if (filter !== "all" && type !== filter) continue;
      const catId = row.id.replace(fromJf ? /^jf:/ : /^aio:/, "");
      const cat = cfg.catalogs.find(
        // `aio:<type>/<catalog>` is the form a second use of one id has.
        (c) =>
          (c.id === catId || (!fromJf && `${c.type}/${c.id}` === catId)) &&
          c.type === type &&
          (fromJf ? c.from === "jf" : !c.from),
      );
      if (!cat) continue; // row's catalog no longer in the manifest
      cursors[catKey(cat)] = items.length;
      lists.push(items);
    }
  }
  // A playlist's feeds are in memory, so the grid has their first page from the
  // start instead of after the first scroll. (Stream's rows for it are its
  // picked folders, not this feed.)
  for (const cat of cfg.catalogs) {
    if (cat.from !== "xt" || (filter !== "all" && cat.type !== filter)) continue;
    const items = xtPage(cat, 0);
    if (items.length === 0) continue;
    cursors[catKey(cat)] = items.length;
    lists.push(items);
  }
  if (lists.length === 0) return null;
  const seen = new Set<string>();
  return {
    items: interleave(...lists).filter((i) => {
      if (seen.has(itemKey(i))) return false;
      seen.add(itemKey(i));
      return true;
    }),
    cursors,
  };
}

/** Round-robin merge across any number of feeds — the "conglomerate"
 * order: rank-1 of every list, then rank-2 of every list… No cross-
 * catalog ranking exists, so honest interleaving beats a fake one (and
 * beats true randomness: stable under pagination, no reshuffling).
 * Exported for tests. */
export function interleave<T>(...lists: T[][]): T[] {
  const out: T[] = [];
  const n = Math.max(0, ...lists.map((l) => l.length));
  for (let i = 0; i < n; i++)
    for (const l of lists) if (i < l.length) out.push(l[i]);
  return out;
}

/**
 * Rail wallpapers. Per Adam's spec: every visit, each genre card pulls
 * ONE RANDOM MATCHING TITLE from that genre's own catalog feed and uses
 * its FULL METADATA's backdrop — never sampled from the user's browsed/
 * hero/cached items, so the rail can't inherit the hero sources' taste
 * (the all-anime-rail bug).
 *
 * Each genre's pick is CACHED for 50 hours (Adam: fewer requests beats
 * per-visit churn) — repeat visits inside the window cost zero network,
 * and the redeal crossfades in as the rail's motion. `byId`
 * additionally skips /meta refetches when a redeal draws a title seen
 * before.
 */
const ART_KEY = "discoverArt";
const ART_VERSION = 6; // v6: remember WHICH title was dealt (the grid
// pins it first); v5 entries lack the id
const ART_ID_CAP = 600;
const ART_TTL_MS = 50 * 3600_000;
interface ArtMemo {
  byId: Record<string, string>;
  lastByGenre: Record<
    string,
    { url: string; at: number; n: number; id: string }
  >;
}
let artMem: ArtMemo | null = null;

function artMemo(): ArtMemo {
  artMem ??= load<ArtMemo>(ART_KEY, ART_VERSION, {
    byId: {},
    lastByGenre: {},
  });
  return artMem;
}

/**
 * Art dealt from one of your Jellyfin's titles: this session only. Its URL
 * names your server, and the persisted memo above would hold it after you
 * signed out. Such a genre is dealt again on the next launch, and the genre
 * grid still leads with the title the card wears.
 */
const jfArt = new Map<string, { url: string; at: number; n: number; id: string }>();

/** The art last dealt for a genre, from either memo: the newer. */
function lastArt(genre: string): { url: string; at: number; n: number; id: string } | undefined {
  const k = genre.toLowerCase();
  const a = artMemo().lastByGenre[k];
  const b = jfArt.get(k);
  return a && b ? (a.at >= b.at ? a : b) : (a ?? b);
}

function rememberArt(id: string, genre: string, url: string, n: number): void {
  const m = artMemo();
  m.byId[id] = url;
  const keys = Object.keys(m.byId);
  // Cheap cap: drop oldest-inserted keys (object key order) past the cap.
  for (let i = 0; i < keys.length - ART_ID_CAP; i++) delete m.byId[keys[i]];
  m.lastByGenre[genre.toLowerCase()] = { url, at: Date.now(), n, id };
  save(ART_KEY, ART_VERSION, m);
}

/** The title whose backdrop the genre card is wearing right now — the
 * grid pins it to the front so the card's promise is the first thing
 * the click delivers. */
export function genreArtTitle(genre: string): string | null {
  return lastArt(genre)?.id ?? null;
}

/** djb2 — stable per-genre stagger for the catalog rotation. */
function hashStr(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
  return h;
}

/** The catalog a genre's Nth deal draws from. A RANDOM pick was won by
 * whatever flavor dominates the manifest (five anime lists outvote one
 * general list five rolls to one); rotation guarantees every serving
 * catalog gets its turn, and the per-genre hash stagger spreads the
 * FIRST deal across the whole list so the rail is mixed from day one.
 * Exported for tests. */
export function artCatalogFor(
  serving: DiscoverCatalog[],
  genre: string,
  n: number,
): DiscoverCatalog {
  return serving[(hashStr(genre.toLowerCase()) + n) % serving.length];
}

/** Instant paint: each genre's cached art, whatever its age — staleness
 * only decides whether resolveGenreArt redeals, never blanks a card. */
export function genreArtwork(genres: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const genre of genres) {
    const hit = lastArt(genre);
    if (hit) out.set(genre, hit.url);
  }
  return out;
}

/**
 * The redeal: for every genre whose cached art is missing or older than
 * ART_TTL_MS, fetch its catalog feed (random pick among the catalogs
 * serving it), draw one random title, resolve that title's full
 * metadata, and hand its backdrop over. A few draws per genre, since
 * not every title carries one.
 */
const ART_CONCURRENCY = 4;

export async function resolveGenreArt(
  cfg: DiscoverConfig,
  genres: string[],
  onArt: (genre: string, src: string) => void,
): Promise<void> {
  const dealGenre = async (genre: string) => {
    const cached = lastArt(genre);
    if (cached && Date.now() - cached.at < ART_TTL_MS) return;
    const serving = cfg.catalogs.filter((c) => servesGenre(c, genre));
    if (serving.length === 0) return;
    // Rotation, not randomness (see artCatalogFor). A catalog whose feed
    // yields no usable backdrop advances the rotation and falls back to
    // the next — through EVERY serving catalog if needed (a genre only
    // renders the flat card when no source anywhere has art for it).
    // metaBudget bounds the worst case: 3 draws per catalog, ~12 total.
    let n = cached?.n ?? 0;
    let metaBudget = 12;
    for (let hop = 0; hop < serving.length && metaBudget > 0; hop++, n++) {
      const cat = artCatalogFor(serving, genre, n);
      if (cat.from === "jf") {
        // A page of the library already carries each title's backdrop, so
        // there is no second read for the art.
        const page = await fetchJfPage(cat, genre, 0).catch(() => []);
        const withArt = page.filter((i) => i.backdrop);
        if (withArt.length === 0) continue;
        const pick = withArt[Math.floor(Math.random() * withArt.length)];
        jfArt.set(genre.toLowerCase(), { url: pick.backdrop as string, at: Date.now(), n: n + 1, id: pick.id });
        onArt(genre, pick.backdrop as string);
        return;
      }
      if (!cfg.conn) continue;
      const res = await aioCatalog(
        cfg.conn,
        cat.type,
        cat.id,
        catalogExtra(genreForCatalog(cat, genre), 0),
      ).catch(() => null);
      const pool = (res?.metas ?? []).filter((m) => m?.id && m?.name);
      for (
        let attempt = 0;
        attempt < 3 && pool.length > 0 && metaBudget > 0;
        attempt++
      ) {
        const [pick] = pool.splice(Math.floor(Math.random() * pool.length), 1);
        const known = artMemo().byId[pick.id];
        if (!known) metaBudget--;
        const url =
          known ??
          // Only the backdrop is read, so a show's episodes are not asked for.
          (await aioMeta(cfg.conn as AioConn, cat.type, pick.id, { episodes: false })
            .then((r) => r.meta?.background)
            .catch(() => undefined));
        if (url) {
          rememberArt(pick.id, genre, url, n + 1);
          onArt(genre, url);
          return;
        }
      }
    }
  };
  // Small worker pool in rail order: ~40 parallel requests at a slow
  // AIOStreams instance queued the whole tab (the reported slowness) —
  // 4-wide keeps the visible cards landing first and the grid snappy.
  const queue = [...genres];
  await Promise.all(
    Array.from(
      { length: Math.min(ART_CONCURRENCY, queue.length) },
      async () => {
        for (let g = queue.shift(); g !== undefined; g = queue.shift())
          await dealGenre(g);
      },
    ),
  );
}
