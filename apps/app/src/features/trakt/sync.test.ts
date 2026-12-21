import { beforeEach, describe, expect, it, vi } from "vitest";

// An in-memory localStorage and a bare window: the unit tests run without a DOM.
const mem = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, v),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
});
vi.stubGlobal("window", new EventTarget());

/** Trakt as it answers since July 2026: `/sync/watched/*` and the watchlists
 * are paged (100 a page unasked), and a show carries `seasons` only with
 * `extended=progress`. `shows` holds the whole list. */
interface FakeShow {
  n: number;
  seasons: { number: number; episodes: { number: number }[] }[];
}
const srv = vi.hoisted(() => ({
  shows: [] as FakeShow[],
  films: [] as number[],
  wl: [] as number[],
  acts: "a",
  /** A path (as sent, query and all) → the status it answers with. */
  fail: {} as Record<string, number>,
  /** Past the last page, answer page 1 again, as a user reported progress does. */
  repeatPastEnd: false,
  /** Never run out: every page has new titles. */
  endless: false,
  posts: [] as { path: string; body: unknown }[],
  requests: [] as string[],
  paused: [] as unknown[],
}));
const reply = (status: number, data: unknown) => ({ status, data, reply: { status, body: "" } });
const PAGE = 100;
vi.mock("./client", () => ({
  traktStatus: async () => ({ configured: true, connected: true }),
  traktJson: async (method: string, path: string, body?: unknown) => {
    srv.requests.push(`${method} ${path}`);
    if (method === "POST") {
      srv.posts.push({ path, body });
      return reply(201, {});
    }
    if (method === "DELETE") return reply(204, null);
    const [route, query = ""] = path.split("?");
    const q = new URLSearchParams(query);
    if (srv.fail[path]) return reply(srv.fail[path], null);
    if (route === "/sync/last_activities")
      return reply(200, { movies: { paused_at: srv.acts, watched_at: srv.acts }, episodes: { paused_at: srv.acts, watched_at: srv.acts } });
    if (route === "/sync/playback") return reply(200, srv.paused);
    const paged = (all: unknown[]) => {
      const page = Number(q.get("page") ?? 1);
      const limit = Math.min(Number(q.get("limit") ?? PAGE), 250);
      const start = (page - 1) * limit;
      if (srv.endless) return reply(200, Array.from({ length: limit }, (_, i) => ({ show: { ids: { trakt: start + i } } })));
      if (start >= all.length && srv.repeatPastEnd) return reply(200, all.slice(0, limit));
      return reply(200, all.slice(start, start + limit));
    };
    if (route === "/sync/watched/shows") {
      const progress = q.get("extended") === "progress";
      return paged(srv.shows.map((s) => ({ show: { title: `S${s.n}`, ids: { trakt: s.n, imdb: `tt${s.n}` } }, ...(progress ? { seasons: s.seasons } : {}) })));
    }
    if (route === "/sync/watched/movies")
      return paged(srv.films.map((n) => ({ last_watched_at: "2026-01-01T00:00:00Z", movie: { title: `M${n}`, ids: { trakt: n, imdb: `tt${n}` } } })));
    if (route === "/sync/watchlist/movies")
      return paged(srv.wl.map((n) => ({ listed_at: "2026-01-01T00:00:00Z", type: "movie", movie: { title: `W${n}`, ids: { trakt: n, imdb: `tt${n}` } } })));
    if (route === "/sync/watchlist/shows") return reply(200, []);
    return reply(200, []);
  },
}));

const { syncTrakt } = await import("./sync");
const { readPages, MAX_PAGES } = await import("./pages");
const { forgetTrakt, loadTrakt, queueWatch, saveTrakt } = await import("./store");
const { ledgerFromTrakt } = await import("./history");
const { loadLedger, markWatched, replaceLedger } = await import("../stream/watched");
const { loadLists, TRAKT_LIST } = await import("../stream/lists");
const { loadWatching, replaceWatching } = await import("../stream/watching");

const show = (n: number, eps: number[], season = 1): FakeShow => ({ n, seasons: [{ number: season, episodes: eps.map((number) => ({ number })) }] });
const tt = (n: number) => `tt${n}`;

beforeEach(() => {
  mem.clear();
  Object.assign(srv, { shows: [], films: [], wl: [], acts: "a", fail: {}, repeatPastEnd: false, endless: false, posts: [], requests: [], paused: [] });
});

