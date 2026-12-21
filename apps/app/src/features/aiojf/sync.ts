/**
 * One sync with AIOStreams (plan 023, A3 and A5): what was watched in its
 * other apps, where you left off, and what is next. It runs at launch, when
 * the window comes back after a while away, and from Sync now.
 *
 * AIOStreams has no "changed since", so every pass reads the lists whole.
 * Every one is a LIST route with `Fields=ProviderIds`: never `GET /Items/{id}`
 * on a film or an episode, which runs AIOStreams' whole stream search, the
 * same work as pressing play. The rules that turn its answers into this
 * app's shapes are pure and tested in rules.ts; this file carries them out
 * and writes down what happened. Each pass, in order:
 *
 *  1. the played marks that could not be sent go first;
 *  2. resume points join Continue Watching (newest wins, D3);
 *  3. the played list, read a page at a time, replaces `aioWatched`, the
 *     AIOStreams ticks (D3);
 *  4. Next Up and Upcoming are stored for the rows under Continue Watching;
 *  5. a card for an episode the played list has, with no resume point left,
 *     was finished elsewhere: it moves to the next episode (rules.ts `retirePlayed`);
 *  6. one log line: counts, and how many items did not decode.
 */

import { useEffect } from "react";
import { isFinished, loadWatching, onWatchingCleared, replaceWatching, type WatchEntry } from "../stream/watching";
import { loadAioWatched, replaceAioWatched } from "../stream/watched";
import { forgetPaused } from "../trakt/sync";
import { clearLanded, isHeld, noteUncleared, retryUncleared, unclearedHeld, unclearedKey } from "../stream/uncleared";
import { TRAKT_SYNCED } from "../trakt/store";
import { scrubbedMessage } from "../../lib/errors";
import { aioCall, readSignIn } from "./account";
import { aiojfStatus } from "./client";
import { packedFor } from "./report";
import { itemRef, mergeAioProgress, playedFrom, resumeFrom, retirePlayed, upNextFrom, type BaseItem, type Resume, type UpNextCard } from "./rules";
import {
  AIOJF_SYNCED,
  dropFromQueue,
  forgetAiojf,
  forgetCount,
  loadAiojf,
  loadQueue,
  playedSettled,
  saveAiojf,
  type AiojfLocal,
} from "./store";

export interface SyncResult {
  ok: boolean;
  /** Something a screen shows changed. */
  changed: boolean;
  problem?: string;
}

/** The most played items one pass reads. AIOStreams reads at most 500 played
 * rows per user (watch-state.ts `listPlayed`) and answers any one request with
 * no more than its `browseLimit`: 250 by default, 100 when the instance sets
 * `maxCatalogItems` to 0 (library.ts). One request is not the whole list, so
 * it is read a page at a time (`readPlayed`). */
export const PLAYED_MAX = 500;
/** Continue Watching keeps 20 (watching.ts), AIOStreams answers 12 unasked. */
const RESUME_LIMIT = "20";
const UP_LIMIT = "20";

/** Send the queued played marks, and answer with the ones AIOStreams settled
 * (store.ts `playedSettled`). The rest stay queued for the next pass. A 401
 * ends it: the rest would all be refused. */
export async function sendQueued(
  queue: readonly string[],
  post: (packedId: string) => Promise<{ status: number } | null>,
): Promise<string[]> {
  const sent: string[] = [];
  for (const id of queue) {
    const r = await post(id).catch(() => null);
    if (r?.status === 401) break;
    if (r && playedSettled(r.status)) sent.push(id);
  }
  return sent;
}

let running: Promise<SyncResult> | null = null;

/** One pass. Concurrent callers share it. Never throws. */
export function syncAiojf(): Promise<SyncResult> {
  if (!running) running = pass().finally(() => (running = null));
  return running;
}

export interface Listed<T = BaseItem> {
  items: T[] | null;
  status: number;
  /** `TotalRecordCount`, when the answer had one. */
  total?: number;
}

async function list(path: string, query: Record<string, string>): Promise<Listed> {
  const r = await aioCall<{ Items?: BaseItem[]; TotalRecordCount?: number }>("GET", path, { query });
  const total = r.data?.TotalRecordCount;
  return {
    items: Array.isArray(r.data?.Items) ? r.data.Items : null,
    status: r.status,
    ...(typeof total === "number" ? { total } : {}),
  };
}

