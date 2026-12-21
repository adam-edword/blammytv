import { beforeEach, describe, expect, it, vi } from "vitest";
import type { StalkerPlaylist } from "../features/settings/playlists";

// Exercise the Stalker adapter against an in-mock portal: httpGetJson is
// replaced with a router that enforces the real protocol's auth shape
// (Bearer token from the handshake, Cookie carrying the MAC, MAG UA), so
// these tests cover exactly the header assembly the browser-mode E2E can't
// (fetch refuses to send Cookie).

const httpGetJson = vi.fn();
vi.mock("../lib/http", () => ({
  httpGetJson: (...a: unknown[]) => httpGetJson(...a),
  httpGetText: vi.fn(),
}));

const P: StalkerPlaylist = {
  kind: "stalker",
  id: "s1",
  name: "My Portal",
  enabled: true,
  portal: "http://portal.example",
  mac: "00:1A:79:AA:BB:CC",
};

const TOKEN = "TOK123";
const CHANNELS = [
  {
    id: 101,
    name: "News One",
    number: "7",
    cmd: "ffconc http://portal.example/ch/101",
    tv_genre_id: "1",
    logo: "misc/logos/one.png",
    censored: 0,
  },
  {
    id: 102,
    name: "Late Feature",
    number: "",
    cmd: "ffconc http://portal.example/ch/102",
    tv_genre_id: "3",
    logo: "http://cdn.example/two.png",
    censored: 1,
  },
];

/** A scriptable fake portal living inside the httpGetJson mock. */
function installPortal(opts: { bulk?: boolean; genres?: unknown } = {}) {
  const bulk = opts.bulk ?? true;
  const calls: Array<{ action: string; headers: Record<string, string> }> = [];
  // Flip on to make the NEXT authed call fail once — a token expiring
  // between calls, the exact case withSession's re-handshake covers.
  const state = { rejectNextAuthed: false };
  httpGetJson.mockImplementation((rawUrl: unknown, rawHeaders?: unknown) => {
    const url = new URL(String(rawUrl));
    const headers = (rawHeaders ?? {}) as Record<string, string>;
    const action = url.searchParams.get("action") ?? "";
    calls.push({ action, headers });
    // Only the documented endpoint path answers — proves the path probe.
    if (url.pathname !== "/portal.php") return Promise.reject(new Error("404"));
    if (url.searchParams.get("JsHttpRequest") !== "1-xml")
      return Promise.reject(new Error("bad transport marker"));
    if (action === "handshake") {
      if (headers.Authorization) throw new Error("handshake must not send auth");
      return Promise.resolve({ js: { token: TOKEN, random: "r" } });
    }
    // The real portals' auth shape, verbatim.
    const authed =
      headers.Authorization === `Bearer ${TOKEN}` &&
      (headers.Cookie ?? "").includes("mac=") &&
      (headers["User-Agent"] ?? "").includes("MAG");
    if (!authed) return Promise.resolve({ js: { error: "Authorization failed" } });
    if (state.rejectNextAuthed) {
      state.rejectNextAuthed = false;
      return Promise.resolve({ js: { error: "Authorization failed" } });
    }
    switch (action) {
      case "get_profile":
        return Promise.resolve({ js: { id: 1, blocked: "0" } });
      case "get_genres":
        return Promise.resolve({
          js: opts.genres ?? [
            { id: "*", title: "All" },
            { id: "1", title: "News" },
            { id: "3", title: "Adults Only", censored: 1 },
          ],
        });
      case "get_epg_info":
        return Promise.resolve({ js: {} });
      case "get_all_channels":
        return Promise.resolve({ js: { data: bulk ? CHANNELS : [] } });
      case "get_ordered_list": {
        const genre = url.searchParams.get("genre");
        const rows = CHANNELS.filter((c) => c.tv_genre_id === genre);
        return Promise.resolve({
          js: { total_items: rows.length, max_page_items: 1, data: [rows[Number(url.searchParams.get("p")) - 1]].filter(Boolean) },
        });
      }
      case "create_link": {
        const cmd = url.searchParams.get("cmd") ?? "";
        const ch = cmd.slice(cmd.lastIndexOf("/") + 1);
        return Promise.resolve({
          js: { cmd: `ffmpeg http://portal.example/live/${ch}.ts?play_token=PT1` },
        });
      }
      default:
        return Promise.reject(new Error(`unexpected action ${action}`));
    }
  });
  return { calls, state };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules(); // fresh module = fresh session cache per test
});