describe("what was watched, read in full (plan 015, T3)", () => {
  it("keeps the ticks of shows past the first page", async () => {
    srv.shows = Array.from({ length: 250 }, (_, i) => show(i + 1, [1, 2]));
    const r = await syncTrakt();
    expect(r.ok).toBe(true);
    const ledger = loadLedger();
    expect(Object.keys(ledger)).toHaveLength(250);
    expect(ledger[tt(250)]).toEqual([`${tt(250)}:1:1`, `${tt(250)}:1:2`]);
  });

  it("marks films past the first page watched", async () => {
    srv.films = Array.from({ length: 230 }, (_, i) => i + 1);
    await syncTrakt();
    expect(Object.keys(loadTrakt().movies ?? {})).toHaveLength(230);
  });

  it("asks for progress, a page at a time", async () => {
    srv.shows = [show(1, [1])];
    await syncTrakt();
    expect(srv.requests).toContain("GET /sync/watched/shows?extended=progress&page=1&limit=100");
    expect(srv.requests).toContain("GET /sync/watched/movies?page=1&limit=100");
  });

  it("stops when a page past the end answers the first page again", async () => {
    srv.repeatPastEnd = true;
    srv.shows = Array.from({ length: 130 }, (_, i) => show(i + 1, [1]));
    const r = await syncTrakt();
    expect(r.ok).toBe(true);
    expect(Object.keys(loadLedger())).toHaveLength(130);
  });

  it("fails the whole read when one page fails, and keeps the ledger", async () => {
    replaceLedger({ [tt(7)]: [`${tt(7)}:1:1`] });
    srv.shows = Array.from({ length: 150 }, (_, i) => show(i + 1, [1]));
    srv.fail["/sync/watched/shows?extended=progress&page=2&limit=100"] = 503;
    const r = await syncTrakt();
    expect(r.ok).toBe(false);
    expect(loadLedger()).toEqual({ [tt(7)]: [`${tt(7)}:1:1`] });
  });

  it("never replaces the ledger from shows that carry no seasons", async () => {
    replaceLedger({ [tt(7)]: [`${tt(7)}:1:1`] });
    // The answer without progress: shows, and no seasons.
    srv.shows = [{ n: 7, seasons: undefined as never }];
    const r = await syncTrakt();
    expect(r.ok).toBe(false);
    expect(loadLedger()).toEqual({ [tt(7)]: [`${tt(7)}:1:1`] });
  });

  it("a list that never runs out is a failure, not an answer", async () => {
    srv.endless = true;
    const r = await readPages<{ show: { ids: { trakt: number } } }>("/sync/watched/shows", "", (s) => String(s.show.ids.trakt));
    expect(r.items).toBeNull();
    expect(srv.requests).toHaveLength(MAX_PAGES);
  });

  it("keeps the specials this PC holds, which progress leaves out", async () => {
    replaceLedger({ [tt(1)]: [`${tt(1)}:0:1`, `${tt(1)}:1:1`] });
    srv.shows = [show(1, [1, 2])];
    await syncTrakt();
    expect(loadLedger()[tt(1)].sort()).toEqual([`${tt(1)}:0:1`, `${tt(1)}:1:1`, `${tt(1)}:1:2`]);
  });

  it("a store from before reads watched once more even when no stamp moved, and pushes nothing", async () => {
    saveTrakt({ pushedHistory: true, activities: { "movies.paused_at": "a", "movies.watched_at": "a", "episodes.paused_at": "a", "episodes.watched_at": "a" } });
    replaceLedger({ [tt(9)]: [`${tt(9)}:1:1`] });
    srv.shows = [show(1, [1])];
    await syncTrakt();
    expect(loadLedger()).toEqual({ [tt(1)]: [`${tt(1)}:1:1`] });
    expect(srv.posts.filter((p) => p.path === "/sync/history")).toEqual([]);
    expect(loadTrakt().watchedRead).toBe(true);
    // And only once.
    srv.requests = [];
    await syncTrakt();
    expect(srv.requests.some((r) => r.includes("/sync/watched/"))).toBe(false);
  });
});

