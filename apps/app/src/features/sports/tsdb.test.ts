import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchLeague } from "./espn";
import { league } from "./leagues";
import { isTournament } from "./model";
import { fetchDartsDay, parseDartsDay, resetDartsCache, type RawDartsEvent } from "./tsdb";
import day1 from "./fixtures/pdc-darts-day-2026-12-11.json";
import day2 from "./fixtures/pdc-darts-day-2026-12-12.json";
import day4 from "./fixtures/pdc-darts-day-2026-12-14.json";
import day6 from "./fixtures/pdc-darts-day-2026-12-16.json";
import day7 from "./fixtures/pdc-darts-day-2026-12-17.json";
import day8 from "./fixtures/pdc-darts-day-2026-12-18.json";
import day10 from "./fixtures/pdc-darts-day-2026-12-21.json";

/* Real responses from the free key, saved 2026-12-17. The matches are
 * hand-typed text, so these assert on the source's own noise. */
const ev = (f: { events: unknown[] }) => f.events[0] as RawDartsEvent;
const utc = (s: string) => new Date(s);
/** The day's matches, or a failed test. */
const parse = (f: { events: unknown[] }, now = utc("2026-12-17T00:00:00Z")) => {
  const t = parseDartsDay(ev(f), now);
  if (!t) throw new Error("no tournament");
  return t;
};

