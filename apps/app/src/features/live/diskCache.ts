import { seal } from "../xtvod/disk";
import type { LiveData, Programme } from "./model";

/**
 * Disk persistence for the live catalog (IndexedDB): lets a fresh app launch
 * hydrate the guide instantly from the last successful load — Telly-style —
 * while a background refresh replaces it. IDB's structured clone stores the
 * programmes Map and Dates natively (no JSON round-trip of a ~15MB graph).
 *
 * One record, overwritten on every save (its guides in chunk records beside
 * it, see CHUNK, all replaced in one transaction); the caller's cache key (playlist
 * config fingerprint) rides along, so a config change reads as a miss and
 * nothing stale survives a playlist edit. The key holds an Xtream server, user
 * name and password, so the record keeps a SHA-256 of it (xtvod/disk.ts `seal`)
 * and never the key: a read for another key is a miss, as before. 1.0.1 and
 * earlier kept the key itself; such a record matches nothing, and `diskPrune`
 * drops it. The catalog itself is not secret-free: an M3U channel keeps its
 * stream URL, which can carry a user name and password, so `diskPrune` taking
 * a deleted playlist's record is what clears those. Every path degrades to
 * null/no-op (node tests have no indexedDB;
 * private-mode browsers may reject opens).
 */

const DB = "blammytv";
const STORE = "liveCache";
const RECORD = "live";
const DB_VERSION = 1;
/** Channels' guides per record. One structured clone of a 50,000-channel
 * guide (500,000 programmes) held the page for ~0.6s in Chromium, a write and
 * a read each, so the programmes sit in records of this many channels and the
 * page clones one per task. */
const CHUNK = 2000;
const chunkKey = (i: number) => `${RECORD}:guide${i}`;

export interface DiskCached {
  /** The caller's key. On disk it is `seal(key)`; what is handed back is the
   * key it was asked for. */
  key: string;
  /** The ids of the playlists the catalog was built from, for `diskPrune`. Not
   * secret. Absent on a record from before the prune. */
  ids?: string[];
  at: number;
  data: LiveData;
  /** Its programmes were normalized before the write (v0.10.62 on), so a
   * hydrate needn't do it again. Absent on older records. */
  normalized?: true;
}

/** What is stored under RECORD: a DiskCached whose programmes sit in
 * `chunks` records of their own (`live:guide0`, ...), the Map here left empty.
 * Absent on a record written whole, which still reads. */
type Stored = DiskCached & { chunks?: number };
type GuideChunk = [string, Programme[]][];

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE))
          req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Short non-reversible digest of a cache key. The key fingerprints the
 * playlist config, which for Xtream includes the SERVER, USERNAME and
 * PASSWORD, so the key itself must never reach the console. The digest is
 * enough to answer the only question worth asking: is the fingerprint
 * stable across launches, or is it changing and missing every time? */
