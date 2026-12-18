/**
 * Cards cleared from Continue Watching whose clear did not reach the service
 * that holds their resume point (AIOStreams, Jellyfin or Trakt). Without this
 * the next sync reads the point and adds the card back. The merges skip a key
 * in this set, and the next sync retries the clear and drops the key once it
 * lands, or once the service no longer lists the point.
 *
 * A key is `<service>|<title id>|<episode id>`; Trakt clears a whole title, so
 * its episode part is empty.
 */

import { isString, loadList, save } from "../../lib/storage";
import { loadWatching } from "./watching";

export type ClearSvc = "aio" | "jf" | "trakt";

const KEY = "unclearedCards";
const VERSION = 1;

export const unclearedKey = (svc: ClearSvc, id: string, episodeId?: string): string => `${svc}|${id}|${episodeId ?? ""}`;

export const loadUncleared = (): string[] => loadList(KEY, VERSION, isString);

export function noteUncleared(keys: readonly string[]): void {
  if (!keys.length) return;
  save(KEY, VERSION, [...new Set([...loadUncleared(), ...keys])].slice(-200));
}

function dropUncleared(keys: readonly string[]): void {
  if (!keys.length) return;
  const gone = new Set(keys);
  const left = loadUncleared().filter((k) => !gone.has(k));
  save(KEY, VERSION, left);
}

/**
 * Retry one service's failed clears. `listed` is what its Resume list names now
 * (`<id>|<episode id>`): a key it no longer lists is done. A card played again
 * since is done too, so the retry never wipes the new position. `clear` answers
 * whether the service took the clear; a key it did not take stays for next time.
 */
export async function retryUncleared(
  svc: ClearSvc,
  listed: ReadonlySet<string>,
  clear: (id: string, episodeId: string) => Promise<boolean>,
): Promise<void> {
  const mine = loadUncleared().filter((k) => k.startsWith(`${svc}|`));
  if (!mine.length) return;
  const watching = loadWatching();
  const done: string[] = [];
  for (const k of mine) {
    const [, id = "", ep = ""] = k.split("|");
    const back = watching.some((e) => e.id === id && (!ep || (e.episodeId ?? "") === ep));
    // Trakt names a title alone, the others an episode too.
    const there = listed.has(svc === "trakt" ? id : `${id}|${ep}`);
    if (back || !there) done.push(k);
    else if (await clear(id, ep).catch(() => false)) done.push(k);
  }
  dropUncleared(done);
}