describe("parseDartsDay", () => {
  it("reads two sessions at their own times, final and not played", () => {
    const t = parse(day7);
    expect(t.matches).toHaveLength(8);
    expect(t.matches.filter((m) => m.state === "final")).toHaveLength(4);
    expect(t.matches.filter((m) => m.state === "pre")).toHaveLength(4);
    expect(t.matches.slice(0, 4).every((m) => m.start.toISOString() === "2026-12-17T12:30:00.000Z")).toBe(true);
    expect(t.matches.slice(4).every((m) => m.start.toISOString() === "2026-12-17T19:00:00.000Z")).toBe(true);
    expect(t.title).toBe("Paddy Power World Darts Championship Day 7");
    expect(t.venue).toBe("Alexandra Palace");
    expect(t.rounds).toEqual(["Round One"]);
    expect(t.keys).toEqual(["darts/pdc"]);
  });

  it("scores a played match in sets, and the legs in each", () => {
    const m = parse(day7).matches[0];
    expect(m.home.name).toBe("Mensur Suljovic");
    expect(m.away.name).toBe("Stef Kosters");
    expect([m.home.score, m.away.score]).toEqual([3, 0]);
    expect(m.home.sets).toEqual([
      { games: 3, won: true },
      { games: 3, won: true },
      { games: 3, won: true },
    ]);
    expect(m.away.sets?.map((s) => s.games)).toEqual([1, 0, 0]);
    // An unplayed match has no scoreline at all, not a nil.
    const pre = parse(day7).matches[4];
    expect(pre.home.score).toBeUndefined();
    expect(pre.home.sets).toBeUndefined();
  });

  it("reads a day that is all results, and a day that is all to come", () => {
    expect(parse(day2).matches.every((m) => m.state === "final")).toBe(true);
    expect(parse(day2).state).toBe("final");
    // The round, even where the line leads with a date.
    expect(parse(day2).rounds).toEqual(["Round One"]);
    expect(parse(day2).matches.map((m) => m.start.getUTCHours())).toEqual([12, 12, 12, 12, 19, 19, 19, 19]);
    const t = parse(day8);
    expect(t.matches).toHaveLength(8);
    expect(t.matches.every((m) => m.state === "pre")).toBe(true);
    expect(t.state).toBe("pre");
  });

  it("takes the time from the description when there is no session header", () => {
    for (const f of [day1, day4]) {
      const t = parse(f);
      expect(t.matches).toHaveLength(4);
      expect(t.matches.every((m) => m.start.getUTCHours() === 19 && m.start.getUTCMinutes() === 0)).toBe(true);
    }
    expect(parse(day4).start.toISOString()).toBe("2026-12-14T19:00:00.000Z");
  });

  it("reads set scores with or without commas", () => {
    const m = parse(day4).matches[3];
    expect(m.home.name).toBe("Michael Smith");
    expect(m.home.sets).toHaveLength(3);
  });

  it("reads a `v` that has set scores as played, the sets won from the brackets", () => {
    const m = parse(day6).matches.find((x) => x.home.name === "Luke Humphries");
    expect(m?.away.name).toBe("Owen Bates");
    expect(m?.state).toBe("final");
    expect([m?.home.score, m?.away.score]).toEqual([3, 0]);
    expect(m?.home.sets?.map((s) => s.games)).toEqual([3, 3, 3]);
    expect(m?.away.sets?.map((s) => s.games)).toEqual([0, 2, 0]);
    // No set won by either side: nothing to take a winner from.
    const tied = parseDartsDay({ ...ev(day6), strResult: "A One v B Two (2-2)" });
    expect(tied?.matches[0].state).toBe("pre");
  });

  it("reads a session typed with no numbers in front of the lines", () => {
    // Real, 2026-12-21: the evening session had no match numbers, and the
    // day was read as four matches and called final during the session.
    const t = parse(day10, utc("2026-12-21T20:00:00Z"));
    expect(t.matches).toHaveLength(8);
    expect(t.matches.slice(0, 4).every((m) => m.state === "final")).toBe(true);
    // Cross v Pietreczko is a `v` with set scores: played.
    const cross = t.matches.find((m) => m.home.name === "Rob Cross");
    expect([cross?.home.score, cross?.away.score]).toEqual([3, 0]);
    const evening = t.matches.slice(4);
    expect(evening.map((m) => m.home.name)).toEqual([
      "Martin Schindler",
      "Joe Hunt",
      "Luke Humphries",
      "Nathan Aspinall",
    ]);
    expect(evening.every((m) => m.state === "pre" && m.start.toISOString() === "2026-12-21T19:00:00.000Z")).toBe(true);
    // A session in progress reads live, not final.
    expect(t.state).toBe("live");
    expect(t.status).toBe("In Session");
  });

  it("keeps apostrophes and multi-word surnames whole", () => {
    const names = parse(day6).matches.flatMap((m) => [m.home.name, m.away.name]);
    expect(names).toContain("Raymond van Barneveld");
    expect(parse(day7).matches.map((m) => m.home.name)).toContain("Dirk van Duijvenbode");
    expect(parse(day8).matches.flatMap((m) => [m.home.name, m.away.name])).toContain("William O’Connor");
  });

  it("gives every match its own id, and draws it as a match between people", () => {
    const t = parse(day7);
    expect(new Set(t.matches.map((m) => m.id)).size).toBe(8);
    expect(t.matches.every((m) => m.draw && m.leagueKey === "darts/pdc" && m.sport === "darts")).toBe(true);
  });

  it("is live only while a session has begun and still has unplayed matches", () => {
    // The evening session is on and nothing is typed in yet.
    const during = parse(day7, utc("2026-12-17T20:00:00Z"));
    expect(during.state).toBe("live");
    // The status is not a count: the source cannot say how many are on.
    expect(during.status).toBe("In Session");
    // Between sessions, with the afternoon's results in: still to come.
    const between = parse(day7, utc("2026-12-17T15:00:00Z"));
    expect(between.state).toBe("pre");
    expect(between.status).not.toMatch(/live|\d+ /i);
    // Long after the evening began and nothing was ever typed: not live.
    expect(parse(day7, utc("2026-12-18T09:00:00Z")).state).toBe("final");
    // Before anything has started.
    expect(parse(day8, utc("2026-12-17T20:00:00Z")).state).toBe("pre");
    // No match is ever live on its own.
    expect(parse(day7, utc("2026-12-17T20:00:00Z")).matches.some((m) => m.state === "live")).toBe(false);
  });

  it("reads the typo day as finished once it is over, not live forever", () => {
    expect(parse(day6, utc("2026-12-20T00:00:00Z")).state).toBe("final");
  });

  it("gives a day with no clock the date and not a made-up time", () => {
    const bare: RawDartsEvent = { ...ev(day8), strDescriptionEN: "Friday December 18", strResult: "1 A B v C D" };
    const t = parseDartsDay(bare, utc("2026-12-17T00:00:00Z"));
    expect(t?.state).toBe("pre");
    expect(t?.matches[0].status).toMatch(/Dec/);
    expect(t?.matches[0].start.getHours()).toBe(0);
    // It is never "live" at 1am just because midnight has passed.
    expect(parseDartsDay(bare, new Date(2026, 11, 18, 1, 0))?.state).toBe("pre");
  });

  it("skips what it cannot read and never throws", () => {
    for (const junk of ["", "no matches here", "Afternoon Session (1230 GMT)", "1 v", "(((", "\r\n\r\n", "3-0 v 2-1"]) {
      expect(parseDartsDay({ ...ev(day7), strResult: junk })).toBeNull();
    }
    expect(parseDartsDay({ ...ev(day7), strResult: null })).toBeNull();
    expect(parseDartsDay({} as RawDartsEvent)).toBeNull();
    expect(parseDartsDay({ ...ev(day7), dateEvent: "soon" })).toBeNull();
    // One bad line among good ones costs only that line.
    const mixed = parseDartsDay({ ...ev(day7), strResult: "garbage\r\n1 A One 3-0 B Two (3-0, 3-0, 3-0)\r\n??" });
    expect(mixed?.matches).toHaveLength(1);
  });
});

