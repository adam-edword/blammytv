/**
 * Cards cleared from Continue Watching whose clear the service that holds
 * their resume point (AIOStreams, Jellyfin or Trakt) may not have taken. Without
 * this the next sync reads the point and adds the card back.
 *
 * A key is `<service>|<title id>|<episode id>` (Trakt clears a whole title, so
 * its episode part is empty) and carries the time of the clear. Written BEFORE
 * the clear is sent, so a failure, a crash or a sync already under way (which
 * read its Resume list before the clear) all find it. The merges hold back only
 * a point whose own time (`paused_at`, `LastPlayedDate`) is at or before the
 * clear: a newer one is somebody watching elsewhere, and comes in.
 *
 * A clear the service took is marked landed, not dropped: a sync that started
 * before it read the point and still needs the key at its merge. The next
 * sync to start after it drops it. A key that did not land is retried by the
 * next sync, and dropped once the service no longer lists the point.
 *
 * shortcut: a point is compared by the server's clock against this PC's, so a
 * skew of more than the gap between a clear and the next watch elsewhere can let
 * an old point in or hold a new one back. Upgrade if it is ever seen.
 */

import { loadList, save } from "../../lib/storage";
import { loadWatching } from "./watching";

export type ClearSvc = "aio" | "jf" | "trakt";

interface Rec {
  k: string;
  /** When the card was cleared, ms. */
  at: number;
  /** When the service took the clear, ms. Absent while it has not. */
  landed?: number;
}

const KEY = "unclearedCards";
const VERSION = 2;

const isRec = (x: unknown): x is Rec =>
  typeof x === "object" && x !== null && typeof (x as Rec).k === "string" && Number.isFinite((x as Rec).at);

export const unclearedKey = (svc: ClearSvc, id: string, episodeId?: string): string => `${svc}|${id}|${episodeId ?? ""}`;

const loadRecs = (): Rec[] => loadList(KEY, VERSION, isRec);
const saveRecs = (recs: Rec[]): void => save(KEY, VERSION, recs.slice(-200));

/** The keys whose clear has not landed. */
export const loadUncleared = (): string[] => loadRecs().filter((r) => r.landed === undefined).map((r) => r.k);

/** Cleared at `at`, not yet sent. A key already held takes the newer time. */
export function noteUncleared(keys: readonly string[], at: number = Date.now()): void {
  if (!keys.length) return;
  const mine = new Set(keys);
  saveRecs([...loadRecs().filter((r) => !mine.has(r.k)), ...[...mine].map((k) => ({ k, at }))]);
}

/** The service took these clears. */
export function clearLanded(keys: readonly string[]): void {
  if (!keys.length) return;
  const mine = new Set(keys);
  const now = Date.now();
  saveRecs(loadRecs().map((r) => (mine.has(r.k) ? { ...r, landed: now } : r)));
}

function dropUncleared(keys: readonly string[]): void {
  if (!keys.length) return;
  const gone = new Set(keys);
  saveRecs(loadRecs().filter((r) => !gone.has(r.k)));
}

/** Signed out of a service: its keys go, or the next account would be sent them. */
export function forgetUncleared(svc: ClearSvc): void {
  saveRecs(loadRecs().filter((r) => !r.k.startsWith(`${svc}|`)));
}

/**
 * What a merge holds back, key → the time of the clear. `since` is when the
 * sync started, before it read its Resume list: a clear that landed earlier is
 * already in that list, so its key is dropped here, and one that landed later
 * is kept for this merge.
 */
export function unclearedHeld(svc: ClearSvc, since: number): Map<string, number> {
  const recs = loadRecs();
  const keep = recs.filter((r) => !r.k.startsWith(`${svc}|`) || r.landed === undefined || r.landed >= since);
  if (keep.length !== recs.length) saveRecs(keep);
  return new Map(keep.filter((r) => r.k.startsWith(`${svc}|`)).map((r) => [r.k, r.at]));
}

/** Whether a point at `at` (the server's time) is one a clear covers. */
export const isHeld = (held: ReadonlyMap<string, number>, key: string, at: number): boolean => {
  const cleared = held.get(key);
  return cleared !== undefined && at <= cleared;
};

/**
 * Retry one service's failed clears. `listed` is what its Resume list names now
 * (`<id>|<episode id>`, Trakt's `<id>`) and the time of each point; `since` is
 * when this sync started. A key is done when the service has no such point and
 * this sync started after the clear, when the point is newer than the clear
 * (watched elsewhere since), or when the card was played again here. Otherwise
 * `clear` answers whether the service took it; a key it did not take stays.
 */
export async function retryUncleared(
  svc: ClearSvc,
  listed: ReadonlyMap<string, number>,
  since: number,
  clear: (id: string, episodeId: string) => Promise<boolean>,
): Promise<void> {
  const mine = loadRecs().filter((r) => r.k.startsWith(`${svc}|`) && r.landed === undefined);
  if (!mine.length) return;
  const watching = loadWatching();
  const done: string[] = [];
  const landed: string[] = [];
  for (const { k, at } of mine) {
    const [, id = "", ep = ""] = k.split("|");
    const back = watching.some((e) => e.id === id && (!ep || (e.episodeId ?? "") === ep));
    // Trakt names a title alone, the others an episode too.
    const there = listed.get(svc === "trakt" ? id : `${id}|${ep}`);
    if (back || (there === undefined ? since >= at : there > at)) done.push(k);
    else if (there !== undefined && (await clear(id, ep).catch(() => false))) landed.push(k);
  }
  dropUncleared(done);
  clearLanded(landed);
}