/**
 * The played list, a page at a time: `StartIndex` from 0, each page's items
 * added, until a page comes back empty, the total is reached, or `PLAYED_MAX`
 * items are in. A page that fails ends the read with no list at all, never a
 * partial one: the caller replaces the ledger whole, and the missing pages
 * would un-tick everything past them.
 */
export async function readPlayed<T = BaseItem>(
  page: (startIndex: number, limit: number) => Promise<Listed<T>>,
  /** How many to stop at, and how many to ask for in one request. */
  { max = PLAYED_MAX, chunk = Infinity }: { max?: number; chunk?: number } = {},
): Promise<Listed<T> & { capped?: boolean }> {
  const items: T[] = [];
  let status = 200;
  let total: number | undefined;
  while (items.length < max) {
    const r = await page(items.length, Math.min(chunk, max - items.length));
    status = r.status;
    if (!r.items) return { items: null, status };
    items.push(...r.items);
    total = r.total ?? total;
    if (r.items.length === 0 || (total !== undefined && items.length >= total)) break;
  }
  // Stopped at `max` with more behind it: the caller says so.
  const capped = items.length >= max && (total === undefined || total > max);
  return { items: items.slice(0, max), status, ...(capped ? { capped } : {}) };
}

/** What did not decode: not a film, a show or an episode in this app's ids. */
const undecoded = (items: readonly BaseItem[]) => items.filter((i) => itemRef(i) === null).length;