describe("the Trakt Watchlist, read in full (plan 015, T5)", () => {
  it("brings in every page", async () => {
    srv.wl = Array.from({ length: 150 }, (_, i) => i + 1);
    await syncTrakt();
    expect(loadLists().find((l) => l.id === TRAKT_LIST)?.entries).toHaveLength(150);
  });

  it("merges nothing when a page fails: no title is read as removed", async () => {
    srv.wl = Array.from({ length: 150 }, (_, i) => i + 1);
    await syncTrakt();
    srv.posts = [];
    srv.fail["/sync/watchlist/movies?page=2&limit=100"] = 503;
    await syncTrakt();
    expect(srv.posts.filter((p) => p.path.startsWith("/sync/watchlist"))).toEqual([]);
    expect(loadLists().find((l) => l.id === TRAKT_LIST)?.entries).toHaveLength(150);
  });
});

describe("where you left off (plan 015, T4)", () => {
  const paused = [{ id: 9, progress: 40, paused_at: "2026-12-20T00:00:00Z", type: "movie", movie: { title: "Heat", runtime: 100, ids: { imdb: "tt5" } } }];

  it("a failed paused-list read is a failure, and the next pass reads it again", async () => {
    srv.paused = paused;
    srv.fail["/sync/playback?extended=full"] = 503;
    const r = await syncTrakt();
    expect(r.ok).toBe(false);
    expect(loadWatching()).toEqual([]);
    srv.fail = {};
    await syncTrakt();
    expect(loadWatching().map((e) => e.id)).toEqual(["tt5"]);
  });
});

describe("signing out of one account and into another", () => {
  const bodyShows = () => srv.posts.filter((p) => p.path === "/sync/history").flatMap((p) => (p.body as { shows?: { ids: { imdb: string } }[] }).shows ?? []);

  it("does not send the old account's ticks to the new one, but sends what was ticked since", async () => {
    srv.shows = [show(1, [1, 2])];
    await syncTrakt();
    expect(loadLedger()[tt(1)]).toHaveLength(2);
    forgetTrakt();
    markWatched(tt(2), `${tt(2)}:1:1`);
    srv.shows = [];
    srv.posts = [];
    await syncTrakt();
    expect(bodyShows().map((s) => s.ids.imdb)).toEqual([tt(2)]);
    expect(loadTrakt().signedOut).toBeUndefined();
  });

  it("leaves out films finished before the sign-out", async () => {
    const finished = (id: string, at: number) => ({ id, title: id, kind: "movie" as const, posSec: 95, durSec: 100, at });
    saveTrakt({ pushedHistory: true });
    replaceWatching([finished("tt10", 1000), finished("tt12", 1000)]);
    queueWatch({ movies: [{ ids: { imdb: "tt12" } }] });
    forgetTrakt();
    replaceWatching([...loadWatching(), finished("tt11", 2000)]);
    await syncTrakt();
    const films = srv.posts.filter((p) => p.path === "/sync/history").flatMap((p) => (p.body as { movies?: { ids: { imdb: string } }[] }).movies ?? []);
    expect(films.map((m) => m.ids.imdb).sort()).toEqual(["tt11", "tt12"]);
  });

  it("keeps what the account never got: a queued watch, and every tick when its first push was never done", async () => {
    saveTrakt({ pushedHistory: true });
    markWatched(tt(1), `${tt(1)}:1:1`);
    markWatched(tt(1), `${tt(1)}:1:2`);
    queueWatch({ shows: [{ ids: { imdb: tt(1) }, seasons: [{ number: 1, episodes: [{ number: 2 }] }] }] });
    forgetTrakt();
    expect(loadTrakt().signedOut?.ticks).toEqual({ [tt(1)]: [`${tt(1)}:1:1`] });
    markWatched(tt(2), `${tt(2)}:1:1`);
    forgetTrakt();
    expect(loadTrakt().signedOut?.ticks).toEqual({ [tt(1)]: [`${tt(1)}:1:1`] });
  });

  it("ticks no episode Trakt marks as not watched", () => {
    const s = { show: { ids: { imdb: tt(1) } }, seasons: [{ number: 1, episodes: [{ number: 1, completed: true }, { number: 2, completed: false }, { number: 3, plays: 0 }, { number: 4 }] }] };
    expect(ledgerFromTrakt([s])[tt(1)]).toEqual([`${tt(1)}:1:1`, `${tt(1)}:1:4`]);
  });
});
