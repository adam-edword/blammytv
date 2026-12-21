/**
 * What BlammyTV remembers about Trakt between runs (plan 015). None of it
 * is a credential: the session lives in the OS vault (trakt.rs). This is
 * bookkeeping: when it last synced, the watchlist copy both sides agreed
 * on, Trakt's watched films for the film page's mark (D6), the activity
 * stamps that let a sync skip what has not changed, and the watches that
 * could not be sent yet.
 */

import { load, save } from "../../lib/storage";
import { loadLedger } from "../stream/watched";
import { loadWatching, retiredFromContinue } from "../stream/watching";
import { forgetUncleared } from "../stream/uncleared";
import { withoutTicks, withQueued, type HistoryBody, type Ledger } from "./history";
import type { Snapshot } from "./merge";

export interface TraktLocal {
  /** When the last sync finished, ms. */
  lastSync?: number;
  /** `/sync/last_activities` as of that sync, flattened (`movies.paused_at`
   * → ISO time). A section is fetched only when its stamp moved. */
  activities?: Record<string, string>;
  /** The watchlist copy both sides agreed on (merge.ts). */
  watchlistBase?: Snapshot | null;
  /** Trakt's watched films, IMDb id → when last watched (ms). */
  movies?: Record<string, number>;
  /** The first sync's push of what was watched here has been done. */
  pushedHistory?: boolean;
  /** Watched was read in full (every page, with seasons). Absent on a store
   * from before that, so the first sync on this version reads it once even
   * when no stamp moved. */
  watchedRead?: boolean;
  /** Kept through a sign-out: the IMDb ticks and finished films (id → when)
   * that account already had. The next first push leaves those out, since the
   * ledger keeps them (plan 015 D3) and the next account may be another one.
   * Dropped once that push is done. */
  signedOut?: { ticks: Ledger; films: Record<string, number> };
  /** The last thing that went wrong, said plainly, for Settings. */
  problem?: string;
  /** Titles Trakt refused at a free account's cap, and the cap. */
  capped?: { count: number; limit: number | null };
}

const KEY = "trakt";
const VERSION = 1;
const QUEUE = "traktQueue";

export function loadTrakt(): TraktLocal {
  return load<TraktLocal>(KEY, VERSION, {});
}

export function saveTrakt(patch: Partial<TraktLocal>): TraktLocal {
  const next = { ...loadTrakt(), ...patch };
  save(KEY, VERSION, next);
  return next;
}

/** Bumped by every sign-out, so a sync already under way can tell it has
 * been overtaken and write nothing back into the store it just cleared. */
let forgets = 0;
export const forgetCount = (): number => forgets;

/** What the account being signed out of has. Not a watch still queued, which
 * never reached it, and nothing new when its first push was never done: the
 * ticks here are this PC's own, and signing back in must send them. */
function hadByAccount(): TraktLocal["signedOut"] {
  const local = loadTrakt();
  if (!local.pushedHistory) return local.signedOut;
  const queue = loadQueue();
  const unsent = new Set(queue.flatMap((b) => (b.movies ?? []).map((m) => m.ids.imdb)));
  return {
    ticks: withoutTicks(Object.fromEntries(Object.entries(loadLedger()).filter(([id]) => /^tt\d+$/.test(id))), withQueued({}, queue)),
    films: Object.fromEntries(
      loadWatching()
        .filter((e) => e.kind === "movie" && retiredFromContinue(e) && !unsent.has(e.id))
        .map((e) => [e.id, e.at]),
    ),
  };
}

export function forgetTrakt(): void {
  forgets++;
  save(KEY, VERSION, { signedOut: hadByAccount() });
  save(QUEUE, VERSION, []);
  forgetUncleared("trakt");
}

/** Watches that finished while Trakt could not be reached, each sent later
 * as a history entry dated when it happened. */
export function loadQueue(): HistoryBody[] {
  return load<HistoryBody[]>(QUEUE, VERSION, []);
}

export function queueWatch(body: HistoryBody): void {
  save(QUEUE, VERSION, [...loadQueue(), body].slice(-200));
}

/**
 * Whether Trakt's answer to a watch settles it: it took it (2xx), or it
 * never will (404 it doesn't know the title, 409 it already has this one,
 * 422 the entry is malformed). Those leave the queue. Anything else is
 * "not now" and keeps the watch: no answer, a 5xx, a 408 or 429, a 401 (the
 * session was refused) or a 403 (trakt.rs reads a 403 as Cloudflare's
 * passing challenge, not a verdict). The drain and the live stop share
 * this, so the two never disagree about which watches to keep.
 */
export function settled(status: number): boolean {
  return (status >= 200 && status < 300) || status === 404 || status === 409 || status === 422;
}

/** Take out what was sent, one entry for each. Re-read at the time, so a
 * watch queued while those were on their way stays in. */
export function dropFromQueue(sent: readonly HistoryBody[]): void {
  const left = loadQueue();
  for (const body of sent) {
    const text = JSON.stringify(body);
    const at = left.findIndex((b) => JSON.stringify(b) === text);
    if (at >= 0) left.splice(at, 1);
  }
  save(QUEUE, VERSION, left);
}

/** Said by the sync when it changed anything a screen shows (Continue
 * Watching, the ticks, the Trakt Watchlist), so those screens re-read. */
export const TRAKT_SYNCED = "blammytv:trakt-synced";