describe("the darts fetch", () => {
  const real = globalThis.fetch;
  beforeEach(() => resetDartsCache());
  afterEach(() => {
    globalThis.fetch = real;
    vi.useRealTimers();
  });
  const answer = (body: unknown, status = 200) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status }));

  it("routes a darts path to TheSportsDB and never to ESPN", async () => {
    const f = answer(day7);
    globalThis.fetch = f as unknown as typeof fetch;
    const games = await fetchLeague("darts/pdc", { date: new Date(2026, 11, 17) });
    expect(f).toHaveBeenCalledTimes(1);
    const url = String((f.mock.calls[0] as unknown[])[0]);
    expect(url).toBe("https://www.thesportsdb.com/api/v1/json/123/eventsday.php?d=2026-12-17&s=Darts");
    expect(url).not.toMatch(/espn/);
    expect(games).toHaveLength(1);
    expect(isTournament(games[0])).toBe(true);
  });

  it("asks nothing for a bare or windowed ask, which TheSportsDB cannot answer", async () => {
    const f = answer(day7);
    globalThis.fetch = f as unknown as typeof fetch;
    expect(await fetchLeague("darts/pdc")).toEqual([]);
    expect(await fetchLeague("darts/pdc", { ahead: true, withinDays: 14 })).toEqual([]);
    expect(f).not.toHaveBeenCalled();
  });

  it("rejects when it fails, so the board counts darts as failed and asks again", async () => {
    globalThis.fetch = answer({}, 429) as unknown as typeof fetch;
    await expect(fetchDartsDay(new Date(2026, 11, 17))).rejects.toThrow();
    resetDartsCache();
    globalThis.fetch = (async () => {
      throw new TypeError("network");
    }) as unknown as typeof fetch;
    await expect(fetchDartsDay(new Date(2026, 11, 17))).rejects.toThrow();
    resetDartsCache();
    globalThis.fetch = (async () => new Response("<html>", { status: 200 })) as unknown as typeof fetch;
    await expect(fetchDartsDay(new Date(2026, 11, 17))).rejects.toThrow();
    // Through fetchLeague too, which is what fetchBoard settles: a rejection
    // there is what puts darts on its failed (retry) list.
    resetDartsCache();
    globalThis.fetch = answer({}, 429) as unknown as typeof fetch;
    await expect(fetchLeague("darts/pdc", { date: new Date(2026, 11, 17) })).rejects.toThrow();
  });

  it("keeps only PDC events, and answers a null list as a quiet day", async () => {
    globalThis.fetch = answer({ events: [{ ...ev(day7), idLeague: "4561" }] }) as unknown as typeof fetch;
    expect(await fetchDartsDay(new Date(2026, 11, 17))).toEqual([]);
    resetDartsCache();
    globalThis.fetch = answer({ events: null }) as unknown as typeof fetch;
    expect(await fetchDartsDay(new Date(2026, 11, 17))).toEqual([]);
  });

  it("asks a past date once and today at most every five minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17, 12, 0));
    const f = answer(day7);
    globalThis.fetch = f as unknown as typeof fetch;
    // Days over, not hours: see the next test for a date only just past.
    const past = new Date(2026, 11, 12);
    const today = new Date(2026, 11, 17);
    await fetchDartsDay(past);
    await fetchDartsDay(today);
    expect(f).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date(2026, 11, 17, 12, 4));
    await fetchDartsDay(past);
    await fetchDartsDay(today);
    expect(f).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date(2026, 11, 17, 12, 6));
    await fetchDartsDay(past);
    await fetchDartsDay(today);
    // Today again; the past date never.
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("does not keep an answer fetched while its date was still running", async () => {
    // Fetched mid-session, the answer reads "In Session" with no results.
    // Once the date was past it was kept for good, so the app left open
    // overnight showed that for the rest of the run. Results are typed late,
    // so only an answer from 36 hours after the date ended is final.
    vi.useFakeTimers();
    const f = answer(day7);
    globalThis.fetch = f as unknown as typeof fetch;
    const date = new Date(2026, 11, 17);
    vi.setSystemTime(new Date("2026-12-17T20:00:00Z"));
    await fetchDartsDay(date);
    expect(f).toHaveBeenCalledTimes(1);
    // The next morning: the date is past, and the answer is not settled.
    vi.setSystemTime(new Date("2026-12-18T10:00:00Z"));
    await fetchDartsDay(date);
    expect(f).toHaveBeenCalledTimes(2);
    // Still inside the 36 hours after the date's end.
    vi.setSystemTime(new Date("2026-12-19T11:00:00Z"));
    await fetchDartsDay(date);
    expect(f).toHaveBeenCalledTimes(3);
    // Past them: asked once more, and that answer is kept.
    vi.setSystemTime(new Date("2026-12-19T13:00:00Z"));
    await fetchDartsDay(date);
    expect(f).toHaveBeenCalledTimes(4);
    vi.setSystemTime(new Date("2026-12-25T13:00:00Z"));
    await fetchDartsDay(date);
    expect(f).toHaveBeenCalledTimes(4);
  });

  it("does not hammer after a failure, and asks again after a minute", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 17, 12, 0));
    const f = answer({}, 429);
    globalThis.fetch = f as unknown as typeof fetch;
    const today = new Date(2026, 11, 17);
    await fetchDartsDay(today).catch(() => {});
    await fetchDartsDay(today).catch(() => {});
    expect(f).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date(2026, 11, 17, 12, 1, 1));
    await fetchDartsDay(today).catch(() => {});
    expect(f).toHaveBeenCalledTimes(2);
  });

  it("is in the catalog under Darts, with the PDC badge", () => {
    const l = league("darts/pdc");
    expect(l?.label).toBe("PDC");
    expect(l?.name).toBe("PDC Darts");
    expect(l?.logo).toMatch(/^https:\/\/r2\.thesportsdb\.com\//);
  });
});
