/**
 * The Stream tab's domain model — movies and series from the user's
 * AIOStreams addon, one shape regardless of which catalog produced an item.
 * Mirrors the old build's shared VodItem schema (minus zod: the rebuild
 * validates by construction in the mapper).
 */

/** One resolved playable source. AIOStreams pre-ranks these — the app
 * renders them in the given order and never re-sorts or re-filters. */
export type CacheStatus = "cached" | "uncached" | "unknown";

export interface StreamSource {
  id: string;
  /** Prominent left label, e.g. "1080p" / "2160p". */
  quality: string;
  /** Cached on the debrid service: the flag auto-play trusts, and the only
   * sources it will play. `cache` below is the same fact with its third
   * answer kept. */
  cached: boolean;
  /** What is known about the source's cache (plan 019, Sources): "cached",
   * "uncached", or "unknown" when neither the addon's data nor its text
   * says (a direct link, an addon that marks nothing). Unknown is NOT
   * "not cached". The source list groups by it. */
  cache: CacheStatus;
  /** Pre-formatted meta lines straight from the addon's formatter
   * (provider, languages, size, …) — formatter-agnostic, like Stremio. */
  lines: string[];
  /** Already-resolved, directly playable URL. */
  streamUrl: string;
  /** Stremio's binge key (`provider|resolution|codec…`): episode rolls
   * prefer a cached source from the SAME group, so the release (and its
   * tracks, bitrate, timing) stays consistent across an autoplay run. */
  bingeGroup?: string;
  /** The file's name, from `behaviorHints.filename` (absent when the addon
   * sends none). A source's `id` is a hash of its URL, which can change
   * between resolves, so this is what Continue Watching remembers a source
   * by. */
  fileName?: string;
}

/** One episode of a series. Sources resolve on-demand, like a movie's. */
export interface Episode {
  id: string;
  number: number;
  title: string;
  /** Display-formatted air date (e.g. "Apr 30, 2026"). */
  airDate?: string;
  /** The day it airs, as that day's midnight in the viewer's time zone (ms).
   * A day, not a moment (calendarDay): an addon's `released` is a calendar
   * day sent as an instant. Absent when the meta has no `released`, which
   * counts as out already. See `isOut`. */
  airsAt?: number;
  still?: string;
}

export interface Season {
  id: string;
  number: number;
  /** "Specials" for season 0, else "Season N". */
  name: string;
  episodes: Episode[];
}

/** Where an item was read from, when it is not the AIOStreams addon: the user's
 * own Jellyfin server (plan 027, `jf`) or an Xtream playlist's movies and shows
 * (plan 028, `xt`). The id alone cannot say (a `tt…` is shared between every
 * source), so this travels with the item, and the resolvers in source.ts route
 * on it. Absent means the addon. */
export type VodFrom = "jf" | "xt";

export interface VodItem {
  id: string;
  from?: VodFrom;
  title: string;
  kind: "movie" | "series";
  year?: number;
  poster?: string;
  /** Wide artwork for the hero / landscape cards. */
  backdrop?: string;
  /** Transparent "clearlogo" title art. */
  logo?: string;
  /** Out-of-10 rating. */
  rating?: number;
  runtimeMin?: number;
  synopsis?: string;
  genres: string[];
  cast: string[];
  /** Series only; empty until the detail resolves. */
  seasons: Season[];
}

/** A horizontally-scrolling row on the Stream home. */
export interface StreamRow {
  id: string;
  title: string;
  /** Card shape: tall posters (2:3) or wide stills (16:9). */
  layout: "poster" | "landscape";
  itemIds: string[];
}

export interface VodData {
  /** Everything browsable, keyed by id (movies + series in one map). */
  items: Map<string, VodItem>;
  rows: StreamRow[];
  /** Hero carousel item ids, enriched with backdrop/synopsis up-front. */
  featured: string[];
  /** Set when the catalog build failed wholesale (bad manifest URL, addon
   * down) — the tab renders a retry card instead of rows. */
  error?: string;
  /** A catalog failed, or the hero came back empty: this build is kept for
   * a minute rather than 30, so the next open asks again. */
  partial?: true;
}
