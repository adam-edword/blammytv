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

/** What Trakt holds and answers: its paused list, and the status of a DELETE. */
const srv = { paused: [] as { id: number; imdb: string }[], deleteStatus: 204, deleted: [] as number[] };
const reply = (status: number, data: unknown) => ({ status, data, reply: { status, body: "" } });
vi.mock("./client", () => ({
  traktStatus: async () => ({ configured: true, connected: true }),
  traktJson: async (method: string, path: string) => {
    if (method === "DELETE") {
      if (srv.deleteStatus < 300) srv.deleted.push(Number(path.split("/").pop()));
      return reply(srv.deleteStatus, null);
    }
    if (path === "/sync/last_activities") return reply(200, { movies: { paused_at: String(Math.random()) } });
    if (path === "/sync/playback" || path.startsWith("/sync/playback?"))
      return reply(
        200,
        srv.paused
          .filter((p) => !srv.deleted.includes(p.id))
          .map((p) => ({
            id: p.id,
            progress: 30,
            paused_at: "2026-10-13T12:00:00.000Z",
            type: "movie",
            movie: { title: "Heat", runtime: 120, ids: { imdb: p.imdb } },
          })),
      );
    return reply(200, []);
  },
}));

const { forgetPaused, syncTrakt } = await import("./sync");
const { loadUncleared, noteUncleared, unclearedKey } = await import("../stream/uncleared");
const { loadWatching, replaceWatching } = await import("../stream/watching");

const HEAT = "tt0113277";

beforeEach(() => {
  mem.clear();
  Object.assign(srv, { paused: [{ id: 7, imdb: HEAT }], deleteStatus: 204, deleted: [] });
});

describe("a clear Trakt did not take (stream/uncleared.ts)", () => {
  it("forgetPaused answers the titles whose delete failed, and none when it landed", async () => {
    srv.deleteStatus = 503;
    expect(await forgetPaused([{ id: HEAT }])).toEqual([HEAT]);
    srv.deleteStatus = 204;
    expect(await forgetPaused([{ id: HEAT }])).toEqual([]);
    // Already gone is done too.
    srv.deleteStatus = 404;
    expect(await forgetPaused([{ id: HEAT }])).toEqual([]);
  });

  it("a failed clear keeps the card off through the next sync, and a later success empties the set", async () => {
    noteUncleared([unclearedKey("trakt", HEAT)]);
    srv.deleteStatus = 503;
    await syncTrakt();
    expect(loadWatching()).toEqual([]);
    expect(loadUncleared()).toEqual([unclearedKey("trakt", HEAT)]);
    srv.deleteStatus = 204;
    await syncTrakt();
    expect(loadUncleared()).toEqual([]);
    expect(loadWatching()).toEqual([]);
    expect(srv.deleted).toEqual([7]);
  });

  it("drops the key once Trakt no longer lists the title, and the merge works again", async () => {
    noteUncleared([unclearedKey("trakt", HEAT)]);
    srv.paused = [];
    await syncTrakt();
    expect(loadUncleared()).toEqual([]);
    srv.paused = [{ id: 8, imdb: HEAT }];
    await syncTrakt();
    expect(loadWatching().map((e) => e.id)).toEqual([HEAT]);
  });

  it("a card back in Continue Watching is not wiped by the retry", async () => {
    noteUncleared([unclearedKey("trakt", HEAT)]);
    replaceWatching([{ id: HEAT, title: "Heat", kind: "movie", at: Date.now() }]);
    await syncTrakt();
    expect(loadUncleared()).toEqual([]);
    expect(srv.deleted).toEqual([]);
  });
});
