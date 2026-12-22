import { driverCode } from "./driverCode";
import { formatClock } from "../../lib/time";
import { loadClockFormat } from "../settings/clockFormat";
import type { Competitor, Fixture, Game, GameState, Tournament } from "./model";

/**
 * Darts, from TheSportsDB. The one league here that does not come from ESPN.
 *
 * WHY A SECOND SOURCE. ESPN's core API lists 17 sports and darts is not one
 * (leagues.ts has the history). TheSportsDB is a free community database
 * with a documented key (`123`, the free one; the old `3` answers 403) and
 * open CORS, so this runs in the webview like espn.ts does.
 *
 * WHAT IT HAS, measured 2026-12-17 on the free key. One event per
 * tournament DAY ("Paddy Power World Darts Championship Day 7"), no TV
 * station, a venue. The matches are not fields: they are hand-typed text in
 * `strResult`, filled in after matches finish. So this source has NO LIVE
 * DATA. A match with a score is final and one without is not played; nothing
 * here is ever "live" per match, and the day reads live only while a
 * session has started and still has unplayed matches (see dayState).
 *
 * `eventsnextleague` answers one event on the free key and `eventsseason`
 * caps at 15, so the day query is the only one worth building on. 30
 * requests a minute is the free limit; the board asks one per date it
 * shows, cached below.
 *
 * Shaped as a Tournament, one per day, same as a tennis day: the card counts
 * the matches and opening it lists them. See toTournaments in espn.ts.
 */

const BASE = "https://www.thesportsdb.com/api/v1/json/123/eventsday.php";

/** PDC Darts. BDO (4561) has no events. */
const PDC_LEAGUE_ID = "4554";

/** The catalog path (leagues.ts). */
export const DARTS_PATH = "darts/pdc";

/** Is this catalog path served from here rather than ESPN? */
export function dartsPath(path: string): boolean {
  return path.startsWith("darts/");
}

/** Only the fields read. The rest of the response is ignored. */
export interface RawDartsEvent {
  idEvent?: string;
  idLeague?: string;
  strEvent?: string;
  /** The day, "2026-12-17". The source's `strTime` is always 00:00:00. */
  dateEvent?: string;
  /** Prose, and the only place some days carry a time: "Monday December 14
   * (1900 GMT)" and the round, "Round One x8". */
  strDescriptionEN?: string | null;
  /** The matches, as typed. See parseMatches. */
  strResult?: string | null;
  strVenue?: string | null;
}

/** How long a session is taken to run. A match still unplayed this long
 * after its session began is the source being slow, not a match on now. */
const SESSION_MS = 6 * 3600_000;

/**
 * `1 Luke Littler 3-0 Christian Kist (3-0, 3-1, 3-2)`, `5 A v B`, or the
 * same with no number in front: the session typed live on 2026-12-21 had
 * none, and a line needing one read as a day with half its matches. A name
 * starts with a non-digit, so a bare `3-0 v 2-1` still is not a match.
 */
const MATCH = /^(?:\d+\s+)?(\D.*?)\s+(?:(\d+)\s*-\s*(\d+)|v|vs\.?)\s+(\D.*?)\s*(?:\(([^)]*)\))?\s*$/i;
/** `Afternoon Session (1230 GMT)`. */
const SESSION = /\bSession\s*\((\d{2})(\d{2})\s*GMT\)/i;
/** A bare `(1900 GMT)`, as the description gives it. */
const GMT = /\((\d{2})(\d{2})\s*GMT\)/i;
/** The round, ending a line of the description: `Round One x8`, or after a
 * date, `Saturday December 12, Round One x8`. */
const ROUND = /((?:Round|Last)\s+\w+|Quarter-?finals?|Semi-?finals?|Final)\s*x\s*\d+\s*$/i;

interface Played {
  a: string;
  b: string;
  /** Sets won each, absent when the match is not played. */
  score?: [number, number];
  /** Legs in each set, only where the line gave them. */
  legs?: [number, number][];
  /** Minutes after midnight UTC, or undefined where the source gave none. */
  at?: number;
}

/** "(3-1, 3-0 3-0)" as pairs; commas are optional in what people type. */
function legsOf(text: string | undefined): [number, number][] | undefined {
  const pairs = [...(text ?? "").matchAll(/(\d+)\s*-\s*(\d+)/g)].map(
    (m) => [Number(m[1]), Number(m[2])] as [number, number],
  );
  return pairs.length > 0 ? pairs : undefined;
}

/** A GMT time as minutes, or undefined for anything that is not a clock. */
function minutes(h: string, m: string): number | undefined {
  const hh = Number(h);
  const mm = Number(m);
  return hh < 24 && mm < 60 ? hh * 60 + mm : undefined;
}

