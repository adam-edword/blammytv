/// <reference lib="webworker" />
import type { GuideChannel, Programme } from "./model";
import { parseGuide, type XmltvStats } from "./xmltv";

/**
 * The guide's parse, off the page's thread (v0.10.11). See xmltvThread.ts
 * for why, and for the side that sends the work.
 *
 * Takes the download's bytes as they came (transferred, not copied) and
 * decodes them here too: a 106MB decode is its own ~100ms on whichever
 * thread does it.
 */
export interface XmltvJob {
  bytes: ArrayBuffer;
  ids: [string, string[]][];
  now: number;
  stats: boolean;
}

export type XmltvDone =
  | {
      /** The guide's own channels, beside its programmes (xmltv.ts#parseGuide). */
      channels: GuideChannel[];
      stats?: XmltvStats;
      chars: number;
    }
  | { error: string };

/** A slice of the programmes, sent ahead of the XmltvDone that ends the job.
 * One clone of a 500,000-programme guide held the page ~0.5s on arrival; in
 * pieces the page takes each in a task of its own. */
export interface XmltvChunk {
  chunk: [string, Programme[]][];
}

/** Channels' guides per XmltvChunk. */
const CHUNK = 2000;

/** Said once this file has loaded: the page hands the bytes over only
 * then, so a worker that never starts leaves them with the page. */
export interface XmltvReady {
  ready: true;
}

self.onmessage = (e: MessageEvent<XmltvJob>) => {
  const { bytes, ids, now, stats: want } = e.data;
  const post = (m: XmltvChunk | XmltvDone) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);
  let reply: XmltvDone;
  try {
    const xml = new TextDecoder().decode(bytes);
    const stats: XmltvStats | undefined = want
      ? { guideChannels: 0, unmatchedOurs: [], unmatchedTheirs: [], recovered: 0 }
      : undefined;
    const { programmes, channels } = parseGuide(xml, new Map(ids), new Date(now), stats);
    const entries = [...programmes];
    for (let i = 0; i < entries.length; i += CHUNK) post({ chunk: entries.slice(i, i + CHUNK) });
    reply = { channels, stats, chars: xml.length };
  } catch (err) {
    reply = { error: err instanceof Error ? err.message : String(err) };
  }
  post(reply);
};

(self as unknown as DedicatedWorkerGlobalScope).postMessage({ ready: true } satisfies XmltvReady);