async function pass(): Promise<SyncResult> {
  // Also brings the sign-in this device holds (plan 024) in step with it.
  const status = await readSignIn();
  if (!status.connected) {
    // The vault is empty but this device still holds an account's data: the
    // token was dropped outside the app (or a 401 was missed).
    if (status.supported && (loadAiojf().lastSync || loadQueue().length)) {
      forgetAiojf();
      window.dispatchEvent(new Event(AIOJF_SYNCED));
    }
    return { ok: false, changed: false, problem: "not connected" };
  }
  // A sign-out while this pass waits on AIOStreams: stop, and write nothing
  // back into the store it just cleared.
  const gen = forgetCount();
  const gone = () => forgetCount() !== gen;
  const overtaken: SyncResult = { ok: false, changed: false, problem: "signed out" };
  // The token already names the user; the id rides along as Jellyfin apps send it.
  const user: Record<string, string> = status.userId ? { userId: status.userId } : {};
  const fields: Record<string, string> = { Fields: "ProviderIds" };
  let changed = false;
  let watchingChanged = false;
  let problem: string | undefined;
  const note = (what: string, status: number) => {
    problem ??= status === 401 ? "Signed out of AIOStreams" : `AIOStreams answered ${status} for ${what}`;
  };
  try {
    // 1. Marks that could not be sent go first, so the played list that
    // comes back includes them.
    const queue = loadQueue();
    if (queue.length) {
      const sent = await sendQueued(queue, (id) => aioCall("POST", `/UserPlayedItems/${id}`));
      if (gone()) return overtaken;
      dropFromQueue(sent);
    }

    // 2. Where you left off.
    const started = Date.now();
    const resume = await list("/UserItems/Resume", { ...user, ...fields, Limit: RESUME_LIMIT });
    if (gone()) return overtaken;
    if (resume.status === 401) return fail("Signed out of AIOStreams");
    let skipped = 0;
    let resumed = 0;
    let points: Resume[] | undefined;
    if (resume.items) {
      points = resumeFrom(resume.items, Date.now());
      resumed = points.length;
      skipped += undecoded(resume.items);
      // Cleared here and not taken yet, or taken since this list was read:
      // retried, and its points from before the clear kept off the list
      // (stream/uncleared.ts).
      const at = new Map(points.map((p) => [`${p.id}|${p.episodeId ?? ""}`, p.at] as const));
      await retryUncleared("aio", at, started, async (id, ep) => {
        const p = points?.find((x) => x.id === id && (x.episodeId ?? "") === ep);
        return !!p && (await clearOne(p, status.base)) !== false;
      });
      if (gone()) return overtaken;
      const held = unclearedHeld("aio", started);
      const now = loadWatching();
      const next = mergeAioProgress(
        now,
        points.filter((p) => !isHeld(held, unclearedKey("aio", p.id, p.episodeId), p.at)),
      );
      if (JSON.stringify(next) !== JSON.stringify(now)) {
        replaceWatching(next);
        watchingChanged = true;
        changed = true;
      }
    } else note("what you were watching", resume.status);

    // 3. What was watched. Replaced whole, so un-marking elsewhere un-ticks.
    const played = await readPlayed((startIndex, limit) =>
      list("/Items", {
        ...user,
        ...fields,
        Recursive: "true",
        IsPlayed: "true",
        IncludeItemTypes: "Movie,Episode",
        StartIndex: String(startIndex),
        Limit: String(limit),
      }),
    );
    if (gone()) return overtaken;
    if (played.status === 401) return fail("Signed out of AIOStreams");
    let ticks = 0;
    let films = 0;
    let ledger: { episodes: Record<string, string[]>; films: string[] } | undefined;
    if (played.items) {
      const p = playedFrom(played.items);
      ledger = { episodes: p.episodes, films: p.films };
      skipped += p.skipped;
      films = p.films.length;
      ticks = Object.values(p.episodes).reduce((n, l) => n + l.length, 0);
      if (replaceAioWatched({ episodes: p.episodes, films: p.films })) changed = true;
    } else note("what you watched", played.status);

    // 4. What is next. Kept for the home rows, with the base their art is
    // fetched from (images need no token).
    // EnableResumable=false: an episode you are part way through is
    // Continue Watching's, and the server would list it here too (it reads
    // the flag, default true: library.ts, /Shows/NextUp). AIOStreams' own
    // client asks the same.
    const nextUp = await list("/Shows/NextUp", { ...user, ...fields, Limit: UP_LIMIT, EnableResumable: "false" });
    const upcoming = await list("/Shows/Upcoming", { ...user, ...fields, Limit: UP_LIMIT });
    if (gone()) return overtaken;
    if (nextUp.status === 401 || upcoming.status === 401) return fail("Signed out of AIOStreams");
    const patch: Partial<AiojfLocal> = {};
    let ups = 0;
    let upNext: UpNextCard[] | undefined;
    if (nextUp.items) {
      upNext = upNextFrom(nextUp.items);
      patch.nextUp = upNext;
      ups += patch.nextUp.length;
      skipped += undecoded(nextUp.items);
    } else note("Next Up", nextUp.status);
    if (upcoming.items) {
      patch.upcoming = upNextFrom(upcoming.items);
      ups += patch.upcoming.length;
      // A film that premieres ahead is not an episode and has no card; it did
      // decode, so only the episodes are counted against.
      skipped += undecoded(upcoming.items.filter((i) => i.Type === "Episode"));
    } else note("Upcoming", upcoming.status);
    if (status.base) patch.base = status.base;
    const prev = loadAiojf();
    const rows = (l: Partial<AiojfLocal>) => JSON.stringify([l.nextUp, l.upcoming, l.base]);
    if (rows({ ...prev, ...patch }) !== rows(prev)) changed = true;
    saveAiojf({ ...patch, lastSync: Date.now(), problem });

    // 5. Finished elsewhere: only when Resume, the played list and Next Up all
    // read in this pass.
    if (points && ledger && nextUp.items && upNext) {
      const now = loadWatching();
      const r = retirePlayed(
        now,
        ledger,
        new Set(points.map((p) => `${p.id}|${p.episodeId ?? ""}`)),
        upNext,
        Date.now(),
        (e) => e.from !== "jf",
      );
      if (JSON.stringify(r.entries) !== JSON.stringify(now)) {
        replaceWatching(r.entries);
        watchingChanged = true;
        changed = true;
        // Or the next Trakt sync brings the old position back.
        const old = [...r.moved, ...r.left].filter((e) => e.trakt);
        if (old.length) void forgetPaused(old).catch(() => {});
      }
    }

    // 6. What it did, for a first run to read: how many items AIOStreams had
    // that this app has no id for, and how many plays could not be reported.
    console.info(
      `[aiojf] sync: ${resumed} resume, ${ticks} episodes and ${films} films played, ${ups} next up and upcoming; ` +
        `${skipped} didn't decode, ${loadAiojf().unpackable ?? 0} plays had no id to report`,
    );

    if (watchingChanged) window.dispatchEvent(new Event(TRAKT_SYNCED));
    window.dispatchEvent(new Event(AIOJF_SYNCED));
    return { ok: !problem, changed, ...(problem ? { problem } : {}) };
  } catch (e) {
    return fail(scrubbedMessage(e));
  }

  function fail(why: string): SyncResult {
    if (gone()) return overtaken;
    saveAiojf({ problem: why });
    if (watchingChanged) window.dispatchEvent(new Event(TRAKT_SYNCED));
    window.dispatchEvent(new Event(AIOJF_SYNCED));
    return { ok: false, changed, problem: why };
  }
}