/**
 * The matches out of the typed text. TOLERANT: a line it cannot read is
 * skipped, never a throw.
 *
 * A session header sets the time for the lines under it; before any header
 * (or under one with no time) the description's own `(HHMM GMT)` is used.
 * `v` is not played. A `v` WITH set scores after it is a typo seen in the
 * wild (`Humphries v Bates (3-0 3-2 3-0)`, `Cross v Pietreczko (3-2 3-2
 * 3-1)`) and IS played: the brackets are the legs of each set, so the sets
 * won come from them. Tied or with no set won, it is still not played.
 */
function parseMatches(result: string, fallback: number | undefined): Played[] {
  const out: Played[] = [];
  let at = fallback;
  for (const raw of result.split(/\r?\n/)) {
    const line = raw.trim();
    const head = SESSION.exec(line);
    if (head) {
      at = minutes(head[1], head[2]) ?? fallback;
      continue;
    }
    if (/session/i.test(line) && !/^\d/.test(line)) {
      at = fallback;
      continue;
    }
    const m = MATCH.exec(line);
    if (!m) continue;
    const legs = legsOf(m[5]);
    let score: [number, number] | undefined =
      m[2] !== undefined ? [Number(m[2]), Number(m[3])] : undefined;
    if (!score && legs) {
      const a = legs.filter((l) => l[0] > l[1]).length;
      const b = legs.filter((l) => l[1] > l[0]).length;
      if (a !== b) score = [a, b];
    }
    out.push({
      a: m[1].trim(),
      b: m[4].trim(),
      score,
      legs: score ? legs : undefined,
      at,
    });
  }
  return out;
}

function player(name: string, score?: number, legs?: { games: number; won: boolean }[]): Competitor {
  return {
    name,
    abbr: driverCode(name),
    score,
    // The match card draws a scoreline from `sets` and nothing else.
    sets: legs,
  };
}

/** Local midnight of a "YYYY-MM-DD", or null for anything else. */
function dayOf(iso: string | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * One day of the PDC as a Tournament, or null when there is nothing to draw
 * (no readable matches, no date).
 *
 * `now` is a parameter so the day's state can be tested without the clock.
 */
export function parseDartsDay(event: RawDartsEvent, now = new Date()): Tournament | null {
  const day = dayOf(event.dateEvent);
  if (!day || !event.idEvent || !event.strEvent) return null;
  const description = event.strDescriptionEN ?? "";
  const g = GMT.exec(description);
  const fallback = g ? minutes(g[1], g[2]) : undefined;
  const played = parseMatches(event.strResult ?? "", fallback);
  if (played.length === 0) return null;

  const venue = event.strVenue || undefined;
  const timed = (p: Played) => p.at !== undefined;
  const startOf = (p: Played) =>
    p.at === undefined
      ? day
      : new Date(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 0, p.at));
  /** The clock where it is known, else the date, which is golf's answer to
   * "a day with no tee time": say what we know and not a made-up 12:00 AM. */
  const preText = (p: Played) =>
    timed(p)
      ? formatClock(startOf(p), loadClockFormat()).replace(/\s/g, "")
      : day.toLocaleDateString("en-US", { month: "short", day: "numeric" });

  const matches: Fixture[] = played
    .map((p, i): Fixture => {
      const final = p.score !== undefined;
      const sets = (side: 0 | 1) =>
        final
          ? p.legs?.map((l) => ({ games: l[side], won: l[side] > l[1 - side] })) ?? [
              { games: p.score![side], won: p.score![side] > p.score![1 - side] },
            ]
          : undefined;
      return {
        kind: "fixture",
        id: `tsdb-${DARTS_PATH}-${event.idEvent}-${i}`,
        sport: "darts",
        league: "PDC",
        leagueKey: DARTS_PATH,
        state: final ? "final" : "pre",
        start: startOf(p),
        status: final ? "Final" : preText(p),
        venue,
        home: player(p.a, p.score?.[0], sets(0)),
        away: player(p.b, p.score?.[1], sets(1)),
        // What makes the card draw a match between two people (isMatch).
        draw: "PDC",
        broadcasts: [],
        channels: [],
      };
    })
    .sort((a, b) => a.start.getTime() - b.start.getTime());

  const state = dayState(played, now, day);
  const start = matches[0].start;
  const round = description
    .split(/\r?\n/)
    .map((l) => ROUND.exec(l.trim())?.[1])
    .find(Boolean);
  return {
    kind: "tournament",
    id: `tsdb-tournament-${DARTS_PATH}-${event.idEvent}`,
    sport: "darts",
    league: "PDC",
    leagueKey: DARTS_PATH,
    keys: [DARTS_PATH],
    state,
    start,
    status:
      state === "live"
        ? // No count: the source cannot say how many matches are on.
          "In Session"
        : state === "final"
          ? "Final"
          : matches.find((m) => m.state === "pre")?.status ?? "",
    title: event.strEvent,
    matches,
    rounds: round ? [round] : [],
    draws: ["PDC"],
    venue,
    // Nothing names a broadcaster, so the matcher finds nothing and the card
    // says so, as it does for tennis.
    broadcasts: [],
    channels: [],
  };
}