function digest(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export async function diskGet(key: string): Promise<DiskCached | null> {
  const want = await seal(key);
  if (!want) return null;
  const db = await openDb();
  if (!db) {
    console.info("[live-cache] no IndexedDB available — disk cache disabled");
    return null;
  }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const store = tx.objectStore(STORE);
      const rq = store.get(RECORD);
      const fail = () => {
        resolve(null);
        db.close();
      };
      rq.onsuccess = () => {
        const v = rq.result as Stored | undefined;
        const hit = !!v && v.key === want;
        const finish = () => {
          console.info(
            !v
              ? `[live-cache] MISS: nothing stored yet (want key ${digest(key)})`
              : hit
                ? `[live-cache] HIT: ${Math.round((Date.now() - v.at) / 60000)}min old, ` +
                  `${v.data.channels.length} channels, ${v.data.programmes.size} guides`
                : `[live-cache] MISS: stored key ${digest(v.key)} != wanted ${digest(key)} ` +
                  `— the playlist fingerprint changed, so every launch re-downloads`,
          );
          resolve(hit ? { ...v, key } : null);
          db.close();
        };
        if (!hit || !v.chunks) return finish();
        // One chunk per request: each clone lands in a task of its own.
        const n = v.chunks;
        const programmes = new Map<string, Programme[]>();
        const next = (i: number) => {
          if (i === n) {
            v.data.programmes = programmes;
            return finish();
          }
          const cr = store.get(chunkKey(i));
          cr.onsuccess = () => {
            const part = cr.result as GuideChunk | undefined;
            if (!part) return fail(); // a chunk gone: no hit, and the next write replaces it
            for (const [id, list] of part) programmes.set(id, list);
            next(i + 1);
          };
          cr.onerror = fail;
        };
        next(0);
      };
      rq.onerror = fail;
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function diskPut(record: DiskCached): Promise<void> {
  const sealed = await seal(record.key);
  if (!sealed) {
    console.warn("[live-cache] write SKIPPED, no SubtleCrypto here, so the guide will re-download on every launch");
    return;
  }
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const t0 = Date.now();
    try {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      // One transaction, so the old record and its chunks go and the new ones
      // land together; the puts chain on each success so each clone is a task
      // of its own, and the record that names them goes last.
      const entries = [...record.data.programmes];
      const chunks = Math.ceil(entries.length / CHUNK);
      const meta: Stored = { ...record, key: sealed, data: { ...record.data, programmes: new Map() }, chunks };
      store.clear();
      const next = (i: number) => {
        if (i === chunks) return void store.put(meta, RECORD);
        store.put(entries.slice(i * CHUNK, (i + 1) * CHUNK), chunkKey(i)).onsuccess = () => next(i + 1);
      };
      next(0);
      tx.oncomplete = () => {
        console.info(
          `[live-cache] wrote ${record.data.channels.length} channels + ` +
            `${record.data.programmes.size} guides in ${Date.now() - t0}ms ` +
            `(key ${digest(record.key)})`,
        );
        db.close();
        resolve();
      };
      // Loudly. A silent failure here is indistinguishable from a cache that
      // works, and the symptom is re-downloading the whole guide on every
      // single launch. QuotaExceededError is the one to expect: a big
      // provider's parsed guide is a large structured clone.
      tx.onerror = () => {
        console.warn(
          "[live-cache] WRITE FAILED — the guide will re-download on every " +
            "launch:",
          tx.error?.name ?? "unknown",
          tx.error?.message ?? "",
        );
        db.close();
        resolve();
      };
      tx.onabort = () => {
        console.warn(
          "[live-cache] write ABORTED — the guide will re-download on every " +
            "launch:",
          tx.error?.name ?? "unknown",
        );
        db.close();
        resolve();
      };
    } catch (e) {
      console.warn("[live-cache] write threw:", e);
      db.close();
      resolve();
    }
  });
}

/** Drop the stored catalog if it was built from a playlist that is not in
 * `keep`, or from an unknown set (a record from before it carried its ids,
 * which also holds the key itself). A playlist taken out of Settings would
 * otherwise leave its credentials here until Clear All Login Info: with no
 * source left enabled nothing loads, so nothing replaces the record. A
 * playlist merely switched off is still in `keep`. One transaction, so a write
 * cannot land between the read and the delete. Best effort. */
export async function diskPrune(keep: ReadonlySet<string>): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const done = () => {
      db.close();
      resolve();
    };
    try {
      const tx = db.transaction(STORE, "readwrite");
      const store = tx.objectStore(STORE);
      const rq = store.get(RECORD);
      rq.onsuccess = () => {
        const v = rq.result as DiskCached | undefined;
        if (v && !(Array.isArray(v.ids) && v.ids.every((id) => keep.has(id)))) store.clear();
      };
      tx.oncomplete = done;
      tx.onerror = done;
      tx.onabort = done;
    } catch {
      done();
    }
  });
}

/** Drop the stored catalog. Its key carries an Xtream server, username and
 * password, and its channels carry every stream URL with them in it, so
 * Clear All Login Info takes it too. */
export async function diskClear(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  return new Promise((resolve) => {
    const done = () => {
      db.close();
      resolve();
    };
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = done;
      tx.onerror = done;
      tx.onabort = done;
    } catch {
      done();
    }
  });
}