/**
 * Clear AIOStreams' resume point for the cards cleared here, or the next sync
 * brings them back (as trakt/sync.ts `forgetPaused` does for Trakt: a card
 * cleared here clears there). A stop at position 0 is how a Jellyfin client
 * clears one, and AIOStreams records it as that (playstate.ts, local-provider.ts
 * `stopPatch`). The id is the episode's for a show, else the title's.
 *
 * Never for a finished card, one with no position, or one AIOStreams has as
 * played: a stop below the line writes `played: false`, and a played mark is
 * never removed from here (plan 023, D3). Best effort: a
 * failure is silent, and nothing goes out when not signed in.
 */
export async function forgetResume(gone: readonly WatchEntry[]): Promise<void> {
  // Only a card with a position to clear. One AIOStreams counts as played is
  // left alone too: a stop at 0 on it would un-play it there (D3).
  const played = loadAioWatched();
  const playedThere = (e: WatchEntry) =>
    e.episodeId ? (played.episodes[e.id] ?? []).includes(e.episodeId) : played.films.includes(e.id);
  const open = gone.filter((e) => !!e.posSec && !isFinished(e) && !playedThere(e));
  if (!open.length) return;
  const status = await aiojfStatus();
  if (!status.connected) return;
  // Written before the clears go out, and kept for a sync that read its list
  // before them (stream/uncleared.ts). One AIOStreams did not take stays off
  // Continue Watching until a sync clears it.
  const keyOf = (e: WatchEntry) => unclearedKey("aio", e.id, e.episodeId);
  noteUncleared(open.map(keyOf));
  for (const e of open) if ((await clearOne(e, status.base)) !== false) clearLanded([keyOf(e)]);
}

/** Post position 0 for one card. False when AIOStreams did not take it (no
 * answer, or an answer that is not "done" or "never will"); null when the id
 * cannot be packed, so there is nothing to clear. */
async function clearOne(
  e: Pick<WatchEntry, "id" | "kind" | "episodeId" | "season">,
  base: string | undefined,
): Promise<boolean | null> {
  const id = packedFor(
    { itemId: e.id, kind: e.episodeId || e.kind === "series" ? "series" : "movie", episodeId: e.episodeId, season: e.season },
    base,
  );
  if (!id) return null;
  const r = await aioCall("POST", `/UserItems/${id}/UserData`, { body: { PlaybackPositionTicks: 0 } }).catch(() => null);
  return !!r && playedSettled(r.status);
}

/** How long away before coming back syncs again. */
const AWAY_MS = 15 * 60_000;

/** Sync at launch and when the window comes back after a while. Mounted once,
 * at the root. Does nothing until AIOStreams' sync is connected. */
export function useAiojfSync(): void {
  useEffect(() => {
    void syncAiojf();
    const onFocus = () => {
      const last = loadAiojf().lastSync ?? 0;
      if (Date.now() - last > AWAY_MS) void syncAiojf();
    };
    // A card cleared here: its resume point goes on AIOStreams too.
    const offCleared = onWatchingCleared((gone) => void forgetResume(gone).catch(() => {}));
    window.addEventListener("focus", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      offCleared();
    };
  }, []);
}
