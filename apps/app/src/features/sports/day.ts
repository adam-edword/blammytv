import type { Game } from "./model";

/**
 * Which games belong to a day, what that day is called, and which game the
 * day is "at" right now.
 *
 * Its own module for two reasons. One is Fast Refresh: a component file
 * that also exports a helper cannot be hot-swapped on its own, the same
 * reason result.ts exists. The other is that these three are the only
 * pieces of the hub with a right answer rather than a look, so they are the
 * pieces worth testing, and a test cannot reach into a component file.
 */

/**
 * The games that actually belong to a day, in kick-off order.
 *
 * Asking for a date is not the same as being given it. A league between
 * matchdays answers with its NEXT one whatever you asked for, which is how
 * a Premier League fixture 26 days out turned up under "Today".
 *
 * `keepLive` is for today only: a game that started at 11pm yesterday and
 * is still going is on now, whatever the date on it says.
 *
 * A finished GOLF event is also on its last day. Its `start` is the
 * Thursday, so without this the leaderboard left the board the moment the
 * last putt dropped, on a Sunday, and from Monday the winner was out of
 * reach. Golf only, and only once final: a tennis card is already one per
 * day, and a running or coming event must not turn up on its last day too.
 */
export function onDay(games: Game[], date: Date, keepLive: boolean): Game[] {
  const key = date.toDateString();
  return games
    .filter(
      (g) =>
        g.start.toDateString() === key ||
        (keepLive && g.state === "live") ||
        (g.kind === "field" && g.state === "final" && g.end?.toDateString() === key),
    )
    .sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** ESPN files games by US Eastern date. */
export const ESPN_ZONE = "America/New_York";
/** TheSportsDB dates its darts by the UK day. */
export const DARTS_ZONE = "Europe/London";

/** "2026-12-21": the date it is in `timeZone` at that instant. */
export function zoneDate(timeZone: string, at: number): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return `${p.year}-${p.month}-${p.day}`;
}

/**
 * Every date `timeZone` shows during one LOCAL day, oldest first.
 *
 * A source files its games by its own calendar, so asking it for the
 * viewer's date finds only some of the viewer's day: London's Monday holds
 * the end of Sunday evening in New York, and Sydney's is all of one US date
 * and half of the next. The board asks for each of these and lets `onDay`
 * pick the games that start on the local day.
 *
 * For TODAY the day starts six hours early (or at midnight, if that is
 * earlier): a game running at midnight is filed under the date before, and
 * the board has to keep asking for it until it ends.
 *
 * Sampled by the hour from the start, which cannot miss a date: one lasts
 * at least 23 hours. DST safe because the dates come from Intl, not from
 * adding 24 hours.
 */
export function zoneDates(timeZone: string, day: Date, now = new Date()): string[] {
  const from = new Date(day);
  from.setHours(0, 0, 0, 0);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  let lo = from.getTime();
  if (now.getTime() >= lo && now.getTime() < to.getTime()) {
    lo = Math.min(lo, now.getTime() - 6 * 3600_000);
  }
  const out = new Set<string>();
  for (let t = lo; t < to.getTime(); t += 3600_000) out.add(zoneDate(timeZone, t));
  out.add(zoneDate(timeZone, to.getTime() - 1));
  return [...out];
}

/**
 * What a day's grid is called. The first two get their names; after that a
 * weekday is not enough on its own, because "Wednesday" alone could be any
 * of them.
 *
 * `today` is a parameter so this can be tested without owning the clock.
 */
export function dayLabel(date: Date, today = new Date()): string {
  const midnight = new Date(today);
  midnight.setHours(0, 0, 0, 0);
  const days = Math.round(
    (date.getTime() - midnight.getTime()) / (24 * 3600_000),
  );
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

/**
 * The game the row should open on: whatever is live, and failing that the
 * one that finished most recently, and failing that the next to start.
 *
 * In kick-off order already, so the last final is the latest one.
 */
export function nowish(today: Game[]): Game | undefined {
  return (
    today.find((g) => g.state === "live") ??
    today.filter((g) => g.state === "final").at(-1) ??
    today.find((g) => g.state === "pre")
  );
}

/**
 * How far ahead a game stops being something you can open.
 *
 * Sixteen hours, Adam's number, and it lands where it should: anything
 * later today stays openable, and tomorrow's grid does not.
 */
export const OPEN_LEAD_MS = 16 * 3600_000;

/**
 * Is this game too far away to open?
 *
 * Opening one used to tune the best channel and label the chrome with the
 * fixture, so clicking a game two days out played whatever that network
 * was showing this afternoon under the title of a match that had not
 * happened. The card is careful about this and the destination was not.
 *
 * A card that fails this is not an action yet. It is where a "remind me"
 * will go once notifications exist; until then it simply does not click.
 */
export function tooEarly(game: Game, now = new Date()): boolean {
  return (
    game.state === "pre" &&
    game.start.getTime() - now.getTime() > OPEN_LEAD_MS
  );
}