/**
 * Live while a session has begun and still has unplayed matches, within a
 * session's length of starting. Upcoming while anything is still to come
 * (a day with no known clock counts until its date has passed). Otherwise
 * done: a leftover unplayed line on a past day is a typo, not a match.
 */
function dayState(played: Played[], now: Date, day: Date): GameState {
  const open = played.filter((p) => p.score === undefined);
  const t = now.getTime();
  const begun = (p: Played) =>
    p.at !== undefined &&
    (() => {
      const s = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 0, p.at!);
      return s <= t && t < s + SESSION_MS;
    })();
  if (open.some(begun)) return "live";
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const toCome = (p: Played) =>
    p.at === undefined
      ? day.getTime() >= today.getTime()
      : Date.UTC(day.getFullYear(), day.getMonth(), day.getDate(), 0, p.at) > t;
  return open.some(toCome) ? "pre" : "final";
}

/* ------------------------------------------------------------------ */
/* The fetch, and its cache                                            */
/* ------------------------------------------------------------------ */

/** Today and later: asked again no sooner than this. */
const REFRESH_MS = 5 * 60_000;
/** A date's answer is final only if it came this long after the date ended:
 * the results are typed by hand, often hours after the last match. */
const SETTLED_MS = 36 * 3600_000;
/** After a failure (a 429 included): not asked again for this long. */
const RETRY_MS = 60_000;

const cache = new Map<string, { at: number; ok: boolean; games: Promise<Game[]> }>();

/** Test seam: the module holds process-wide state by design. */
export function resetDartsCache(): void {
  cache.clear();
}

/** "2026-12-17" from LOCAL parts, which is the day the board is asking about. */
function isoDay(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/**
 * One date's darts, or nothing.
 *
 * A 429, a dead network or a body that is not the shape REJECTS, the way a
 * failed ESPN league does: fetchBoard counts it as failed and asks again on
 * the next poll, where an empty answer would read as a day with no darts and
 * drop it from polling until the date rolled. The rest of the board is
 * untouched either way (fetchBoard settles each league on its own). A
 * failure is remembered for a minute, so a poll inside it rejects from the
 * cache and a rate limit is not hammered. A date is asked once a session only
 * when the answer was fetched well after it ended (SETTLED_MS: results are
 * typed late, and an answer from mid-session stays "In Session" for good);
 * otherwise at most every five minutes. `signal` only stops THIS caller waiting:
 * the request is shared between callers, so one abort must not poison it.
 */
export async function fetchDartsDay(date: Date, signal?: AbortSignal): Promise<Game[]> {
  const key = isoDay(date);
  const now = Date.now();
  // The date's own end (UK dates, so UTC is close enough against 36 hours).
  const settledAt = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate() + 1) + SETTLED_MS;
  const hit = cache.get(key);
  if (hit && (hit.ok && hit.at >= settledAt ? true : now - hit.at < (hit.ok ? REFRESH_MS : RETRY_MS))) {
    const games = await hit.games;
    return signal?.aborted ? [] : games;
  }
  const entry = { at: now, ok: true, games: Promise.resolve<Game[]>([]) };
  entry.games = (async (): Promise<Game[]> => {
    try {
      const res = await fetch(`${BASE}?d=${key}&s=Darts`, { signal: AbortSignal.timeout(15_000) });
      if (!res.ok) throw new Error(`TheSportsDB: HTTP ${res.status}`);
      const body = (await res.json()) as { events?: RawDartsEvent[] | null };
      const out: Game[] = [];
      for (const e of body.events ?? []) {
        if (e.idLeague !== PDC_LEAGUE_ID) continue;
        const t = parseDartsDay(e);
        if (t) out.push(t);
      }
      return out;
    } catch (e) {
      entry.ok = false;
      throw e;
    }
  })();
  cache.set(key, entry);
  const games = await entry.games;
  return signal?.aborted ? [] : games;
}