describe("stalker adapter", () => {
  it("probes endpoints, handshakes, and maps genres (dropping the * pseudo-genre)", async () => {
    const { calls } = installPortal();
    const { fetchGenres } = await import("./stalker");
    const genres = await fetchGenres(P);
    expect(genres).toEqual([
      { id: "1", title: "News", censored: false },
      { id: "3", title: "Adults Only", censored: true },
    ]);
    // Handshake happened exactly once, without Authorization; the itv call
    // carried the full MAG identity.
    const handshakes = calls.filter((c) => c.action === "handshake");
    expect(handshakes.filter((c) => c.headers.Authorization)).toHaveLength(0);
    const genresCall = calls.find((c) => c.action === "get_genres");
    expect(genresCall?.headers.Authorization).toBe(`Bearer ${TOKEN}`);
    expect(genresCall?.headers.Cookie).toContain("mac=00%3A1A%3A79%3A");
    expect(genresCall?.headers["X-User-Agent"]).toContain("MAG254");
  });

  it("gives the bulk channel list and the guide the long timeout", async () => {
    installPortal();
    const { fetchChannels, fetchEpg } = await import("./stalker");
    await fetchChannels(P, ["1"]);
    await fetchEpg(P);
    for (const action of ["get_all_channels", "get_epg_info"]) {
      const call = httpGetJson.mock.calls.find((c) => String(c[0]).includes(action));
      expect(call?.[2]).toEqual({ timeoutSecs: 120 });
    }
  });

  it("stops walking the genres once one page has failed for good", async () => {
    installPortal({ bulk: false });
    const portal = httpGetJson.getMockImplementation()!;
    let pages = 0;
    httpGetJson.mockImplementation((rawUrl: unknown, rawHeaders?: unknown) => {
      const url = new URL(String(rawUrl));
      if (url.searchParams.get("action") !== "get_ordered_list") return portal(rawUrl, rawHeaders);
      pages++;
      if (url.searchParams.get("genre") === "g0") return Promise.reject(new Error("HTTP 500"));
      return Promise.resolve({
        js: { total_items: 50, max_page_items: 1, data: [{ id: 1, cmd: "x", tv_genre_id: "g" }] },
      });
    });
    const { fetchChannels } = await import("./stalker");
    const ids = Array.from({ length: 20 }, (_, i) => `g${i}`);
    await expect(fetchChannels(P, ids)).rejects.toThrow("HTTP 500");
    const atFailure = pages;
    await new Promise((r) => setTimeout(r, 50));
    // Nothing is still being asked after the call has said no (it was 1,906
    // requests a moment later), and the whole thing stayed far from 20 x 50.
    expect(pages).toBe(atFailure);
    expect(pages).toBeLessThan(200);
  });

  it("fails on a genre answer that is not a list when the adult filter is on", async () => {
    installPortal({ genres: {} });
    const { fetchGenres } = await import("./stalker");
    await expect(fetchGenres(P, true)).rejects.toThrow("adult channels can’t be hidden");
    expect(await fetchGenres(P)).toEqual([]);
  });

  it("maps bulk channels: number coercion, relative logo resolution, cmd carried", async () => {
    installPortal();
    const { fetchChannels } = await import("./stalker");
    const chans = await fetchChannels(P, ["1", "3"]);
    expect(chans).toHaveLength(2);
    expect(chans[0]).toMatchObject({
      id: "101",
      name: "News One",
      number: 7,
      cmd: "ffconc http://portal.example/ch/101",
      logo: "http://portal.example/misc/logos/one.png", // relative → portal origin
      censored: false,
    });
    expect(chans[1].number).toBeUndefined(); // number:"" is not a chip
    expect(chans[1].logo).toBe("http://cdn.example/two.png");
    expect(chans[1].censored).toBe(true);
  });

  it("falls back to the paginated per-genre walk when the bulk call is empty", async () => {
    installPortal({ bulk: false });
    const { fetchChannels } = await import("./stalker");
    const chans = await fetchChannels(P, ["1", "3"]);
    expect(chans.map((c) => c.id).sort()).toEqual(["101", "102"]);
  });

  it("createLink strips the solution prefix down to the playable URL", async () => {
    installPortal();
    const { createLink } = await import("./stalker");
    const url = await createLink(P, "ffconc http://portal.example/ch/101");
    expect(url).toBe("http://portal.example/live/101.ts?play_token=PT1");
  });

  it("re-handshakes once and retries when the cached token expires", async () => {
    const { calls, state } = installPortal();
    const { fetchGenres } = await import("./stalker");
    await fetchGenres(P); // opens + caches the session
    const handshakesBefore = calls.filter((c) => c.action === "handshake").length;
    state.rejectNextAuthed = true; // the token "expires" between calls
    const genres = await fetchGenres(P);
    expect(genres.length).toBe(2); // the retry landed
    const handshakesAfter = calls.filter((c) => c.action === "handshake").length;
    expect(handshakesAfter).toBeGreaterThan(handshakesBefore); // re-handshook
  });

  it("loads a genre bigger than 200 pages whole, retrying a failed page without restarting", async () => {
    const calls: Array<{ genre: string; page: number }> = [];
    let failedOnce = false;
    const PER = 2;
    const TOTAL = 500 * PER; // 500 pages, over the old 200 cap
    httpGetJson.mockImplementation((rawUrl: unknown) => {
      const url = new URL(String(rawUrl));
      const action = url.searchParams.get("action");
      if (action === "handshake") return Promise.resolve({ js: { token: TOKEN, random: "r" } });
      if (action === "get_profile") return Promise.resolve({ js: { id: 1 } });
      if (action === "get_all_channels") return Promise.resolve({ js: { data: [] } });
      if (action !== "get_ordered_list") return Promise.reject(new Error(action ?? ""));
      const genre = url.searchParams.get("genre") ?? "";
      const page = Number(url.searchParams.get("p"));
      calls.push({ genre, page });
      if (genre === "1" && page === 300 && !failedOnce) {
        failedOnce = true;
        return Promise.reject(new Error("blip"));
      }
      const rows = genre === "1" ? Array.from({ length: PER }, (_, k) => (page - 1) * PER + k) : [];
      return Promise.resolve({
        js: {
          total_items: genre === "1" ? TOTAL : 0,
          max_page_items: PER,
          data: rows.map((n) => ({ id: n + 1, name: `C${n}`, cmd: `x http://portal.example/ch/${n}`, tv_genre_id: genre })),
        },
      });
    });
    const { fetchChannels } = await import("./stalker");
    const chans = await fetchChannels(P, ["1", "2", "3"]);
    expect(chans.length).toBe(TOTAL);
    expect(failedOnce).toBe(true);
    // Page 300 was asked for twice and page 1 of genre 1 only once: the walk
    // was not restarted.
    expect(calls.filter((c) => c.genre === "1" && c.page === 300).length).toBe(2);
    expect(calls.filter((c) => c.genre === "1" && c.page === 1).length).toBe(1);
  });
});
