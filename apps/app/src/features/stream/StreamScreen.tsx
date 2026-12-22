import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent,
} from "react";
import {
  CheckIcon,
  CloseIcon,
  MoviesIcon,
  PlayIcon,
  StreamIcon,
  WarnIcon,
} from "../../ui/icons";
import { StateCard } from "../../ui/StateCard";
import { EYEBROW_ON_IMAGE } from "../../ui/eyebrow";
import { ClassicEpisodes } from "../classic/title/ClassicEpisodes";
import { ClassicTitle } from "../classic/title/ClassicTitle";
import { useClassic } from "../classic/useClassic";
import { SourceList } from "./SourceList";
import { Button } from "../../components/ui/button";
import { Segmented } from "../../ui/Segmented";
import { Tilt } from "../../ui/Tilt";
import { REDUCED_MOTION } from "../../lib/reducedMotion";
import { artLoaded } from "../../lib/artIn";
import { clearPageAmbient, lagoonShowing, publishPageAmbient } from "../../lib/pageAmbient";
import { subscribeShowing } from "../settings/themePack";
import { wantsEpisodeList } from "./backTarget";
import { useMouseNav } from "../../lib/mouseNav";
import { setAddress } from "../../lib/address";
import { useViewStack } from "../../lib/viewStack";

// Fixed-at-mount OS motion preference (the Onboarding pattern): read ONCE at
// module load — a useRef(initializer-arg) re-evaluated matchMedia on every
// render of every Card.

import { createPortal } from "react-dom";
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemHeader,
  ItemTitle,
} from "../../components/ui/item";
import { isTauri, openExternal, tauriSetFullscreen } from "../../lib/tauri";
import { scrubbedMessage } from "../../lib/errors";
import { dayLabel } from "../../lib/time";
import { setOverlayApiOverride } from "../live/overlayApi";
import { InvertedPlayer } from "../live/InvertedPlayer";
import { VodLoading } from "../live/VodLoading";
import { TheaterOverlay } from "../live/TheaterOverlay";
import { useDirectOverlay } from "../live/useDirectOverlay";
import type { Episode, Season, StreamRow, StreamSource, VodData, VodItem } from "./model";
import {
  configKey,
  keepHero,
  loadVod,
  peekVod,
  resolveVodItem,
  resolveVodList,
  resolveVodSources,
} from "./source";
import { readStreamScroll, saveStreamScroll } from "./session";
import { loadLists, toItem } from "./lists";
import { peekCatalogRows } from "../home/catalogRows";
import {
  homeRows,
  isLive,
  loadOffered,
  onHomeRowsChange,
  saveHomeRows,
  withAutoRows,
  withNewCatalogRows,
  type HomeRow,
} from "../home/layout";
import { ChannelRow, GamesRow, RecordingsRow } from "../home/LiveRows";
import { NeedsRow, TitlesRow } from "../home/ListRows";
import { TRAKT_NAMES } from "../home/traktRows";
import { liveHas, useLiveRows, useLiveSource, type LiveRowsData } from "../home/useLiveRows";
import { useTraktRows } from "../home/useTraktRows";
import { hasLivePlaylist } from "../settings/startupSources";
import { loadAiojf, AIOJF_SYNCED } from "../aiojf/store";
import { SaveButton } from "./SaveButton";
import { useFluent } from "../fluent/useFluent";
import { FlPageTitle } from "../fluent/stream/controls";
import { FluentEpisodes } from "../fluent/stream/FluentEpisodes";
import { FluentHero } from "../fluent/stream/FluentHero";
import { FluentTitle } from "../fluent/stream/FluentTitle";
import { isOut, nextEpisode, nextUpEpisode, openingSeason, pickCachedIndex, pickResumeIndex } from "./mapper";
import { dropPrefetch, prefetchSources, takePrefetched } from "./prefetch";
import type { SkipRange } from "./aniskip";
import {
  keepEarlierReturn,
  onOpenRequest,
  onResumeRequest,
  requestDiscoverGenre,
  requestReturnToDiscover,
  takeOpenRequest,
  takeResumeRequest,
} from "./openRequest";
import { filmWatched, loadAioWatched, loadJfWatched, loadWatched, markWatched } from "./watched";
import { loadAioConn } from "../aiojf/conn";
import { loadJfVod, peekJfVod } from "../jellyfin/vod";
import { JF_CHANGED, JF_SYNCED, loadJf, loadJfConn } from "../jellyfin/store";
import { eligiblePlaylists, hasXtLibrary, XT_CHANGED, xtLibraryPending } from "../xtvod/store";
import { loadXtVod, peekXtVod, XT_LOADED, xtLibraries, xtUserAgent } from "../xtvod/vod";
import { XtCollections } from "../xtvod/Collections";
import { XtRowsDrawer } from "../xtvod/RowsDrawer";
import { onPlaylistsChange } from "../settings/playlists";
import { AIO_CONN_CHANGED } from "../settings/aiostreams";
import { loadOneClickPlay } from "../settings/oneClickPlay";
import { loadShowHero } from "../settings/showHero";
import { loadHeroStyle } from "../settings/heroStyle";
import { countdownFrom, loadAutoplayNext } from "../settings/upNext";
import {
  discoverKey,
  fetchDiscoverPage,
  gridCatalogs,
  interleave,
  loadDiscover,
  type DiscoverConfig,
} from "../discover/data";
import {
  loadCardMeta,
  onCardMetaChange,
  type CardMetaField,
} from "../settings/cardMeta";
import {
  clearWatching,
  isFinished,
  keptProgress,
  loadWatching,
  recordWatching,
  resumePoint,
  retiredFromContinue,
  rolledForward,
  updateWatchingProgress,
  updateWatchingSource,
  WATCHING_CHANGED,
  type WatchEntry,
} from "./watching";
import {
  onPopoutClosed,
  tauriMpvGoLive,
  tauriMpvStatus,
  tauriPopoutOpen,
  tauriPopoutPos,
  tauriPopoutStop,
} from "../../lib/tauri";
import { BackButton } from "../../ui/BackButton";
import { useTraktScrobble } from "../trakt/scrobble";
import { useAiojfReport } from "../aiojf/report";
import { playSkips } from "../aiojf/skips";
import { useAioTicks } from "../aiojf/ticks";
import { UpNextRows } from "../aiojf/UpNextRows";
import { JfUpNextRow } from "../jellyfin/UpNextRow";
import { useJfReport } from "../jellyfin/report";
import { rememberForMal } from "../mal/sync";
import { useMalTicks } from "../mal/ticks";
import { loadTrakt, TRAKT_SYNCED } from "../trakt/store";
import { loadPopoutApp } from "../settings/playerPrefs";
import { openInVlc, vlcTitle, type VlcOpenFailure } from "./vlcSession";
import { Hint } from "../../ui/Hint";
import { Card } from "../../ui/Card";
import { RowScroller } from "../../ui/RowScroller";
import { ContinueCard } from "./ContinueCard";

/**
 * The Stream tab: AIOStreams-powered movies + series. A featured hero, then
 * poster rows; click through to a detail page whose right rail lists the
 * addon's pre-ranked sources; picking one plays fullscreen through the same
 * inverted-layer player Live uses. Ported in spirit from the old build's
 * StreamScreen/SourceSelector/EpisodeBrowser trio, restyled to the rebuild.
 * (VOD scrubber chrome is the next phase — j/l/arrow seeks already work
 * through the shared overlay's keys.)
 */

type View =
  | { at: "home" }
  | { at: "title"; item: VodItem }
  | { at: "episodes"; item: VodItem }
  | {
      at: "sources";
      item: VodItem;
      episodeId?: string;
      episodeLabel?: string;
      /** Structured pieces for the overlay's granular meta toggles. */
      episodeInfo?: { season: number; episode: number; title: string };
    };

type Load =
  | { status: "loading" }
  | { status: "ready"; data: VodData }
  | { status: "error"; message: string };

/** Your Jellyfin's libraries (plan 027): the same states, and `off` with no
 * server signed in. */
type JfLoad = Load | { status: "off" };

/** An Xtream playlist's movies and shows (plan 028): the same states, and `off`
 * with no playlist whose library is on. */
type XtLoad = JfLoad;

const NO_ITEMS: ReadonlyMap<string, VodItem> = new Map();
const NO_CARDS: readonly VodItem[] = [];

/** One row of the Stream home after Continue Watching, and the items it names. */
interface Shown {
  row: StreamRow;
  items: ReadonlyMap<string, VodItem>;
}

const initialJf = (): JfLoad => {
  if (!loadJfConn()) return { status: "off" };
  const cached = peekJfVod();
  return cached ? { status: "ready", data: cached } : { status: "loading" };
};

const initialXt = (): XtLoad => {
  if (eligiblePlaylists().length === 0) return { status: "off" };
  const cached = peekXtVod();
  return cached ? { status: "ready", data: cached } : { status: "loading" };
};

/** The addon's catalog as it stands for the connection now: the last build for
 * it, if one is kept, else loading. */
const initialLoad = (): Load => {
  const cached = peekVod();
  return cached ? { status: "ready", data: cached } : { status: "loading" };
};

/** What a play of this episode is called and carries, as the Up Next roll
 * names it. */
function episodeTarget(season: Season, episode: Episode) {
  return {
    episodeId: episode.id,
    label: `S${season.number} · E${episode.number}: ${episode.title}`,
    episodeInfo: { season: season.number, episode: episode.number, title: episode.title },
  };
}

/** Ask for an episode's sources now, to be taken by the roll to it
 * (prefetch.ts). */
function prefetchEpisode(episodeId: string, from: VodItem["from"]) {
  prefetchSources(episodeId, () => resolveVodSources("series", episodeId, { from }));
}

/** The key a root's scroll offset is held under: Home's is its own. */
const scrollKeyOf = (hub: boolean) => (hub ? "hub:" : "") + configKey();

export function StreamScreen({
  home,
  root = "stream",
  onEditHome,
}: {
  /** Counts presses of the pill (or the logo, for Home) that is already
   * showing: the screen goes to the top of its stack. */
  home?: number;
  /**
   * Which page this is the root of (plan 033). "stream" is the Stream tab:
   * the rows in the order they have always had. "home" is the page behind the
   * logo: the same rows, in the order Settings → Home gives them. A title
   * opened from either opens here and Back returns here, which is why Home is
   * a second root of this screen and not a screen of its own.
   */
  root?: "stream" | "home";
  /** Home's "Edit Home": App opens Settings on its Home page. */
  onEditHome?: () => void;
} = {}) {
  const hub = root === "home";
  const [load, setLoad] = useState<Load>(initialLoad);
  const [jf, setJf] = useState<JfLoad>(initialJf);
  const [xt, setXt] = useState<XtLoad>(initialXt);
  // Bumped when the Xtream libraries or the choices over them move: re-runs the
  // load below without re-running the others.
  const [xtTick, setXtTick] = useState(0);
  const [playing, setPlayingRaw] = useState<{
    url: string;
    item: VodItem;
    label?: string;
    episodeId?: string;
    episodeInfo?: { season: number; episode: number; title: string };
    /** Remaining source candidates, in addon order — the failover queue. */
    queue?: StreamSource[];
    /** The playing source's binge key — episode rolls stay in-group. */
    bingeGroup?: string;
    resumeAt?: number;
    /** Bumped by Retry. A re-resolve can hand back the SAME url string,
     * and url is what the player and the overlay key on — without this
     * the restart would be a no-op. */
    reloadTick?: number;
    /** theater = fills the APP WINDOW; fullscreen = OS fullscreen. */
    mode: "theater" | "fullscreen";
    /** Playing in the PiP window: the stage stays (black), video doesn't. */
    popped?: boolean;
  } | null>(null);
  // A playlist's own User-Agent rides every call to its panel and must reach mpv
  // too (plan 028). Derived from what plays, so every place that starts a play
  // has it without each passing one.
  const agentFor = playing?.item.from === "xt" ? playing.item.id : null;
  const playAgent = useMemo(() => (agentFor ? xtUserAgent(agentFor) : undefined), [agentFor]);
  // Pop-out to VLC (plan 032): why it did not start, for the stream it was
  // asked on, and the toast once it has (the player is closed by then).
  const [vlcNote, setVlcNote] = useState<(VlcOpenFailure & { key: string }) | null>(null);
  const [inVlc, setInVlc] = useState(false);
  useEffect(() => {
    if (!inVlc) return;
    const t = window.setTimeout(() => setInVlc(false), 5000);
    return () => window.clearTimeout(t);
  }, [inVlc]);
  const [watching, setWatching] = useState<WatchEntry[]>(loadWatching);
  // A Trakt sync can move Continue Watching (plan 015, T4), and so can VLC's
  // reports (plan 032), which are no sync.
  useEffect(() => {
    const reread = () => setWatching(loadWatching());
    window.addEventListener(TRAKT_SYNCED, reread);
    window.addEventListener(WATCHING_CHANGED, reread);
    return () => {
      window.removeEventListener(TRAKT_SYNCED, reread);
      window.removeEventListener(WATCHING_CHANGED, reread);
    };
  }, []);
  const {
    view,
    scrollRef,
    navigate: push,
    goBack: popBack,
    goForward,
    replace: replaceView,
    goHome,
    depth,
    peek,
    capture: captureScroll,
    restore: restoreScroll,
    restoreTo,
  } = useViewStack<View>({ at: "home" });
  // Classic's address bar names the open title.
  const openTitle = view.at === "home" ? null : view.item.title;
  useEffect(() => {
    setAddress({ title: openTitle });
    return () => setAddress({ title: null });
  }, [openTitle]);
  // Home's scroll offset outlives this screen: a tab flip unmounts it, and
  // landing back at the top of the rows every time is the same annoyance
  // that back used to have. Mirrored on scroll rather than read at cleanup,
  // because an unmount cleanup runs after React has detached the ref.
  // Home keeps its own offset, under its own key: the two roots are not the
  // same page, and one slot would have each take the other's.
  const homeScroll = useRef(readStreamScroll(scrollKeyOf(hub)));
  useEffect(() => {
    if (homeScroll.current) restoreTo(homeScroll.current);
    // Mount only: later runs would yank the user back to a stale offset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(
    () => () => saveStreamScroll(scrollKeyOf(hub), homeScroll.current),
    [hub],
  );
  // Home's rows: what Settings → Home has, kept as it changes so the page
  // moves behind Settings. Seeded the first time it is opened (layout.ts).
  const [layout, setLayout] = useState<HomeRow[] | undefined>(() =>
    hub ? homeRows(peekCatalogRows().map((r) => r.id), hasLivePlaylist()) : undefined,
  );
  // A layout effect: Home (a child) saves rows the moment it mounts when its
  // catalogs or live source are already known (a row new since the seed, On
  // Now), and a child's effect runs before this one's, so listening in a
  // passive effect missed that save and the row did not draw until the next visit.
  useLayoutEffect(() => (hub ? onHomeRowsChange(setLayout) : undefined), [hub]);
  // Between "user clicked play" and "sources resolved": the player-style
  // black screen with the art breathing, INSTANTLY — a quick-resume /
  // Watch Now click must never sit on a dead screen for seconds.
  /** Long enough that a healthy resolve never shows it. */
  const [slowResolve, setSlowResolve] = useState(false);
  const [resolving, setResolving] = useState<{
    art?: string;
    backdrop?: string;
    title: string;
  } | null>(null);
  /**
   * SAYING NO HAS TO ACTUALLY STOP IT.
   *
   * The resolving screen offers three ways out — Cancel, Escape, and the
   * mouse's back button — and all three only ever hid the screen. The
   * request was still in flight, and when it landed it called setPlaying
   * and dropped you into the thing you had just refused, up to thirty
   * seconds later (that is the Rust client's timeout, and a dead addon
   * spends all of it).
   *
   * A ticket rather than an AbortController: the resolve is shared work
   * behind a cache, so another caller may be waiting on the same promise.
   * What is cancellable is OUR interest in the answer, which is exactly
   * what this expresses. Every arm takes a number; every dismissal burns
   * it; an await that comes back on a stale number returns without
   * touching anything.
   *
   * v0.9.31 is why this is being fixed now. It is older than that — the
   * Watch Now and quick-resume paths always had it — but making the
   * episode roll stop the old episode first gave every binge a four-second
   * window with a Cancel button in it, which turned a corner case into the
   * common one.
   */
  const resolveGen = useRef(0);
  const armResolve = useCallback((r: { art?: string; backdrop?: string; title: string }) => {
    setResolving(r);
    return ++resolveGen.current;
  }, []);
  const cancelResolve = useCallback(() => {
    resolveGen.current++;
    setResolving(null);
  }, []);
  /** For goBack, which has to stay a stable callback. */
  const resolvingRef = useRef(resolving);
  resolvingRef.current = resolving;
  const setPlaying = useCallback(
    (
      p: {
        url: string;
        item: VodItem;
        label?: string;
        episodeId?: string;
        episodeInfo?: { season: number; episode: number; title: string };
        queue?: StreamSource[];
        bingeGroup?: string;
        /** The source's file name: written to the entry for resume. */
        fileName?: string;
      } | null,
    ) => {
      // A kept list never outlives the play that started it (prefetch.ts).
      dropPrefetch();
      if (!p) {
        setUpNext(null);
        setUpNextMini(null);
        setResolving(null);
        return setPlayingRaw(null);
      }
      // The stage replaces this whole tree, so the scroll container that
      // comes back afterwards is a NEW element at the top. Remember where
      // we were now, while the old one is still mounted.
      captureScroll();
      setUpNext(null);
      setUpNextMini(null);
      // A dismissal only scopes to the credits of the play it happened
      // in — a NEW playback (even a rewatch of the same episode) gets
      // its mini card back.
      miniDismissedRef.current = null;
      setResolving(null);
      // Starting a new play while a pop-out runs would double the provider
      // connections — reel the pop-out in first (silent close).
      if (playingRef.current?.popped) void tauriPopoutStop().catch(() => {});
      // Resume decision reads the entry BEFORE this play overwrites it —
      // same title (and, for series, same episode) picks up a few seconds
      // before where it left off.
      const prev = loadWatching().find((e) => e.id === p.item.id);
      const resumeAt = resumePoint(prev, p.episodeId);
      // Playback opens in THEATER (fills the app window); f goes OS-full.
      // The file name is the entry's, below: a source switch would leave it
      // stale here, where bingeGroup is kept current.
      const { fileName, ...play } = p;
      setPlayingRaw({ ...play, resumeAt, mode: "theater" });
      setWatching(
        recordWatching({
          id: p.item.id,
          // Played from the user's Jellyfin: a resume asks it, not the addon.
          ...(p.item.from ? { from: p.item.from } : {}),
          episodeId: p.episodeId,
          title: p.item.title,
          label: p.label,
          // What the card already had, before a poster: a resume from
          // Continue Watching can play the light copy of a film, with no
          // backdrop or logo, and the card came back as a bare poster.
          art: p.item.backdrop ?? prev?.art ?? p.item.poster,
          logo: p.item.logo ?? prev?.logo,
          rating: p.item.rating,
          year: p.item.year,
          runtimeMin: p.item.runtimeMin,
          genre: p.item.genres[0],
          kind: p.item.kind,
          // The source this play starts on, for resume to go back to.
          ...(fileName ? { fileName } : {}),
          ...(p.bingeGroup ? { bingeGroup: p.bingeGroup } : {}),
          ...(p.episodeInfo
            ? {
                season: p.episodeInfo.season,
                episode: p.episodeInfo.episode,
                epTitle: p.episodeInfo.title,
              }
            : {}),
          // A real resume keeps its progress. Switching episodes, and a
          // rewatch of a finished one, start over and write none.
          ...keptProgress(prev, resumeAt),
          at: Date.now(),
        }),
      );
    },
    [captureScroll],
  );

  // Bumped by the error state's Try-again — re-runs the load effect.
  const [vodTick, setVodTick] = useState(0);
  // Escape also leaves, which it could not before: the stage covers the
  // header and App's own handler defers to it.
  useEffect(() => {
    if (!resolving) {
      setSlowResolve(false);
      return;
    }
    const t = window.setTimeout(() => setSlowResolve(true), 5000);
    const onKey = (e: KeyboardEvent) => {
      // Not an Escape a dialog took: the palette's closed it AND cancelled
      // the resolve under it. Radix marks the ones it dismisses on.
      if (e.key === "Escape" && !e.defaultPrevented) cancelResolve();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(t);
      document.removeEventListener("keydown", onKey);
    };
  }, [resolving, cancelResolve]);
  useEffect(() => {
    let stale = false;
    loadVod().then(
      (data) =>
        !stale &&
        setLoad((prev) =>
          data.error
            ? // A failed refresh never replaces a catalog we're already
              // showing (the stale-while-revalidate peek) with an error.
              prev.status === "ready"
              ? prev
              : { status: "error", message: data.error }
            : {
                status: "ready",
                // A refresh leaves the hero on screen alone (keepHero).
                data: keepHero(prev.status === "ready" ? prev.data : null, data),
              },
        ),
      (e) =>
        !stale &&
        setLoad((prev) =>
          prev.status === "ready"
            ? prev
            : {
                // Route through the scrubber like Discover — transport
                // errors echo the full manifest URL (a credential) and
                // this string renders on screen.
                status: "error",
                message: scrubbedMessage(e),
              },
        ),
    );
    return () => {
      stale = true;
    };
  }, [vodTick]);
  // Your Jellyfin's libraries load beside the addon's and never sink them: an
  // error here is this server's alone.
  useEffect(() => {
    if (!loadJfConn()) {
      setJf({ status: "off" });
      return;
    }
    let stale = false;
    loadJfVod().then(
      (data) =>
        !stale &&
        setJf((prev) =>
          data.error
            ? prev.status === "ready"
              ? prev
              : { status: "error", message: data.error }
            : { status: "ready", data: keepHero(prev.status === "ready" ? prev.data : null, data) },
        ),
      (e) =>
        !stale &&
        setJf((prev) => (prev.status === "ready" ? prev : { status: "error", message: scrubbedMessage(e) })),
    );
    return () => {
      stale = true;
    };
  }, [vodTick]);
  // A sign-in or a sign-out lands while this screen is up (a 401 ends one at
  // any time): load again for what is there now.
  useEffect(() => {
    const again = () => {
      setJf(initialJf());
      setVodTick((t) => t + 1);
    };
    window.addEventListener(JF_CHANGED, again);
    return () => window.removeEventListener(JF_CHANGED, again);
  }, []);
  // An Xtream playlist's movies and shows (plan 028) load beside the others and
  // never sink them: an error here is that playlist's alone. Not keepHero'd
  // like the others: its hero is the newest picked shows, not a random draw,
  // and it must follow the picks.
  useEffect(() => {
    if (eligiblePlaylists().length === 0) {
      setXt({ status: "off" });
      return;
    }
    let stale = false;
    loadXtVod().then(
      (data) =>
        !stale &&
        setXt((prev) =>
          data.error
            ? prev.status === "ready"
              ? prev
              : { status: "error", message: data.error }
            : { status: "ready", data },
        ),
      (e) =>
        !stale &&
        setXt((prev) => (prev.status === "ready" ? prev : { status: "error", message: scrubbedMessage(e) })),
    );
    return () => {
      stale = true;
    };
  }, [vodTick, xtTick]);
  // A pick, the switch, a playlist or the adult filter changing, or the lists
  // landing (from disk, or read again): draw what the libraries in memory give
  // now, at once, then load for anything still missing. A pick costs no call.
  useEffect(() => {
    const again = () => {
      setXt(initialXt());
      setXtTick((t) => t + 1);
    };
    window.addEventListener(XT_CHANGED, again);
    window.addEventListener(XT_LOADED, again);
    const off = onPlaylistsChange(again);
    return () => {
      window.removeEventListener(XT_CHANGED, again);
      window.removeEventListener(XT_LOADED, again);
      off();
    };
  }, []);
  // The same for AIOStreams: a sign-in, a sign-out, a 401 that ends one, or a
  // manifest saved or cleared. This tab is mounted before any of it on a first
  // run (under onboarding) and behind Settings, so it had read no connection
  // and kept that empty catalog, or kept the old one after a Disconnect. The
  // old build goes with the old connection: its hero and rows are not the new
  // one's.
  useEffect(() => {
    const again = () => {
      setLoad(initialLoad());
      setVodTick((t) => t + 1);
    };
    window.addEventListener(AIO_CONN_CHANGED, again);
    return () => window.removeEventListener(AIO_CONN_CHANGED, again);
  }, []);

  // Set when the current stack was seeded by a Discover/My List hand-off:
  // backing all the way out returns THERE, not to Stream home. The ref dies
  // with the screen, so a real Stream visit never inherits it.
  const handoffRef = useRef(false);
  // Armed for the duration of a hand-off's open attempt. The FIRST navigate
  // inside that window is the one the hand-off caused, so the return flag
  // arms synchronously with the push. It used to be set after the open
  // promise settled, which meant backing out during the full-meta resolve
  // (seconds, on a cold addon) left it false and dumped you on Stream home.
  const handoffArm = useRef(false);
  const navigate = useCallback(
    (next: View) => {
      if (handoffArm.current) {
        handoffArm.current = false;
        handoffRef.current = true;
      }
      push(next);
    },
    [push],
  );

  // Whether the CURRENT detail's full-meta resolve settled — Detail's
  // episodes area turns "Loading episodes…" into the truth ("couldn't
  // load" with retry, or "none listed") instead of loading forever.
  const [metaState, setMetaState] = useState<{
    id: string;
    s: "pending" | "failed" | "ready";
  } | null>(null);
  const resolveIntoView = useCallback(async (item: VodItem) => {
    setMetaState({ id: item.id, s: "pending" });
    try {
      const full = await resolveVodItem(item.kind, item.id, item.from);
      if (full)
        // Full meta landing is a correction to the page you are on, not a
        // navigation: it must not push history or move the scroll.
        replaceView((v) =>
          (v.at === "title" || v.at === "episodes") && v.item.id === item.id
            ? { ...v, item: full }
            : v,
        );
      // Only the resolve for the item still being tracked may settle the
      // state — a slow resolve for a LEFT screen was clobbering the next
      // screen's pending into a false "No episodes listed".
      setMetaState((m) =>
        m?.id === item.id ? { id: item.id, s: "ready" } : m,
      );
    } catch {
      // Best-effort: the light item still renders; Detail offers retry.
      setMetaState((m) =>
        m?.id === item.id ? { id: item.id, s: "failed" } : m,
      );
    }
  }, [replaceView]);

  /* Where the CURRENT view is, for goBack. A ref so goBack keeps one
   * identity: it is handed to useMouseNav and to three screens as onBack. */
  const viewRef = useRef(view);
  viewRef.current = view;
  const goBack = useCallback(() => {
    // THE RESOLVING SCREEN IS A SCREEN. It covers the header and everything
    // under it, so backing out of it means "never mind", not "navigate the
    // tree behind it" — which is what used to happen, invisibly, and then
    // the resolve landed and started playing over wherever you had gone.
    // Same answer as its own Cancel button, which is the point: three ways
    // out, one behaviour.
    if (resolvingRef.current) return cancelResolve();
    const v = viewRef.current;
    const prev = peek();
    // AN EPISODE'S SOURCE LIST BELONGS UNDER ITS EPISODE LIST, however you
    // got to it. Drilling in normally (series -> episodes -> pick) puts the
    // episode list on the stack and the plain pop below is right. But
    // Continue Watching resumes an episode directly, and when nothing is
    // cached it lands this same screen without the episode list ever having
    // been shown — so Back returned to the home rows and left you looking at
    // the sources for one episode with no route to the rest of the series.
    //
    // Replace rather than push: the episode list takes this screen's place
    // in history, so a second Back still goes wherever you came from instead
    // of bouncing between the two.
    if (v.at === "sources" && wantsEpisodeList(v, prev)) {
      replaceView({ at: "episodes", item: v.item });
      // The item Continue Watching synthesised carries no seasons, so the
      // list would render empty. Same resolve `open` does on the way in.
      void resolveIntoView(v.item);
      return;
    }
    if (!popBack()) return;
    if (handoffRef.current && depth() === 0) {
      handoffRef.current = false;
      requestReturnToDiscover();
    }
  }, [popBack, depth, peek, replaceView, resolveIntoView, cancelResolve]);
  useMouseNav(goBack, goForward, !playing);
  /**
   * The Stream pill, pressed while Stream is showing, takes it home: the rows,
   * scrolled to the top, with no history behind it. App counts the press.
   *
   * It follows Back, which stands aside for the stage: the mouse's Back is off
   * while a title plays (above) and cancels a resolve, and a press on the pill
   * is neither of those. While either is up it changes nothing, so it can
   * never stop or close what is playing.
   *
   * The hand-off flag goes too: a title Discover or the Library opened is no
   * longer something Back owes a return from.
   */
  const pressed = useRef(home);
  useEffect(() => {
    if (pressed.current === home) return;
    pressed.current = home;
    if (playingRef.current || resolvingRef.current) return;
    handoffRef.current = false;
    goHome({ at: "home" });
  }, [home, goHome]);
  const open = useCallback(async (item: VodItem) => {
    // Show the lightweight item immediately; swap in the full detail
    // (synopsis, cast, seasons) when it lands. Failure keeps the light one.
    navigate(
      item.kind === "series" ? { at: "episodes", item } : { at: "title", item },
    );
    await resolveIntoView(item);
  }, [navigate, resolveIntoView]);

  // Hero "Watch Now": resolve fresh sources and play the best CACHED one
  // straight away (the addon's ranking within cached). Auto-play NEVER
  // touches an uncached source: opening one tells debrid to start
  // downloading a torrent, no frame arrives for minutes, and a burst of
  // those requests rate-limited a real account. No cached source → the
  // detail page, where uncached is a visible, deliberate click.
  const watchNow = useCallback(
    async (item: VodItem) => {
      if (item.kind === "series") return open(item); // series always browse
      // The resolving screen unmounts this tree too — same reason as
      // setPlaying, same fix.
      captureScroll();
      const gen = armResolve({
        art: item.logo ?? item.poster,
        backdrop: item.backdrop ?? item.poster,
        title: item.title,
      });
      try {
        const sources = await resolveVodSources("movie", item.id, { from: item.from });
        if (gen !== resolveGen.current) return; // cancelled while we waited
        const idx = sources.findIndex((s) => s.cached);
        if (idx >= 0)
          return setPlaying({
            url: sources[idx].streamUrl,
            item,
            bingeGroup: sources[idx].bingeGroup,
            fileName: sources[idx].fileName,
            queue: sources.filter((s, i) => i !== idx && s.cached),
          });
      } catch {
        /* fall through to detail */
      }
      // Again after the catch: a cancelled resolve that found nothing must
      // not navigate anywhere either.
      if (gen !== resolveGen.current) return;
      setResolving(null);
      void open(item);
    },
    [open, setPlaying, captureScroll, armResolve],
  );

  // Card click: browse — or, with the opt-in setting on, straight to
  // playback for MOVIES (watchNow falls back to the detail page when
  // nothing's cached; series always browse). Read at click time so the
  // Settings toggle applies without a remount.
  const cardOpen = useCallback(
    (item: VodItem) =>
      loadOneClickPlay() && item.kind === "movie"
        ? watchNow(item)
        : open(item),
    [watchNow, open],
  );

  // ---- Playback: fullscreen through the shared inverted player. The
  // overlay's meta is minimal VOD shape (live:false, no programme). ----
  const stop = useCallback(() => {
    setPlaying(null);
    if (isTauri()) void tauriSetFullscreen(false).catch(() => {});
  }, [setPlaying]);

  // Discover/My List → Stream handoff: drain the mailbox on mount (the
  // tab switch mounts this screen after the request was parked) and on
  // the event (already-on-Stream case). One-click play applies here too.
  useEffect(() => {
    const consume = () => {
      const item = takeOpenRequest();
      if (item) {
        // Only the palette asks while something plays here (plan 019,
        // K11). The stage covers the pages, so the title opened unseen
        // underneath it; leave the player first, as its ✕ does.
        if (playingRef.current) stop();
        // And any resolve still out: stopping the player leaves its ticket
        // live, so it would land after this pick and play the first title.
        cancelResolve();
        // Onto a page that owes a return already: that return stands.
        if (handoffRef.current && depth() > 0) keepEarlierReturn();
        // Arm for the duration of the open attempt: navigate() claims it on
        // the push. Only a hand-off that actually NAVIGATED owes a
        // return-to-origin on back-out — one-click play can resolve straight
        // to playback with no view pushed, and a leaked true there
        // teleported a later, unrelated back-out to Discover/My List (fleet
        // finding). Disarming on settle closes that window.
        handoffArm.current = true;
        void cardOpen(item).finally(() => {
          handoffArm.current = false;
        });
      }
    };
    // Not Home's: App sends these hand-offs to the Stream tab, and a Home
    // that took one in the beat before the tab swaps would lose the title.
    if (hub) return;
    consume();
    return onOpenRequest(consume);
  }, [cardOpen, stop, depth, cancelResolve, hub]);

  // Theater ↔ OS-fullscreen. State flips in the pure updater; the window
  // call rides outside it.
  const setVodMode = useCallback((mode: "theater" | "fullscreen") => {
    setPlayingRaw((p) => (p && p.mode !== mode ? { ...p, mode } : p));
    if (isTauri()) void tauriSetFullscreen(mode === "fullscreen").catch(() => {});
  }, []);

  // Up Next (series EOF): the stage stays black, the card counts down.
  const [upNext, setUpNext] = useState<{
    item: VodItem;
    season: Season;
    episode: Episode;
  } | null>(null);
  // Mini Up Next: the corner popup while the CREDITS still play (the
  // fullscreen card above is reserved for true EOF). Driven by the
  // overlay's creditsWindow signal; ✕ keys the dismissal to the next
  // episode's id, so the card stays away for the rest of this episode's
  // credits but the following episode gets a fresh one.
  const [upNextMini, setUpNextMini] = useState<{
    item: VodItem;
    season: Season;
    episode: Episode;
  } | null>(null);
  const miniDismissedRef = useRef<string | null>(null);
  // Shared by Up Next, the overlay's next-episode button, and any future
  // episode jump: resolve cached-first and play, else land on sources.
  const playEpisode = useCallback(
    async (item: VodItem, season: Season, episode: Episode) => {
      // Sticky bingeGroup (Stremio semantics): rolling to another episode
      // prefers a cached source from the SAME release group as what's
      // playing now — captured before setResolving/setPlaying churn it.
      const stickyGroup = playingRef.current?.bingeGroup;
      // The list the credits (or the end of the file) already asked for, if
      // it is this episode's and still young. Taken here, before the stop
      // below drops whatever is kept.
      const kept = takePrefetched(episode.id);
      /*
       * STOP THE OLD EPISODE BEFORE ASKING FOR THE NEW ONE.
       *
       * This used to set `resolving` and leave `playing` alone, then await
       * the source resolve — a network round trip, measured at about four
       * seconds. The resolving screen is gated on `!playing` (see its
       * render below), so for that whole time NOTHING on screen changed:
       * the previous episode carried on playing and the click read as
       * ignored. A DOM spinner could not have covered it either, because
       * mpv is a native surface BELOW the page showing through a clip
       * hole, so the only way to stop showing the old episode is to
       * actually stop it.
       *
       * ORDER IS LOAD-BEARING. setPlaying(null) clears `resolving` as part
       * of its teardown, so arming the resolving screen first and stopping
       * second wipes it. Stop, then arm. Both land in one React batch, so
       * there is no frame where neither is up.
       *
       * stickyGroup is read ABOVE this, and has to be: it comes off
       * playingRef, which is what we are about to clear.
       */
      setPlaying(null);
      const gen = armResolve({
        art: item.logo ?? item.poster,
        backdrop: item.backdrop ?? item.poster,
        title: item.title,
      });
      const label = `S${season.number} · E${episode.number}: ${episode.title}`;
      const info = {
        season: season.number,
        episode: episode.number,
        title: episode.title,
      };
      try {
        // A kept list that failed is asked for again, not shown.
        const ask = () => resolveVodSources("series", episode.id, { from: item.from });
        const sources = await (kept ? kept.catch(ask) : ask());
        if (gen !== resolveGen.current) return; // cancelled while we waited
        // Cached only — see watchNow. No cached → the source screen below.
        const idx = pickCachedIndex(sources, stickyGroup);
        if (idx >= 0) {
          setPlaying({
            url: sources[idx].streamUrl,
            item,
            label,
            episodeId: episode.id,
            episodeInfo: info,
            bingeGroup: sources[idx].bingeGroup,
            fileName: sources[idx].fileName,
            queue: sources.filter((s, i) => i !== idx && s.cached),
          });
          return;
        }
      } catch {
        /* fall through to the source screen */
      }
      if (gen !== resolveGen.current) return;
      setPlaying(null);
      if (isTauri()) void tauriSetFullscreen(false).catch(() => {});
      navigate({
        at: "sources",
        item,
        episodeId: episode.id,
        episodeLabel: label,
        episodeInfo: info,
      });
    },
    [setPlaying, navigate, armResolve],
  );
  const playUpNext = useCallback(async () => {
    const un = upNextRef.current;
    if (!un) return;
    setUpNext(null);
    await playEpisode(un.item, un.season, un.episode);
  }, [playEpisode]);
  const upNextRef = useRef(upNext);
  upNextRef.current = upNext;
  // Autoplay countdown — the tick and the fire live in separate effects
  // (updaters stay pure; StrictMode double-invokes them). Null is Settings →
  // Autoplay Next Episode on Off: the card waits and nothing ticks. It is read
  // each time a card arms (here and in onEnded), so a change applies to the
  // next card and not to one on screen.
  const [countdown, setCountdown] = useState<number | null>(10);
  useEffect(() => {
    if (!upNext) return;
    const from = countdownFrom(loadAutoplayNext());
    setCountdown(from);
    if (from === null) return;
    const id = window.setInterval(
      () => setCountdown((c) => (c === null ? c : Math.max(0, c - 1))),
      1000,
    );
    return () => window.clearInterval(id);
  }, [upNext]);
  useEffect(() => {
    if (upNext && countdown === 0) void playUpNext();
  }, [countdown, upNext, playUpNext]);

  // Source failover: play the next CACHED candidate from the queue at
  // (about) the position the dying source reached. Uncached candidates are
  // skipped for the same reason auto-play never picks them (see watchNow) —
  // auto-pick queues are already cached-only, but the panel's queue keeps
  // the full list. No cached candidate left → exit cleanly.
  const tryNextSource = useCallback(() => {
    const p = playingRef.current;
    if (!p) return;
    const q = p.queue ?? [];
    const nextIdx = q.findIndex((s) => s.cached);
    const next = nextIdx >= 0 ? q[nextIdx] : undefined;
    const rest = nextIdx >= 0 ? q.slice(nextIdx + 1) : [];
    if (!next) {
      setPlaying(null);
      if (isTauri()) void tauriSetFullscreen(false).catch(() => {});
      return;
    }
    const entry = loadWatching().find((e) => e.id === p.item.id);
    const at =
      entry?.posSec && entry.posSec > 10
        ? Math.max(0, entry.posSec - 3)
        : undefined;
    dropPrefetch();
    setPlayingRaw({
      ...p,
      url: next.streamUrl,
      bingeGroup: next.bingeGroup,
      queue: rest,
      resumeAt: at,
    });
    // Resume goes back to what you were watching, not to the one that died.
    setWatching(updateWatchingSource(p.item.id, next));
  }, [setPlaying]);

  // VOD "Retry" (the dead card) = re-RESOLVE, not re-loadfile. mpv's
  // reload replays the SAME debrid url, which the addon layer hands out
  // fresh per open and which is usually the very thing that expired — so
  // it costs a request that cannot succeed. Worse, it restarts at byte 0
  // and the 5s progress tick then overwrites the saved position with ~3s
  // (posSec <= 60 reads as "not started"), so a died-at-45-minutes movie
  // came back to a wiped Continue Watching entry. Resolving fresh gets a
  // live url and restarts where the user actually was — the same shape
  // tryNextSource/pickPanelSource already use, aimed at the BEST current
  // CACHED candidate rather than the next one. Retry follows the rule
  // watchNow states: it never opens an uncached source on its own. With
  // nothing cached it plays nothing and opens the Sources panel on the list
  // it just resolved, so opening an uncached row is the viewer's own click
  // there (audit ST6). An empty list or a failed resolve falls back to the
  // plain mpv reload, which re-opens the url already playing, so Retry is
  // never a dead button.
  const retrySource = useCallback(() => {
    const p = playingRef.current;
    if (!p) return;
    const entry = loadWatching().find((e) => e.id === p.item.id);
    const at =
      entry?.posSec && entry.posSec > 10
        ? Math.max(0, entry.posSec - 3)
        : p.resumeAt;
    // Still the same stream when the answer comes? Leaving the player, or
    // moving on to another episode or source, while the sources resolved
    // used to be overruled: the old title started playing again.
    const same = () => {
      const now = playingRef.current;
      return !!now && now.item.id === p.item.id && now.episodeId === p.episodeId && now.url === p.url;
    };
    // Refresh: the dead link came from a list AIOStreams may still hold, and
    // Retry's whole job is a new search (plan 024, D3).
    void resolveVodSources(p.item.kind, p.episodeId ?? p.item.id, { refresh: true, from: p.item.from }).then(
      (list) => {
        if (!same()) return;
        if (list.length === 0) {
          void tauriMpvGoLive().catch(() => {});
          return;
        }
        const pick = list.find((s) => s.cached);
        if (!pick) {
          panelSeedRef.current = list;
          setPanelSources(list);
          setPanelState("open");
          return;
        }
        dropPrefetch();
        setPlayingRaw({
          ...p,
          url: pick.streamUrl,
          bingeGroup: pick.bingeGroup,
          queue: list.filter((s) => s.id !== pick.id && s.cached),
          resumeAt: at,
          reloadTick: (p.reloadTick ?? 0) + 1,
        });
        // The best cached one now, which may not be the one that was playing.
        setWatching(updateWatchingSource(p.item.id, pick));
      },
      () => {
        if (same()) void tauriMpvGoLive().catch(() => {});
      },
    );
  }, []);

  // Continue Watching quick-resume: one click straight into playback
  // (sources resolve fresh; first cached wins). Any miss falls back to
  // the detail/source screen.
  // Read by the Library's resume drain: that effect must not re-run (and
  // re-consume the mailbox) every time the catalog updates.
  const loadRef = useRef(load);
  loadRef.current = load;
  const jfRef = useRef(jf);
  jfRef.current = jf;
  const xtRef = useRef(xt);
  xtRef.current = xt;
  /** The catalog's own copy of a Continue Watching entry's title, if it holds
   * one: from the source the entry was played from. */
  const catalogItem = useCallback((e: WatchEntry): VodItem | undefined => {
    const l = e.from === "jf" ? jfRef.current : e.from === "xt" ? xtRef.current : loadRef.current;
    return l.status === "ready" ? l.data.items.get(e.id) : undefined;
  }, []);

  const quickResume = useCallback(
    async (entry: WatchEntry, known?: VodItem) => {
      const kind = entry.kind ?? (entry.episodeId ? "series" : "movie");
      captureScroll();
      const gen = armResolve({
        art: known?.logo ?? entry.logo ?? known?.poster ?? entry.art,
        // entry.art is the landscape art when there is one (watching.ts).
        backdrop: known?.backdrop ?? entry.art ?? known?.poster,
        title: entry.title,
      });
      /**
       * START THE SOURCE REQUEST NOW, alongside the meta resolve.
       *
       * These two are independent — resolveVodSources takes an id and
       * nothing else — but they used to run strictly one after the other,
       * so a resume paid BOTH round trips end to end. Measured against a
       * real addon, each is 1.1-2.1s (the [http] log), so serialising them
       * put an avoidable second and a half between the click and the
       * picture, every time.
       *
       * The id is knowable without the resolve: an episode carries its own
       * `episodeId`, and for a movie the id we would have used (`item.id`)
       * IS `entry.id` — resolveVodItem is asked for exactly that id and
       * returns the meta for it. If an addon ever aliased one id to
       * another, this would ask about the id the user actually clicked,
       * which is the more defensible of the two answers anyway.
       *
       * The catch is attached immediately so a rejection landing before the
       * await below is not an unhandled rejection; the real handling stays
       * at the await, which still throws.
       */
      /**
       * EXCEPT FOR A FINISHED EPISODE. That card rolls forward to the next
       * episode (rolledForward), whose id is only knowable from the series'
       * seasons, so on this path alone the request waits for the meta
       * resolve below and then asks for the right episode. Every other
       * resume still asks at once.
       */
      const rolling = kind === "series" && !!entry.episodeId && isFinished(entry);
      let sourcesPromise = rolling
        ? undefined
        : resolveVodSources(kind, entry.episodeId ?? entry.id, { from: entry.from });
      sourcesPromise?.catch(() => {});

      let item = known;
      if (!item || (kind === "series" && item.seasons.length === 0)) {
        const full = await resolveVodItem(kind, entry.id, entry.from).catch(() => null);
        if (gen !== resolveGen.current) return; // cancelled while we waited
        if (full) item = full;
        // The catalog preview had no clearlogo; the full meta does —
        // upgrade the breathing art mid-resolve.
        if (full?.logo)
          setResolving((r) => (r ? { ...r, art: full.logo } : r));
      }
      if (!item) {
        // Resolve failed: land the detail page with the light entry data
        // instead of silently bouncing back to Home — Detail shows the
        // honest error + retry (metaState) from open()'s resolve.
        setResolving(null);
        void open({
          id: entry.id,
          ...(entry.from ? { from: entry.from } : {}),
          title: entry.title,
          kind,
          ...(entry.art ? { backdrop: entry.art } : {}),
          ...(entry.logo ? { logo: entry.logo } : {}),
          genres: [],
          cast: [],
          seasons: [],
        });
        return;
      }
      const episodeInfo =
        entry.season != null && entry.episode != null
          ? {
              season: entry.season,
              episode: entry.episode,
              title: entry.epTitle ?? "",
            }
          : undefined;
      // What plays: the card's own episode, or, when that was finished and
      // another follows, the next from its start. A finale (or seasons that
      // would not load) keeps the card's own, as before.
      const next = rolling ? rolledForward(entry, item.seasons) : null;
      const target = next
        ? episodeTarget(next.season, next.episode)
        : { episodeId: entry.episodeId, label: entry.label, episodeInfo };
      if (!sourcesPromise) {
        sourcesPromise = resolveVodSources(kind, target.episodeId ?? entry.id, { from: entry.from });
        sourcesPromise.catch(() => {});
      }
      try {
        // Already in flight since before the meta resolve above — by the
        // time we get here it is usually settled, so this await is free.
        // (A rolled-forward card asked just now, after that resolve.)
        const sources = await sourcesPromise;
        if (gen !== resolveGen.current) return; // cancelled while we waited
        // Cached only — see watchNow. This is the path that got a real
        // account rate-limited: quick-resume auto-played an uncached
        // source sight-unseen, then the tune watchdog re-requested it.
        // The source the entry was on, among the cached: its file, then its
        // binge group, then the first cached. A rolled-forward card is
        // another episode, so only the group carries over.
        const idx = pickResumeIndex(sources, {
          fileName: next ? undefined : entry.fileName,
          bingeGroup: entry.bingeGroup,
        });
        if (idx >= 0) {
          setPlaying({
            url: sources[idx].streamUrl,
            item,
            label: target.label,
            episodeId: target.episodeId,
            episodeInfo: target.episodeInfo,
            bingeGroup: sources[idx].bingeGroup,
            fileName: sources[idx].fileName,
            queue: sources.filter((s, i) => i !== idx && s.cached),
          });
          return;
        }
        // Nothing cached: land the episode's own source screen so the
        // pick (with its missing ⚡) is deliberate; movies get the detail
        // page below, which shows the same list.
        if (target.episodeId) {
          setResolving(null);
          navigate({
            at: "sources",
            item,
            episodeId: target.episodeId,
            episodeLabel: target.label,
            episodeInfo: target.episodeInfo,
          });
          return;
        }
      } catch {
        /* fall through to the browse path */
      }
      if (gen !== resolveGen.current) return;
      setResolving(null);
      void open(item);
    },
    [setPlaying, open, navigate, captureScroll, armResolve],
  );

  /**
   * The Library's Sources chip: land the source list for a Continue
   * Watching entry, playing nothing. Deliberately NOT quickResume with a
   * flag — quickResume's whole job is to find a cached source and start it,
   * and every exit it has (auto-play, the detail page, the source screen)
   * depends on that resolve. Someone asking "where is this from" wants the
   * list, so this skips the source resolve entirely: Detail does its own,
   * and the screen appears without waiting on a debrid round trip.
   */
  const openSources = useCallback(
    async (entry: WatchEntry, known?: VodItem) => {
      const kind = entry.kind ?? (entry.episodeId ? "series" : "movie");
      captureScroll();
      const gen = armResolve({
        art: known?.logo ?? entry.logo ?? known?.poster ?? entry.art,
        // entry.art is the landscape art when there is one (watching.ts).
        backdrop: known?.backdrop ?? entry.art ?? known?.poster,
        title: entry.title,
      });
      let item = known;
      // What we may have been handed is a CATALOG PREVIEW: an id, a title
      // and a poster. The source screen is the full Detail component, so a
      // preview renders it stripped — no backdrop, no clearlogo, no cast,
      // no synopsis. Resolve unless the item is already fleshed out. A
      // series additionally needs its seasons, or backing out of sources
      // lands on an empty episode list.
      const sparse =
        !item ||
        !item.synopsis ||
        (kind === "series" && item.seasons.length === 0);
      if (sparse) {
        const full = await resolveVodItem(kind, entry.id, entry.from).catch(() => null);
        if (gen !== resolveGen.current) return; // cancelled while we waited
        if (full) item = full;
      }
      setResolving(null);
      if (!item) {
        // Same honest fallback as quickResume: the detail page with the
        // light entry data, which shows the resolve error and a retry.
        void open({
          id: entry.id,
          ...(entry.from ? { from: entry.from } : {}),
          title: entry.title,
          kind,
          ...(entry.art ? { backdrop: entry.art } : {}),
          ...(entry.logo ? { logo: entry.logo } : {}),
          genres: [],
          cast: [],
          seasons: [],
        });
        return;
      }
      // A finished episode's card lists the NEXT episode's sources, the
      // one a click on its artwork would play (quickResume).
      const next = rolledForward(entry, item.seasons);
      const target = next
        ? episodeTarget(next.season, next.episode)
        : {
            episodeId: entry.episodeId,
            label: entry.label,
            episodeInfo:
              entry.season != null && entry.episode != null
                ? {
                    season: entry.season,
                    episode: entry.episode,
                    title: entry.epTitle ?? "",
                  }
                : undefined,
          };
      navigate({
        at: "sources",
        item,
        // Movies have no episodeId; the sources view renders their own
        // list from the item, which is why episodeId is optional on it.
        ...(target.episodeId ? { episodeId: target.episodeId } : {}),
        ...(target.label ? { episodeLabel: target.label } : {}),
        ...(target.episodeInfo ? { episodeInfo: target.episodeInfo } : {}),
      });
    },
    [navigate, open, captureScroll, armResolve],
  );

  // Skip Intro Phase 2: exact AniSkip intervals for the playing episode,
  // resolved async (imdb → MAL via the cached mapping index, then one API
  // call). Where AniSkip has nothing, AIOStreams' own markers when its sync
  // is connected (plan 023, A4). Everything fails soft to the chapter
  // heuristics in the overlay.
  const [aniSkips, setAniSkips] = useState<SkipRange[] | null>(null);
  useEffect(() => {
    setAniSkips(null);
    const p = playingRef.current;
    if (!p) return;
    let stale = false;
    playSkips(p.item, p.episodeId, p.episodeInfo?.season).then(
      (r) => {
        if (!stale && r.length) setAniSkips(r);
      },
      () => {},
    );
    return () => {
      stale = true;
    };
  }, [playing?.url, playing?.episodeId]);

  // In-playback source panel: slides over the video (which keeps playing);
  // picking a source switches the stream at the current position. Sources
  // resolve fresh on every open — debrid links are short-lived.
  // Three-state so close ANIMATES: the closing panel stays mounted until
  // its transition ends; reopening mid-close retargets from wherever it is.
  const [panelState, setPanelState] = useState<"open" | "closing" | null>(
    null,
  );
  const panelOpen = panelState === "open";
  const closePanel = useCallback(
    () => setPanelState((s) => (s === "open" ? "closing" : s)),
    [],
  );
  const [panelSources, setPanelSources] = useState<
    StreamSource[] | null | "failed"
  >(null);
  // The list Retry just resolved when nothing in it was cached (retrySource,
  // above): the panel opens on it rather than resolving a second time. Not
  // cleared by the effect that reads it, because StrictMode replays that
  // effect and the replay would resolve anyway. The Sources button clears it
  // before a normal open, which resolves fresh.
  const panelSeedRef = useRef<StreamSource[] | null>(null);
  useEffect(() => {
    // Playback gone = the portal host is gone: drop the panel instantly.
    if (!playing) setPanelState(null);
  }, [playing]);
  // The Library tab's Continue Watching cards resume through here: playback
  // lives on this screen, so that tab asks rather than plays. Same
  // mount-and-event drain as the item mailbox above, because the tab flip
  // unmounts the asker before a bare event could be heard.
  useEffect(() => {
    const consume = () => {
      const req = takeResumeRequest();
      if (!req) return;
      const { entry, intent } = req;
      const item = catalogItem(entry);
      // Same arming as the item mailbox: a resume that falls back to a
      // detail or source screen owes a return to the Library on back-out.
      // One that goes straight to playback pushes nothing and owes nothing.
      handoffArm.current = true;
      const run =
        intent === "sources"
          ? openSources(entry, item)
          : quickResume(entry, item);
      void run.finally(() => {
        handoffArm.current = false;
      });
    };
    if (hub) return; // as the item mailbox above
    consume();
    return onResumeRequest(consume);
  }, [quickResume, openSources, catalogItem, hub]);

  const [panelTick, setPanelTick] = useState(0);
  useEffect(() => {
    if (!panelOpen) return;
    const p = playingRef.current;
    if (!p) return;
    // Retry already put its list in panelSources: keep it, resolve nothing.
    if (panelSeedRef.current) return;
    let stale = false;
    setPanelSources(null);
    resolveVodSources(p.item.kind, p.episodeId ?? p.item.id, { from: p.item.from }).then(
      (list) => !stale && setPanelSources(list),
      () => !stale && setPanelSources("failed"),
    );
    return () => {
      stale = true;
    };
  }, [panelOpen, panelTick]);
  const pickPanelSource = useCallback(
    (src: StreamSource, all: StreamSource[]) => {
    const p = playingRef.current;
    if (!p) return;
    // Opened by Retry (the seed is only ever set there): the stream on screen
    // is dead, so picking it again is asking to open it again, which a
    // healthy one never needs. The addon can hand back the same url, and the
    // source that died is the one the viewer had chosen.
    const again = src.streamUrl === p.url;
    closePanel();
    if (again && !panelSeedRef.current) return; // already playing this one
    const entry = loadWatching().find((e) => e.id === p.item.id);
    const at =
      entry?.posSec && entry.posSec > 10
        ? Math.max(0, entry.posSec - 3)
        : undefined;
    dropPrefetch();
    setPlayingRaw({
      ...p,
      url: src.streamUrl,
      bingeGroup: src.bingeGroup,
      queue: all.filter((s) => s.id !== src.id && s.streamUrl !== p.url),
      resumeAt: at,
      // The same url counts as a new stream only with a new tick (streamKey).
      ...(again ? { reloadTick: (p.reloadTick ?? 0) + 1 } : {}),
    });
    setWatching(updateWatchingSource(p.item.id, src));
  },
    [closePanel],
  );
  // Memoized: rebuilt-per-render meta used to re-render the whole theater
  // chrome through useDirectOverlay's identity-keyed effect (see LiveScreen's
  // twin note).
  const playMeta = useMemo(
    () =>
      playing
        ? {
            channelName: playing.item.title,
            logo: playing.item.logo ?? playing.item.poster,
            backdrop: playing.item.backdrop ?? playing.item.poster,
            title: playing.label ?? playing.item.title,
            description: playing.item.synopsis,
            live: false,
            skips: aniSkips ?? undefined,
            vod: playing.episodeInfo
              ? {
                  ...playing.episodeInfo,
                  hasNext:
                    !!playing.episodeId &&
                    !!nextEpisode(playing.item.seasons, playing.episodeId),
                }
              : undefined,
          }
        : null,
    [playing, aniSkips],
  );
  // Identity of the CURRENT stream. reloadTick rides it so a Retry counts
  // as a new stream even when the re-resolve returned the identical url.
  const streamKey = playing ? `${playing.url}#${playing.reloadTick ?? 0}` : null;
  // A VLC failure belongs to the stream it came from. Once that one is gone
  // (the player closed, another picked) the note goes too, or playing the same
  // address again would show it before any attempt.
  useEffect(() => {
    setVlcNote((n) => (n && n.key === streamKey ? n : null));
  }, [streamKey]);
  const directApi = useDirectOverlay(
    isTauri() && !!playing && !playing.popped,
    streamKey,
    playMeta,
    {
      onClose: stop,
      onExpand: () => {},
      onCollapse: stop, // t / ✕ in theater = back to the catalog
      // VOD has no live edge — goLive reaches this handler ONLY as the
      // dead card's Retry (the watchdog's silent reload escalation is
      // gated on !vodSrc), so it re-resolves instead of re-loadfiling.
      onGoLive: retrySource,
      onFullscreen: () => setVodMode("fullscreen"),
      onExitFullscreen: () => setVodMode("theater"),
      // Same open sequence Live uses: heal the shell's clip hole BEFORE
      // Rust tears the video child down (losing that race flashes the
      // desktop through the still-cut hole), then popout_open captures
      // time-pos natively so the PiP resumes exactly there. The app STAYS
      // on the fullscreen stage, black, until the PiP closes — then
      // playback returns in-app at the popout's final position.
      onPopout: () => {
        if (!playing) return;
        // VLC (Settings → Playback): it plays from here on, and the app only
        // follows it (vlcSession.ts), so the player closes and the title's
        // page is back. Not started (no VLC, or refused): the player plays on.
        if (loadPopoutApp() === "vlc") {
          const asked = playing;
          setVlcNote(null);
          void (async () => {
            const st = await tauriMpvStatus().catch(() => null);
            const fail = await openInVlc(
              {
                itemId: asked.item.id,
                kind: asked.item.kind,
                title: asked.item.title,
                year: asked.item.year,
                episodeId: asked.episodeId,
                season: asked.episodeInfo?.season,
                from: asked.item.from,
                streamUrl: asked.url,
                counted: !!st?.dur && (st.pos ?? 0) / st.dur > 0.8,
              },
              vlcTitle(asked.item.title, asked.episodeInfo),
              playAgent,
              st?.pos ?? asked.resumeAt,
            );
            if (fail) return setVlcNote({ ...fail, key: `${asked.url}#${asked.reloadTick ?? 0}` });
            // Still that stream: a pick made while VLC started is not closed.
            if (playingRef.current?.url === asked.url) stop();
            setInVlc(true);
          })();
          return;
        }
        const shell = document.querySelector<HTMLElement>(".app-shell");
        if (shell) shell.style.clipPath = "";
        void tauriPopoutOpen(playing.url, false, undefined, playAgent).catch(() => {});
        // Old-app pattern: popping out drops OS fullscreen — the popped
        // placeholder is a normal windowed app view.
        setPlayingRaw({ ...playing, popped: true, mode: "theater" });
        if (isTauri()) void tauriSetFullscreen(false).catch(() => {});
      },
      onToggleFavorite: () => {},
      // Natural end of the file: mark the entry finished (full bar; next
      // play starts over), ledger the episode as watched, then either roll
      // the Up Next card (series with a next episode) or exit. Without
      // this, EOF took the live-death path — watchdog reload, restart at
      // 0:00, and the progress tick then shredding the saved position.
      onEnded: () => {
        // The picture is GONE the instant the file completes, so close the
        // clip hole. The completion branch deliberately leaves the bridge's
        // `loading` false (flipping it would re-arm the tune watchdog and
        // put a "reconnecting" card over the Up Next countdown), and the
        // hole gate rode `loading` alone — so it stayed CUT over an mpv
        // sitting at EOF with no video: the DESKTOP showed through for the
        // whole countdown plus the next episode's resolve. Readiness is
        // about "is there a picture", which is not the same question as
        // "is it loading".
        setVideoReady(false);
        setUpNextMini(null); // the fullscreen card takes over at true EOF
        const p = playingRef.current;
        if (p) {
          const e = loadWatching().find((x) => x.id === p.item.id);
          if (e?.durSec)
            setWatching(updateWatchingProgress(p.item.id, e.durSec, e.durSec));
          if (p.episodeId) {
            markWatched(p.item.id, p.episodeId);
            const nxt = nextEpisode(p.item.seasons, p.episodeId);
            if (nxt) {
              // Its sources, asked for now if the credits did not already:
              // the countdown below is time the roll no longer waits after.
              prefetchEpisode(nxt.episode.id, p.item.from);
              // Re-arm the countdown HERE, not just in the [upNext]
              // effect: after a fired countdown the state rests at 0, and
              // the fire effect would see 0 + the new card in the same
              // commit — episode 3 of a binge started with no card.
              setCountdown(countdownFrom(loadAutoplayNext()));
              setUpNext({ item: p.item, ...nxt });
              return; // stage stays; the Up Next card takes over
            }
          } else if (p.item.kind === "movie") filmWatched(p.item.id);
        }
        stop();
      },
      onNextSource: () => tryNextSource(),
      onNextEpisode: () => {
        const p = playingRef.current;
        if (!p?.episodeId) return;
        const nxt = nextEpisode(p.item.seasons, p.episodeId);
        if (nxt) void playEpisode(p.item, nxt.season, nxt.episode);
      },
      onSourcePanel: () => {
        panelSeedRef.current = null;
        setPanelState((st) => (st === "open" ? "closing" : "open"));
      },
      // Credits started/ended (overlay's AniSkip/chapter clock): pop the
      // corner Up Next while the episode still plays — never for movies,
      // never re-popping one the user dismissed this cycle.
      onCreditsWindow: (active) => {
        if (!active) return setUpNextMini(null);
        const p = playingRef.current;
        if (!p?.episodeId || p.popped) return;
        const nxt = nextEpisode(p.item.seasons, p.episodeId);
        if (!nxt || miniDismissedRef.current === nxt.episode.id) return;
        // The card's window is the first moment the next episode is likely:
        // ask for its sources now, so the roll has them (prefetch.ts).
        prefetchEpisode(nxt.episode.id, p.item.from);
        setUpNextMini({ item: p.item, ...nxt });
      },
    },
  );
  if (isTauri() && playing) setOverlayApiOverride(directApi);
  // First-frame gate for the shell hole (see InvertedPlayer.ready): the
  // status poll's loading signal — true re-arms on every play, false on
  // mpv's first presented frame.
  const [videoReady, setVideoReady] = useState(false);
  useEffect(() => directApi.onLoading((v) => setVideoReady(!v)), [directApi]);
  // A NEW stream is not ready, from the very render that carries it. The
  // bridge's loading re-arm lives in a parent effect, and child effects run
  // first, so InvertedPlayer would open the new url and cut the hole while
  // the PREVIOUS stream's ready=true was still in force. Belt to the
  // onEnded braces above: that covers completion, this covers every other
  // switch (episode pick, failover, panel source, Retry).
  const [readyKey, setReadyKey] = useState(streamKey);
  if (streamKey !== readyKey) {
    setReadyKey(streamKey);
    setVideoReady(false);
  }

  /* Resume-from-position is mpv's `start` now, handed to it on the load (see
   * InvertedPlayer's `start` prop). It used to be a one-shot absolute seek
   * fired on the first presented frame, which is the latest possible moment
   * to ask: mpv had already reached the network, filled its cache from byte
   * zero, decoded and shown 0:00, and the seek threw all of that away and
   * issued a fresh range request. You saw the opening scene, then a stall,
   * then your resume point.
   *
   * What follows is the SAFETY NET, not the mechanism. It watches where
   * playback actually landed and only acts if `start` did nothing, which
   * covers two cases neither of which can be checked from a dev container:
   *
   *   - A FRONTEND-ONLY update onto an older native build. This app ships
   *     frontend bundles independently of the binary (plan 008), and native
   *     builds before v0.8.196 have no `start` parameter on `inv_open`.
   *     Tauri drops unknown arguments without erroring, so resume would fail
   *     silently and every Continue Watching title would restart at 0:00.
   *     The frontend.json nativeVersion gate does not catch it, because the
   *     label is copied from tauri.conf.json rather than derived from what
   *     the bundle actually needs.
   *   - Any container or protocol where mpv declines to honour `start`.
   *     Verified working on a debrid mkv remux; that is one sample.
   *
   * Deliberately position-based rather than a version check: it heals the
   * fault rather than predicting it, so it needs no list of which builds
   * support what. */
  const resumedRef = useRef(false);
  useEffect(() => {
    const at = playing?.resumeAt;
    if (!at || at <= 0 || playing?.popped || !isTauri()) return;
    resumedRef.current = false;
    let timer = 0;
    const check = () => {
      if (resumedRef.current) return;
      resumedRef.current = true;
      // One poll after the first frame, so there is a clock to read. If mpv
      // had honoured `start` we would be near `at`; being near ZERO instead
      // is the signal. Half the resume point, capped at 10s, so a shallow
      // resume cannot false-positive on normal playback drift.
      timer = window.setTimeout(() => {
        const t = directApi.getTime?.();
        if (t && t.pos < Math.min(10, at / 2)) {
          console.warn(
            `[resume] mpv opened at ${t.pos.toFixed(1)}s, not ${at.toFixed(1)}s — seeking. Native build is probably older than the frontend.`,
          );
          directApi.seekAbs?.(at);
        }
      }, 700);
    };
    if (!directApi.getLoading()) check();
    const off = directApi.onLoading((l) => {
      if (!l) check();
    });
    return () => {
      window.clearTimeout(timer);
      off();
    };
  }, [
    playing?.url,
    playing?.resumeAt,
    playing?.popped,
    playing?.reloadTick,
    directApi,
  ]);

  // PiP closed → bring playback back in-app, resuming where the popout
  // got to (its final position rides the event; the watch entry catches
  // up too). Ignored unless we're actually in popped state.
  const playingRef = useRef(playing);
  playingRef.current = playing;
  useEffect(() => {
    if (!isTauri()) return;
    return onPopoutClosed((pos) => {
      const p = playingRef.current;
      if (!p?.popped) return;
      if (pos) setWatching(updateWatchingProgress(p.item.id, pos));
      // No position from the quitting core → fall back to the watch
      // entry (ticked up to the pop moment), then to the original resume.
      const fallback = pos
        ? undefined
        : resumePoint(loadWatching().find((e) => e.id === p.item.id));
      setPlayingRaw({
        ...p,
        popped: false,
        resumeAt: pos ? Math.max(0, pos - 1) : (fallback ?? p.resumeAt),
      });
    });
  }, []);

  // While popped: poll the floating window's position every second (the
  // old app's pattern) so Bring It Back / a reclaim resumes at the right
  // spot — and Continue Watching keeps ticking through the PiP session.
  const popPosRef = useRef(0);
  useEffect(() => {
    if (!playing?.popped || !isTauri()) return;
    popPosRef.current = 0;
    const itemId = playing.item.id;
    const episodeId = playing.episodeId;
    const film = playing.item.kind === "movie";
    const id = window.setInterval(() => {
      tauriPopoutPos()
        .then((p) => {
          if (p > 0) {
            popPosRef.current = p;
            const list = updateWatchingProgress(itemId, p);
            setWatching(list);
            // The 90% rule of the in-app tick, so finishing in the pop-out
            // and closing it still ticks the episode (or tells MAL of a film).
            // The window reports no duration: the entry's, from the in-app
            // ticks before the pop, and only for this same episode.
            const e = list.find((x) => x.id === itemId);
            if (e?.episodeId === episodeId && isFinished({ posSec: p, durSec: e?.durSec })) {
              if (episodeId) markWatched(itemId, episodeId);
              else if (film) filmWatched(itemId);
            }
          }
        })
        .catch(() => {});
    }, 1000);
    return () => window.clearInterval(id);
  }, [playing]);
  // "Bring It Back": read the popout's position, close it silently (no
  // popout-closed event — stop_popout takes ownership first), resume here.
  // Fallback chain: live read → last 1s-poll value → the watch entry —
  // a fresh read that RESOLVES 0.0 (popout died under the click) must not
  // discard a whole PiP session's worth of polled progress.
  const bringBack = useCallback(async () => {
    const p = playingRef.current;
    if (!p?.popped) return;
    let pos = 0;
    try {
      pos = await tauriPopoutPos();
    } catch {
      /* fall through the chain */
    }
    if (!(pos > 0)) pos = popPosRef.current;
    await tauriPopoutStop().catch(() => {});
    const fallback =
      pos > 0
        ? undefined
        : resumePoint(loadWatching().find((e) => e.id === p.item.id));
    setPlayingRaw({
      ...p,
      popped: false,
      resumeAt: pos > 0 ? Math.max(0, pos - 1) : (fallback ?? p.resumeAt),
    });
  }, []);
  // Unmounting this screen while popped (any escape hatch to another tab)
  // must not orphan the pop-out: nothing would track it, and LiveScreen's
  // popout-closed listener would misread its close as a live reclaim.
  useEffect(
    () => () => {
      if (playingRef.current?.popped) void tauriPopoutStop().catch(() => {});
    },
    [],
  );

  // Trakt (plan 015, T2): what plays here is scrobbled, start to stop. Does
  // nothing until Trakt is connected.
  useTraktScrobble(
    playing
      ? {
          itemId: playing.item.id,
          kind: playing.item.kind,
          title: playing.item.title,
          year: playing.item.year,
          episodeId: playing.episodeId,
          popped: playing.popped,
        }
      : null,
  );

  // AIOStreams (plan 023, A2): what plays here is reported to it too, so its
  // other apps show it. Does nothing until its sync is connected, and nothing
  // for a play from your own Jellyfin or a provider's playlist.
  useAiojfReport(
    // Only the addon's own: a file from a Jellyfin or a playlist is not AIOStreams'.
    playing && !playing.item.from
      ? {
          itemId: playing.item.id,
          kind: playing.item.kind,
          episodeId: playing.episodeId,
          season: playing.episodeInfo?.season,
          popped: playing.popped,
        }
      : null,
  );

  // Your Jellyfin (plan 027, D5): a play from it is reported to it, so its
  // other apps show it and resume from it. Nothing for any other source.
  useJfReport(
    playing && playing.item.from === "jf"
      ? {
          itemId: playing.item.id,
          kind: playing.item.kind,
          episodeId: playing.episodeId,
          streamUrl: playing.url,
          popped: playing.popped,
        }
      : null,
  );

  // MyAnimeList (plan 021): what a tick needs to find the title on MAL
  // (whether it is anime, and a series' seasons).
  const playingItem = playing?.item;
  useEffect(() => {
    if (playingItem) rememberForMal(playingItem);
  }, [playingItem]);

  // Progress tick: every 5s while playing, mirror pos/dur into the watch
  // entry — powers resume and the Continue Watching progress bar.
  useEffect(() => {
    if (!playing || playing.popped || !isTauri()) return;
    const itemId = playing.item.id;
    const episodeId = playing.episodeId;
    const film = playing.item.kind === "movie";
    const id = window.setInterval(() => {
      tauriMpvStatus()
        .then((st) => {
          if (st.pos != null && st.pos > 0)
            setWatching(
              updateWatchingProgress(itemId, st.pos, st.dur ?? undefined),
            );
          // 90% through = watched, same threshold resumePoint treats as
          // finished — credits-skippers and next-episode jumps get their
          // checkmarks without reaching hard EOF (markWatched dedupes). A
          // film has no checkmark, but MAL hears of it (plan 021).
          const done =
            st.pos != null && st.dur != null && st.dur > 0 && st.pos >= st.dur * 0.9;
          if (done && episodeId) markWatched(itemId, episodeId);
          else if (done && film) filmWatched(itemId);
        })
        .catch(() => {});
    }, 5000);
    return () => window.clearInterval(id);
  }, [playing]);
  const chromeHostRef = useRef<HTMLDivElement | null>(null);
  if (isTauri() && !chromeHostRef.current) {
    const host = document.createElement("div");
    host.id = "inv-chrome";
    chromeHostRef.current = host;
  }
  // One mount per stream (url key, NOT the playing identity — mode flips
  // must not re-force the window state setVodMode owns). While popped the
  // host comes DOWN: an empty full-window layer above the app swallowed
  // every click. The initial mode is applied here off the ref.
  const playingUrl = playing?.url ?? null;
  const popped = !!playing?.popped;
  useEffect(() => {
    const host = chromeHostRef.current;
    if (!host || !playingUrl || popped) return;
    document.body.appendChild(host);
    void tauriSetFullscreen(
      playingRef.current?.mode === "fullscreen",
    ).catch(() => {});
    return () => {
      host.remove();
    };
  }, [playingUrl, popped]);

  // Coming back off the stage (playback ended, or a resolve fell through to
  // a browse screen): the scroll container is a fresh element, so put the
  // captured position back. Layout effect so it lands before the paint.
  const staged = playing != null || resolving != null;
  useLayoutEffect(() => {
    if (!staged) restoreScroll();
  }, [staged, restoreScroll]);

  if (resolving && !playing && isTauri()) {
    return (
      <div className="vod-stage vod-stage--popped">
        {/* The first half of the loading screen the player finishes
          * (VodLoading): same wash, same logo, the bar at its first stage. */}
        <VodLoading
          art={resolving.art}
          backdrop={resolving.backdrop}
          title={resolving.title}
          stage="finding"
          slow={slowResolve}
        >
          {/* A WAY OUT, and a reason to wait.
            *
            * Resolving is one or two addon requests and they inherit the
            * Rust client's 30 second timeout, so a slow or dead addon left
            * this on screen for up to a minute: the stage sits above the
            * header, so the nav was covered, and App's Escape handler bows
            * out while a .vod-stage exists, so Escape did nothing either.
            * There was no control on the screen at all.
            *
            * The bar's label turns to "Still looking for a source" once the
            * wait stops looking normal, so a fast resolve never flashes it. */}
          <Button
            variant="secondary"
            size="sm"
            type="button"
            className="tune__vodcancel"
            onClick={cancelResolve}
          >
            Cancel
          </Button>
        </VodLoading>
      </div>
    );
  }

  if (playing && isTauri()) {
    return (
      <div className={"vod-stage" + (playing.popped ? " vod-stage--popped" : "")}>
        <div id="player-slot" className="vod-stage__slot" />
        {!playing.popped && (
          <InvertedPlayer
            // Remount on Retry: a re-resolve can return the same url, and
            // InvertedPlayer only re-opens when the url changes.
            key={playing.reloadTick ?? 0}
            url={playing.url}
            squared
            ready={videoReady}
            start={playing.resumeAt}
            userAgent={playAgent}
          />
        )}
        {!playing.popped &&
          chromeHostRef.current &&
          createPortal(
            <TheaterOverlay
              frame={playing.mode}
              // Same reason: the overlay keys its watchdog/track/prefs
              // resets on this, and a retry IS a new stream.
              playbackKey={streamKey}
              showId={playing.item.id}
              vod
            />,
            chromeHostRef.current,
          )}
        {panelState &&
          !playing.popped &&
          chromeHostRef.current &&
          createPortal(
            <>
              {/* Click-away backdrop: marked data-interactive so the
                * overlay's click-to-pause skips it (TheaterOverlay only
                * pauses on clicks OUTSIDE [data-interactive]) — a click
                * off the panel closes the panel, nothing else. */}
              <div
                className={
                  "vod-panel__backdrop" +
                  (panelState === "closing"
                    ? " vod-panel__backdrop--closing"
                    : "")
                }
                data-interactive
                onClick={closePanel}
              />
              <div
                className={
                  "vod-panel" +
                  (panelState === "closing" ? " vod-panel--closing" : "")
                }
                data-interactive
                onTransitionEnd={(e) => {
                  if (panelState === "closing" && e.target === e.currentTarget)
                    setPanelState(null);
                }}
              >
              <div className="vod-panel__head">
                <h3>Sources</h3>
                <Button variant="ghost" size="icon-sm"
                  type="button"
                  className="player__btn"
                  aria-label="Close sources"
                  onClick={closePanel}
                >
                  <CloseIcon className="size-4.5" />
                </Button>
              </div>
              <div className="vod-panel__list">
                {panelSources === null && (
                  <StateCard size="tile" onImage role="status" busy title="Finding Sources…" />
                )}
                {panelSources === "failed" && (
                  <StateCard
                    size="tile"
                    onImage
                    role="alert"
                    icon={<WarnIcon size={22} />}
                    title="Couldn’t Load Sources"
                    actions={
                      <Button
                        variant="default"
                        type="button"
                        onClick={() => setPanelTick((t) => t + 1)}
                      >
                        Try Again
                      </Button>
                    }
                  />
                )}
                {Array.isArray(panelSources) && panelSources.length === 0 && (
                  <StateCard size="tile" onImage icon={<PlayIcon size={22} />} title="No Sources Available" />
                )}
                {Array.isArray(panelSources) && panelSources.length > 0 && (
                  // The film page's rows (plan 019, K10), the one playing
                  // keeping its ring. The panel's head names it, so the
                  // one-list case needs no label of its own.
                  <SourceList
                    sources={panelSources}
                    currentUrl={playing.url}
                    fallbackLabel={null}
                    onPick={(src) => pickPanelSource(src, panelSources)}
                  />
                )}
              </div>
              </div>
            </>,
            chromeHostRef.current,
          )}
        {/* PORTALED like the player chrome: the app shell has the video
          * hole clipped out of it, so anything rendered in-shell inside
          * the hole region is invisible (the first Up Next render was —
          * mpv's gray idle fill showed through instead). */}
        {upNext &&
          !playing.popped &&
          chromeHostRef.current &&
          createPortal(
            <div className="upnext" data-interactive>
              {/* Wallpaper behind the card: at EOF mpv idles and its gray
                * fill showed through the hole (or, raced, a frozen last
                * frame). The detail page's backdrop art makes it
                * deterministic and worth looking at. */}
              {(upNext.item.backdrop ?? upNext.item.poster) && (
                <img
                  className="upnext__art"
                  src={upNext.item.backdrop ?? upNext.item.poster}
                  alt=""
                  aria-hidden
                />
              )}
              <div className="upnext__scrim" aria-hidden />
              {upNext.episode.still && (
                <img
                  className="upnext__still"
                  src={upNext.episode.still}
                  alt=""
                  aria-hidden
                />
              )}
              <p className="upnext__eyebrow">Up Next</p>
              <h2 className="upnext__title">
                S{upNext.season.number} · E{upNext.episode.number}:{" "}
                {upNext.episode.title}
              </h2>
              {countdown !== null && (
                <p className="upnext__count">Playing in {countdown}s</p>
              )}
              <div className="upnext__actions">
                <Button
                  variant="default"
                  type="button"
                  onClick={() => void playUpNext()}
                >
                  Play Now
                </Button>
                <Button
                  variant="secondary"
                  type="button"
                  onClick={stop}
                >
                  Cancel
                </Button>
              </div>
            </div>,
            chromeHostRef.current,
          )}
        {/* Mini Up Next: corner popup while the credits play — content
          * keeps rolling, no countdown, no takeover. Stands down for the
          * fullscreen EOF card and while the source panel is open. */}
        {upNextMini &&
          !upNext &&
          !panelState &&
          !playing.popped &&
          chromeHostRef.current &&
          createPortal(
            <div className="upnext-mini" data-interactive>
              {(upNextMini.episode.still ?? upNextMini.item.backdrop) && (
                <img
                  className="upnext-mini__thumb"
                  src={upNextMini.episode.still ?? upNextMini.item.backdrop}
                  alt=""
                  aria-hidden
                />
              )}
              <div className="upnext-mini__body">
                <p className="upnext-mini__eyebrow">Up Next</p>
                <p className="upnext-mini__title">
                  S{upNextMini.season.number} · E{upNextMini.episode.number}:{" "}
                  {upNextMini.episode.title}
                </p>
                <div className="upnext-mini__actions">
                  <Button
                    variant="default"
                    // The mini card is a 300-ish px box in the corner, so
                    // its two buttons are compact. That used to be a padding
                    // and font-size override in stream.css; both are Button
                    // utilities now, so it has to be the size prop.
                    size="sm"
                    type="button"
                    onClick={() => {
                      const m = upNextMini;
                      setUpNextMini(null);
                      void playEpisode(m.item, m.season, m.episode);
                    }}
                  >
                    Play Now
                  </Button>
                </div>
              </div>
              <Button variant="chip" size="icon-chip"
                type="button"
                className="player__btn upnext-mini__close"
                aria-label="Dismiss"
                onClick={() => {
                  miniDismissedRef.current = upNextMini.episode.id;
                  setUpNextMini(null);
                }}
              >
                <CloseIcon className="size-3.5" />
              </Button>
            </div>,
            chromeHostRef.current,
          )}
        {vlcNote &&
          vlcNote.key === streamKey &&
          !playing.popped &&
          chromeHostRef.current &&
          createPortal(
            <div className="vlc-note" role="alert" data-interactive>
              <span className="vlc-note__msg">
                {vlcNote.missing
                  ? "VLC isn’t installed."
                  : `Couldn’t open VLC: ${vlcNote.why.replace(/\.+$/, "")}.`}
              </span>
              {vlcNote.missing && (
                <Button
                  variant="link"
                  size="sm"
                  type="button"
                  onClick={() => openExternal("https://www.videolan.org/vlc/")}
                >
                  Download VLC
                </Button>
              )}
              <Button variant="chip" size="icon-chip"
                type="button"
                className="player__btn"
                aria-label="Dismiss"
                onClick={() => setVlcNote(null)}
              >
                <CloseIcon className="size-3.5" />
              </Button>
            </div>,
            chromeHostRef.current,
          )}
        {playing.popped && (
          <div className="vod-pip">
            {(playing.item.logo ?? playing.item.poster) && (
              <img
                className="vod-pip__logo"
                src={playing.item.logo ?? playing.item.poster}
                alt=""
                aria-hidden
              />
            )}
            <p className="vod-pip__hint">Player popped out.</p>
            <Button
              variant="default"
              type="button"
              onClick={() => void bringBack()}
            >
              Bring It Back
            </Button>
            {/* ✕ = done with the pop-out too: close it and land on the
              * source selector (the view under the stage). */}
            <Button variant="chip" size="icon-chip"
              type="button"
              className="player__btn vod-pip__close"
              aria-label="Close pop-out"
              onClick={() => {
                void tauriPopoutStop().catch(() => {});
                stop();
              }}
            >
              <CloseIcon className="size-5" />
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    // Off home, the detail/episode screens go full-bleed: no scroll-box
    // padding, backdrop to the window edges, under the floating header.
    <div
      ref={scrollRef}
      className={"stream" + (view.at === "home" ? "" : " stream--full")}
      onScroll={(e) => {
        // Home only: the detail screens share this container, and their
        // offsets mean nothing to the row grid.
        if (view.at === "home") homeScroll.current = e.currentTarget.scrollTop;
      }}
    >
      {view.at === "home" && (
        <Home
          load={load}
          jf={jf}
          xt={xt}
          layout={layout}
          onEditHome={onEditHome}
          onRetry={() => setVodTick((t) => t + 1)}
          onOpen={cardOpen}
          onWatchNow={watchNow}
          watching={watching}
          onClearWatching={(id) => setWatching(clearWatching(id))}
          onOpenWatching={(e) => {
            void quickResume(e, catalogItem(e));
          }}
          onSourcesWatching={(e) => {
            // `items` only holds what the CURRENTLY loaded catalog rows
            // contain, while Continue Watching renders from localStorage —
            // so a title started from Discover, from My List, or from a row
            // that has since rotated out is simply absent. The old `if
            // (item)` swallowed exactly those clicks and did nothing at
            // all, which is what "the Sources button doesn't work" was.
            // openSources resolves the item itself and falls back to the
            // detail page when even that fails, so a miss is no longer a
            // dead end.
            void openSources(e, catalogItem(e));
          }}
        />
      )}
      {view.at === "title" && (
        <Detail
          item={view.item}
          onBack={goBack}
          onOpenItem={open}
          onPlaySource={(s, queue) =>
            setPlaying({
              url: s.streamUrl,
              item: view.item,
              bingeGroup: s.bingeGroup,
              fileName: s.fileName,
              queue,
            })
          }
        />
      )}
      {view.at === "episodes" && (
        <Episodes
          // One show's page per show. The palette can open a series over
          // another's page, and the reused page kept the last show's
          // season: the next one opened on the wrong season with its
          // season bar scrolled past both its options.
          key={view.item.id}
          item={view.item}
          metaState={metaState?.id === view.item.id ? metaState.s : "ready"}
          onRetryMeta={() => void resolveIntoView(view.item)}
          onBack={goBack}
          onPick={(episodeId, episodeLabel, episodeInfo) =>
            navigate({
              at: "sources",
              item: view.item,
              episodeId,
              episodeLabel,
              episodeInfo,
            })
          }
        />
      )}
      {view.at === "sources" && (
        <Detail
          item={view.item}
          episodeId={view.episodeId}
          episodeLabel={view.episodeLabel}
          onBack={goBack}
          onPlaySource={(s, queue) =>
            setPlaying({
              url: s.streamUrl,
              item: view.item,
              label: view.episodeLabel,
              episodeId: view.episodeId,
              episodeInfo: view.episodeInfo,
              bingeGroup: s.bingeGroup,
              fileName: s.fileName,
              queue,
            })
          }
        />
      )}
      {inVlc &&
        createPortal(
          <div className="live-toast" role="status">
            <span className="live-toast__msg">Playing in VLC</span>
          </div>,
          document.body,
        )}
    </div>
  );
}

// ---------------------------------------------------------------------------

/** What the row renderers below draw from: the page's loaded state. Stream
 * draws them in one fixed order and Home in the saved one (plan 033), from
 * this, so the two can't drift. */
interface RowData {
  aio: VodData | null;
  jfData: VodData | null;
  aioOn: boolean;
  jfOn: boolean;
  featured: VodItem[];
  activeWatching: WatchEntry[];
  metaFields: CardMetaField[];
  onOpen: (i: VodItem) => void;
  onWatchNow: (i: VodItem) => void;
  onClearWatching: (id: string) => void;
  onOpenWatching: (e: WatchEntry) => void;
  onSourcesWatching: (e: WatchEntry) => void;
  /** Home's live rows (plan 033, phase 2). Empty on Stream's own page. */
  live: LiveRowsData;
}

/** The carousel, in the style Appearance picks. Whether it is wanted at all is
 * the caller's: Stream's Featured Carousel switch, Home's row switch. */
function CarouselRow({ d }: { d: RowData }) {
  const fluent = useFluent();
  if (d.featured.length === 0) return null;
  if (fluent) return <FluentHero items={d.featured} onOpen={d.onOpen} onWatchNow={d.onWatchNow} />;
  return loadHeroStyle() === "large" ? (
    <LargeHero items={d.featured} onOpen={d.onOpen} onWatchNow={d.onWatchNow} />
  ) : (
    <Hero items={d.featured} onOpen={d.onOpen} />
  );
}

function ContinueRow({ d, title }: { d: RowData; title?: string }) {
  if (d.activeWatching.length === 0) return null;
  return (
    <section className="media-row">
      <h3 className="media-row__title">{title ?? "Continue Watching"}</h3>
      <RowScroller>
        {d.activeWatching.map((e) => (
          <ContinueCard
            key={e.id}
            entry={e}
            metaFields={d.metaFields}
            onOpen={() => d.onOpenWatching(e)}
            onSources={() => d.onSourcesWatching(e)}
            onClear={() => d.onClearWatching(e.id)}
          />
        ))}
      </RowScroller>
    </section>
  );
}

/** What AIOStreams has next for you (plan 023, A5): its own rows, empty ones
 * not drawn, and your Jellyfin's own (plan 027, D5). `title` is Home's name
 * for the Next Up row(s): AIOStreams' takes it, and your Jellyfin's adds "on
 * Jellyfin" when both are signed in, so the two rows never share a name. */
function UpNextBlock({ d, title }: { d: RowData; title?: string }) {
  return (
    <>
      {d.aio && <UpNextRows catalog={d.aio.items} metaFields={d.metaFields} onOpen={d.onOpen} title={title} />}
      {d.jfOn && (
        <JfUpNextRow
          catalog={d.jfData?.items ?? NO_ITEMS}
          metaFields={d.metaFields}
          onOpen={d.onOpen}
          shared={d.aioOn}
          title={title}
        />
      )}
    </>
  );
}

function CatalogRow({ d, b, title }: { d: RowData; b: Shown; title?: string }) {
  return (
    <section className="media-row">
      <h3 className="media-row__title">{title ?? b.row.title}</h3>
      <RowScroller>
        {b.row.itemIds.map((id) => {
          const item = b.items.get(id);
          return item ? <Card key={id} item={item} metaFields={d.metaFields} onOpen={d.onOpen} /> : null;
        })}
      </RowScroller>
    </section>
  );
}

/**
 * The rows, as Stream's page and as Home's. Without `layout` this is Stream:
 * the carousel, Continue Watching, Up Next, then every catalog row, in that
 * order, with the playlists' folders after them. With one it is Home: the same
 * renderers in the order Settings → Home gives, a row only when it is on and
 * has something in it. The states (no sources, loading, an error) are shared.
 */
function Home({
  load,
  jf,
  xt,
  layout,
  onEditHome,
  onOpen,
  onWatchNow,
  watching,
  onClearWatching,
  onOpenWatching,
  onSourcesWatching,
  onRetry,
}: {
  load: Load;
  jf: JfLoad;
  xt: XtLoad;
  /** Home's rows. None is Stream's own page. */
  layout?: readonly HomeRow[];
  onEditHome?: () => void;
  onOpen: (i: VodItem) => void;
  onWatchNow: (i: VodItem) => void;
  watching: WatchEntry[];
  onClearWatching: (id: string) => void;
  onOpenWatching: (e: WatchEntry) => void;
  onSourcesWatching: (e: WatchEntry) => void;
  onRetry: () => void;
}) {
  const fluent = useFluent();
  // Read during render rather than into state: App owns the Settings
  // modal, so closing it re-renders this tree and the change lands then.
  // Not live WHILE Settings is open, unlike cardMeta below — the modal is
  // over the top of it, so there is nothing to see. (Home's rows are live:
  // layout.ts fires the event StreamScreen listens to.)
  const showHero = loadShowHero();

  // Which details the cards show — flips live while Settings is open.
  const [metaFields, setMetaFields] = useState<CardMetaField[]>(loadCardMeta);
  useEffect(() => onCardMetaChange(setMetaFields), []);
  // The tab's states are the StateCard (plan 019, K8).
  const aioOn = !!loadAioConn();
  const jfOn = jf.status !== "off";
  // A provider's playlist counts once it has been seen to hold a movie or a show
  // (hasXtLibrary, which is known at launch), or while a playlist never read
  // yet is loading. Not when its panel fails the list calls before it was ever
  // read: most playlists are live TV only, and that user's Stream says "No
  // Movies or Shows Yet" as it always did, not that a catalog failed.
  const xtOn =
    xt.status !== "off" && (hasXtLibrary() || (xt.status === "loading" && xtLibraryPending()));
  // What is ready from each source. One that is not never holds back the
  // other: your Jellyfin up and the addon down still shows your library.
  const aio = aioOn && load.status === "ready" ? load.data : null;
  const jfData = jf.status === "ready" ? jf.data : null;
  const xtData = xtOn && xt.status === "ready" ? xt.data : null;

  // Home only. A catalog row it has not seen is added at the end, switched on
  // (layout.ts), as the catalogs land. So are On Now and Today's Games, once,
  // when there is a live source.
  const catalogIds = useMemo(
    () => [aio, jfData, xtData].flatMap((data) => data?.rows.map((r) => r.id) ?? []),
    [aio, jfData, xtData],
  );
  const liveSource = useLiveSource();
  useEffect(() => {
    if (!layout) return;
    const next = withAutoRows(withNewCatalogRows(layout, catalogIds), loadOffered(), liveSource);
    if (next !== layout) saveHomeRows(next);
  }, [layout, catalogIds, liveSource]);
  // The live rows' data, read only for a row that is on (and only on Home).
  const live = useLiveRows(layout, liveSource);
  // The sport menu on Today's Games saves its pick on the row (none is All Sports).
  const pickSport = useCallback(
    (sport?: string) => {
      if (layout) saveHomeRows(layout.map((r) => (r.kind === "games" ? { ...r, sport } : r)));
    },
    [layout],
  );
  // And Up Next's rows draw themselves from what the last sync stored, so
  // whether Home has anything at all has to hear one land. So does a Saved row,
  // since a Trakt sync can change the Trakt Watchlist.
  const [synced, setSynced] = useState(0);
  const onHome = !!layout;
  useEffect(() => {
    if (!onHome) return;
    const again = () => setSynced((n) => n + 1);
    window.addEventListener(AIOJF_SYNCED, again);
    window.addEventListener(JF_SYNCED, again);
    window.addEventListener(TRAKT_SYNCED, again);
    return () => {
      window.removeEventListener(AIOJF_SYNCED, again);
      window.removeEventListener(JF_SYNCED, again);
      window.removeEventListener(TRAKT_SYNCED, again);
    };
  }, [onHome]);
  // Phase 3's rows. Saved: the Library's lists, read only while a Saved row is
  // on, as the Library draws them. Trakt: asked for only for a Trakt row that
  // is on, and only signed in (useTraktRows). Both as the cards the Library
  // draws, made once, so the memoized cards do not redraw with Home.
  const wantsSaved = !!layout?.some((r) => r.kind === "saved" && r.on);
  const saved = useMemo(
    () =>
      new Map(
        wantsSaved ? loadLists().map((l) => [l.id, { name: l.name, items: l.entries.map(toItem) }] as const) : [],
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `synced` is the reread
    [wantsSaved, synced],
  );
  const traktRaw = useTraktRows(layout, onHome);
  const traktItems = useMemo(
    () => new Map(Object.entries(traktRaw).map(([list, entries]) => [list, entries.map(toItem)] as const)),
    [traktRaw],
  );

  // Home with a live row that has something: the page is that row, whatever
  // the catalogs are doing. And a setup with no stream source at all but live
  // rows on (live TV only) is Home's own "Nothing on Home", not a prompt to
  // add a catalog. The states below are for a page with nothing else to show.
  const liveAny = !!layout && layout.some((r) => r.on && liveHas(r.kind, live));
  const liveOnly = !!layout && liveSource && !aioOn && !jfOn && !xtOn && layout.some((r) => r.on && isLive(r.kind));
  const skipStates = liveAny || liveOnly;
  if (!aioOn && !jfOn && !xtOn && !skipStates) {
    return (
      <StateCard
        className="stream__note"
        icon={<StreamIcon size={28} />}
        title="No Movies or Shows Yet"
        sub="Sign in to AIOStreams or Jellyfin, or add an Xtream playlist with movies and shows, in Settings → Sources."
      />
    );
  }
  if (!aio && !jfData && !xtData && !skipStates) {
    if ((aioOn && load.status === "loading") || jf.status === "loading" || xt.status === "loading")
      return (
        <StateCard
          className="stream__note"
          role="status"
          busy
          title="Loading Your Catalog…"
        />
      );
    const aioErr = aioOn && load.status === "error" ? load.message : null;
    const jfErr = jf.status === "error" ? jf.message : null;
    const xtErr = xt.status === "error" ? xt.message : null;
    return (
      <StateCard
        className="stream__note"
        role="alert"
        icon={<WarnIcon size={28} />}
        title="Couldn’t Load Your Catalog"
        sub={
          <>
            {aioErr ?? jfErr ?? xtErr}.{" "}
            {aioErr
              ? loadAioConn()?.kind === "signin"
                ? "Check your AIOStreams sign-in in Settings → Sources → Stream."
                : "Check the manifest URL in Settings → Sources → Stream."
              : jfErr
                ? "Check your Jellyfin sign-in in Settings → Sources → Stream."
                : "Check your playlist in Settings → Sources."}
          </>
        }
        // Live's error states retry; siblings match (the audit's dead-end
        // finding).
        actions={
          <Button variant="default" type="button" onClick={onRetry}>
            Try Again
          </Button>
        }
      />
    );
  }
  // The hero is the addon's picks; with none (no addon, or it is down) it is
  // drawn from your Jellyfin's libraries, and failing those, your playlists'.
  const heroFrom = [aio, jfData, xtData].find((d) => d && d.featured.length > 0) ?? null;
  const featured = (heroFrom?.featured ?? [])
    .map((id) => heroFrom?.items.get(id))
    .filter((v): v is VodItem => !!v);
  // Finished movies retire from Continue Watching (display-only filter —
  // the entry survives for resume bookkeeping).
  const activeWatching = watching.filter((e) => !retiredFromContinue(e));
  // The rows to draw, each with the items it names: the addon's, then your
  // Jellyfin's, then your playlists'. The sources never share a map, so a title
  // in two is two cards, each opening its own source.
  const libs = xtData ? xtLibraries() : [];
  const shown: Shown[] = [
    ...(aio ? aio.rows.map((row) => ({ row, items: aio.items })) : []),
    ...(jfData ? jfData.rows.map((row) => ({ row, items: jfData.items })) : []),
    ...(xtData ? xtData.rows.map((row) => ({ row, items: xtData.items })) : []),
  ];
  const d: RowData = {
    aio,
    jfData,
    aioOn,
    jfOn,
    featured,
    activeWatching,
    metaFields,
    onOpen,
    onWatchNow,
    onClearWatching,
    onOpenWatching,
    onSourcesWatching,
    live,
  };

  // The playlists' end of the page (plan 028). With no other source and no row
  // picked, the folders ARE the page; otherwise one button opens the Rows
  // drawer, whether or not a row is picked yet. Home shows the folders too: a
  // setup with only a playlist's library has nothing else to draw.
  const xtRows = !!xtData && xtData.rows.length > 0;
  const folderPage = libs.length > 0 && !aioOn && !jfOn && !xtRows;

  if (layout) {
    // Home. A row is drawn when it is on and has something in it, the way Up
    // Next has always been: an empty one is not an empty heading. Needs a
    // Source is the exception, and is drawn whatever is behind it.
    const byId = new Map(shown.map((b) => [b.row.id, b]));
    const stored = aio ? loadAiojf() : null;
    const upNext =
      (stored ? (stored.nextUp?.length ?? 0) + (stored.upcoming?.length ?? 0) : 0) +
      (jfOn ? (loadJf().nextUp?.length ?? 0) : 0);
    const drawn = layout.filter((r) => {
      if (!r.on) return false;
      switch (r.kind) {
        case "carousel":
          return featured.length > 0;
        case "continue":
          return activeWatching.length > 0;
        case "upnext":
          return upNext > 0;
        case "catalog":
          return (byId.get(r.id)?.row.itemIds.length ?? 0) > 0;
        case "saved":
          return (saved.get(r.list)?.items.length ?? 0) > 0;
        case "trakt":
          return (traktItems.get(r.list)?.length ?? 0) > 0;
        case "needs":
          return true;
        default:
          return liveHas(r.kind, live);
      }
    });
    // A live row that is on and has not answered yet (the channel catalog, ESPN)
    // is not an empty one: say it is loading, not that Home has nothing.
    if (drawn.length === 0 && !folderPage && live.pending)
      return <StateCard className="stream__note" role="status" busy title="Loading Home…" />;
    if (drawn.length === 0 && !folderPage)
      return (
        <StateCard
          className="stream__note"
          icon={<StreamIcon size={28} />}
          title="Nothing on Home"
          sub="Every row is switched off or has nothing in it."
          actions={
            onEditHome && (
              <Button variant="default" type="button" onClick={onEditHome}>
                Edit Home
              </Button>
            )
          }
        />
      );
    return (
      <>
        {fluent && <FlPageTitle>Home</FlPageTitle>}
        {/* Pinned to the top, outside the rows, as on Stream. */}
        {drawn.some((r) => r.kind === "carousel") && <CarouselRow d={d} />}
        <div className="stream__rows">
          {drawn.map((r) =>
            r.kind === "continue" ? (
              <ContinueRow key={r.id} d={d} title={r.title} />
            ) : r.kind === "upnext" ? (
              <UpNextBlock key={r.id} d={d} title={r.title} />
            ) : r.kind === "catalog" ? (
              <CatalogRow key={r.id} d={d} b={byId.get(r.id)!} title={r.title} />
            ) : r.kind === "onnow" ? (
              <ChannelRow key={r.id} title={r.title ?? "On Now"} cards={live.onNow} clock={live.clock} />
            ) : r.kind === "recent" ? (
              <ChannelRow key={r.id} title={r.title ?? "Recent Channels"} cards={live.recent} clock={live.clock} />
            ) : r.kind === "games" ? (
              <GamesRow key={r.id} title={r.title ?? "Today’s Games"} games={live.games} sport={r.sport} onSport={pickSport} />
            ) : r.kind === "recordings" ? (
              <RecordingsRow key={r.id} title={r.title ?? "Recordings"} recordings={live.recordings} now={live.now} clock={live.clock} />
            ) : r.kind === "saved" ? (
              <TitlesRow
                key={r.id}
                kind="saved"
                title={r.title ?? saved.get(r.list)?.name ?? "Saved"}
                items={saved.get(r.list)?.items ?? NO_CARDS}
                metaFields={metaFields}
                onOpen={onOpen}
              />
            ) : r.kind === "trakt" ? (
              <TitlesRow
                key={r.id}
                kind="trakt"
                title={r.title ?? TRAKT_NAMES[r.list]}
                items={traktItems.get(r.list) ?? NO_CARDS}
                metaFields={metaFields}
                onOpen={onOpen}
              />
            ) : r.kind === "needs" ? (
              <NeedsRow key={r.id} title={r.title} />
            ) : null,
          )}
          {folderPage && <XtCollections />}
        </div>
      </>
    );
  }

  // After the rows, the playlists' end of the page (plan 028): the folders
  // (`folderPage`, above) or the button that opens the Rows drawer.
  // A "ready" catalog can still be EMPTY (buildVod swallows per-catalog
  // failures into empty rows) — without this branch that rendered a
  // completely blank tab. Discover and Live both narrate the same state. A
  // playlist's library is never empty in this sense: its folders are the page.
  if (
    featured.length === 0 &&
    activeWatching.length === 0 &&
    libs.length === 0 &&
    shown.every((b) => b.row.itemIds.length === 0)
  )
    return (
      <StateCard
        className="stream__note"
        icon={<MoviesIcon size={28} />}
        title="Nothing came back from your catalogs."
        sub={
          aioOn
            ? loadAioConn()?.kind === "signin"
              ? "Every catalog came back empty. Try again in a minute."
              : "The manifest loaded but every catalog returned empty. Check the manifest in Settings → Sources, or try again in a minute."
            : jfOn
              ? "Your Jellyfin has no movie or show libraries to show. Check them in Jellyfin, or try again in a minute."
              : "Your playlist has no movies or shows to show. Check it in Settings → Sources, or try again in a minute."
        }
      />
    );
  return (
    <>
      {fluent && <FlPageTitle>Stream</FlPageTitle>}
      {/* Entirely, and with no gap: the rows are the next element, so
        * turning it off just lets them start at the top. */}
      {showHero && <CarouselRow d={d} />}
      <div className="stream__rows">
        <ContinueRow d={d} />
        <UpNextBlock d={d} />
        {shown.map((b) => (
          <CatalogRow key={b.row.id} d={d} b={b} />
        ))}
        {folderPage && <XtCollections />}
        {libs.length > 0 && !folderPage && <XtRowsDrawer edit={xtRows} />}
      </div>
    </>
  );
}

/** The shelf hero (plan 031): one 16:9 card in focus, the rest 2:3 posters at
 * its height, and the focused title's details under the card. The sizes are
 * all CSS (stream.css: the focused card is 1.8x a Continue Watching card);
 * the component hands it the slot (`--v`, `--s0`) and nothing else. The
 * index is VIRTUAL (unbounded, forward-only on
 * auto-advance); the cards are a moving window of slots, each showing
 * items[slot mod n], so wrapping from the 9th back to the 1st is just one
 * more slide to the right, forever. Hovering the section, or focus inside
 * it, pauses the auto-advance. Clicking the focused card (or Enter on it)
 * opens the title; clicking a poster slides it in; ← → move while focus is
 * in the hero; a drag moves the shelf and settles on a poster. */
function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}
/** The shelf's reach behind the focused card, in slots: the previous card
 * peeks in at the left, one more waits off screen. Ahead the reach comes from
 * the window's width (`fit` in Hero): twice what shows, so a click on the
 * farthest poster has everything its slide brings into view already mounted
 * and loaded. */
const HERO_BEHIND = 2;
/** A drag moves at most this many cards, so a pull far past the shelf can't
 * keep mounting cards (or land on one never mounted). */
const HERO_MAX_DRAG = 12;
const clampDrag = (n: number) => Math.max(-HERO_MAX_DRAG, Math.min(HERO_MAX_DRAG, n));
/** How long a moved shelf keeps every card it passed over mounted: the 620ms
 * slide (stream.css, `--dur`) and a frame, with slack for the eased-in tail
 * (the last pixels of the shrink land late on a slow frame). Dropping a card
 * sooner takes it off screen mid-slide. */
const HERO_SETTLE_MS = 900;
function Hero({ items, onOpen }: { items: VodItem[]; onOpen: (i: VodItem) => void }) {
  const [v, setV] = useState(0); // virtual index, never wraps
  const [width, setWidth] = useState(0);
  /** Posters after the focused card it takes to reach the window's right edge
   * (3 at 1920px wide, 1 at 1280). */
  const [fit, setFit] = useState(2);
  const [hovered, setHovered] = useState(false);
  /** Keyboard focus is inside the carousel. Autoplay used to pause for the
   * mouse alone, so a focused button slid off screen 8s later, taking the
   * focus ring with it. */
  const [focused, setFocused] = useState(false);
  /** The slot whose meta and synopsis are on the page. It trails `v` by the
   * fade-out, so the old words leave before the new ones arrive. */
  const [said, setSaid] = useState(0);
  const hostRef = useRef<HTMLElement | null>(null);
  /** Probes as wide as the CSS says: a poster and a gap, and the focused card
   * and a gap. The sizes are read off the page, not worked out here. */
  const stepRef = useRef<HTMLSpanElement | null>(null);
  const leadRef = useRef<HTMLSpanElement | null>(null);
  const count = items.length;
  // Layout effect: measured BEFORE first paint, so no width-0 frame exists.
  useLayoutEffect(() => {
    const el = hostRef.current;
    const step = stepRef.current;
    const lead = leadRef.current;
    if (!el || !step || !lead) return;
    const measure = () => {
      setWidth(el.clientWidth);
      const s = step.getBoundingClientRect().width;
      if (s > 0) setFit(Math.max(0, Math.ceil((el.clientWidth - lead.getBoundingClientRect().width) / s)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    ro.observe(step);
    ro.observe(lead);
    return () => ro.disconnect();
  }, []);
  // A picture under the header (plan 022). Scrolled, the hero passes under
  // the header, whose scrim is the page's colour: in light, a white haze
  // over the art with dark ink on it. While the focused card overlaps the
  // header, the root says so and the header takes the picture's ink
  // (tokens.css, .on-picture), which is what dark already draws.
  useEffect(() => {
    const host = hostRef.current;
    const scroller = host?.closest<HTMLElement>(".stream");
    if (!host || !scroller) return;
    const root = document.documentElement;
    let raf = 0;
    const check = () => {
      raf = 0;
      const card = host.querySelector(".shero__card--active")?.getBoundingClientRect();
      const header = document.querySelector(".header")?.getBoundingClientRect();
      const under = !!card && !!header && card.height > 0 && card.top < header.bottom && card.bottom > header.top;
      if (under !== (root.dataset.headerOver === "picture")) {
        if (under) root.dataset.headerOver = "picture";
        else delete root.dataset.headerOver;
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      delete root.dataset.headerOver;
    };
  }, []);
  // Transitions stay OFF (stream.css, `--k`) until a frame has painted at the
  // measured geometry, otherwise entering the tab animates the slide from
  // the width-0 layout ("the slider moves in a bit"). Same guard snaps
  // (not glides) the shelf on window resizes.
  const [animReady, setAnimReady] = useState(false);
  const lastW = useRef(width);
  if (lastW.current !== width) {
    lastW.current = width;
    if (animReady) setAnimReady(false);
  }
  useEffect(() => {
    if (animReady || width === 0) return;
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => setAnimReady(true)),
    );
    return () => cancelAnimationFrame(id);
  }, [animReady, width]);
  /** A drag is under way (a ref: it must not re-render the hero per move). */
  const dragging = useRef(false);
  useEffect(() => {
    // Paused under the pointer, with focus inside, mid-drag, and never at
    // all under reduced motion: content that moves on its own has to be
    // stoppable, and a preference against motion is the clearest "stop".
    if (hovered || focused || REDUCED_MOTION || count < 2) return;
    const id = window.setInterval(() => {
      if (!dragging.current) setV((x) => x + 1);
    }, 8000);
    return () => window.clearInterval(id);
  }, [hovered, focused, count]);
  useEffect(() => {
    if (said === v) return;
    const id = window.setTimeout(() => setSaid(v), 240);
    return () => window.clearTimeout(id);
  }, [v, said]);
  // An arrow key moves the focus ring with the focused card: the one that
  // had it is a poster now, and Enter on a poster would slide back.
  const refocus = useRef(false);
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    hostRef.current?.querySelector<HTMLElement>(".shero__card--active")?.focus({ preventScroll: true });
  }, [v]);

  // Drag (Adam): the shelf follows the pointer 1:1, and on release settles on
  // the nearest poster; a flick of under a step still moves one. After a few
  // px it is a drag and never a click. lib/useDragScroll maps the pointer to
  // scrollLeft, which does not fit a shelf that snaps to steps, so its
  // safeguards (a lost up event, the latch on the trailing click) are
  // repeated here.
  const drag = useRef<{ x: number; lastX: number; lastT: number; vx: number; on: boolean } | null>(null);
  const justDragged = useRef(false);
  /** Whole steps the pointer has dragged the shelf, so the cards ahead of it
   * mount before it gets there. */
  const [pull, setPull] = useState(0);
  const stopDrag = useCallback(() => {
    drag.current = null;
    dragging.current = false;
    setPull(0);
    const host = hostRef.current;
    if (!host) return;
    delete host.dataset.drag;
    host.style.removeProperty("--drag");
  }, []);
  useEffect(() => {
    window.addEventListener("blur", stopDrag);
    return () => window.removeEventListener("blur", stopDrag);
  }, [stopDrag]);
  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    if (e.button !== 0 || count < 2) return;
    justDragged.current = false;
    drag.current = { x: e.clientX, lastX: e.clientX, lastT: e.timeStamp, vx: 0, on: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    const host = hostRef.current;
    if (!d || !host) return;
    // Fires on plain hover too; no button down means the gesture is over,
    // whatever events did or did not arrive.
    if (e.buttons === 0) return stopDrag();
    const dx = e.clientX - d.x;
    if (!d.on && Math.abs(dx) < 6) return; // click slop
    if (!d.on) {
      d.on = true;
      dragging.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      host.dataset.drag = "";
    }
    d.vx = (e.clientX - d.lastX) / Math.max(1, e.timeStamp - d.lastT);
    d.lastX = e.clientX;
    d.lastT = e.timeStamp;
    host.style.setProperty("--drag", `${dx}px`);
    const step = stepRef.current?.getBoundingClientRect().width ?? 0;
    if (step > 0) setPull(clampDrag(Math.round(-dx / step)));
  };
  const onPointerUp = (e: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    stopDrag();
    if (!d?.on) return;
    justDragged.current = true;
    // Self-heal: if the trailing click never arrives, don't leave the latch
    // armed to eat a later real one.
    window.setTimeout(() => {
      justDragged.current = false;
    }, 250);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    // A step is one poster and a gap, read off the page (a probe as wide as
    // the CSS says), not worked out here.
    const step = stepRef.current?.getBoundingClientRect().width ?? 0;
    let n = step > 0 ? clampDrag(Math.round(-(e.clientX - d.x) / step)) : 0;
    if (n === 0 && Math.abs(d.vx) > 0.35) n = d.vx < 0 ? 1 : -1;
    if (n) setV((x) => x + n);
  };

  // The cards mounted. A move mounts the union of the window before and after
  // it and keeps it until the slide has finished: rebasing the track mid-slide
  // would drop the card that is shrinking (a focused card is wider than the
  // slots the margin stands in for, so the rest jump) and mount cards in view.
  // Widened here, in render, so no frame draws the narrower window.
  const [reach, setReach] = useState({ lo: 0, hi: 0 });
  const aim = v + pull;
  const lo = Math.min(reach.lo, v, aim);
  const hi = Math.max(reach.hi, v, aim);
  if (lo !== reach.lo || hi !== reach.hi) setReach({ lo, hi });
  useEffect(() => {
    if (pull || (reach.lo === v && reach.hi === v)) return;
    const id = window.setTimeout(() => setReach({ lo: v, hi: v }), HERO_SETTLE_MS);
    return () => window.clearTimeout(id);
  }, [v, pull, reach]);
  const first = count < 2 ? v : lo - HERO_BEHIND;
  // Three screens ahead at rest, so a fast drag never reaches a poster that
  // only started loading when it began (CI's runner dragged five posters
  // along in under a second and caught one mid-load). A drag mounts one
  // screen further still. Never fewer than a fast five-poster drag reveals
  // (five, the screen, and two): bigger cards fit fewer to a screen (1.0.23).
  const ahead = Math.max((pull ? 4 : 3) * fit + 1, fit + 7);
  const slots = count < 2 ? [v] : Array.from({ length: hi + ahead - first + 1 }, (_, i) => first + i);
  // The 16:9 art loads for the cards in view and one past them, since any of
  // them can be clicked and grow (a poster loads wherever it is mounted).
  // Around both ends of a move: a drag can land past the cards in view.
  const wantArt = (slot: number) => slot >= Math.min(v, aim) - HERO_BEHIND && slot <= Math.max(v, aim) + fit + 1;
  const out = said !== v && !REDUCED_MOTION;
  // The shelf is on the move, or has not settled from one (reach is back to
  // {v, v} HERO_SETTLE_MS after it): the cards are flat then and measure
  // again when it stops (HeroCard).
  const moving = pull !== 0 || reach.lo !== v || reach.hi !== v;
  const note = items[mod(REDUCED_MOTION ? v : said, count)];
  /** The focused title, now: the ambient colour follows `v` and not `said`. */
  const focusItem = items[mod(v, count)];
  const style: CSSProperties & Record<`--${string}`, string | number> = { "--v": v, "--s0": first };
  return (
    <section
      className={"shero" + (animReady ? " shero--ready" : "") + (moving ? " shero--moving" : "")}
      ref={hostRef}
      aria-roledescription="carousel"
      aria-label="Featured"
      style={style}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setFocused(false);
      }}
      onKeyDown={(e) => {
        if (count < 2 || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
        e.preventDefault();
        refocus.current = true;
        setV((x) => x + (e.key === "ArrowRight" ? 1 : -1));
      }}
    >
      <HeroAmbient src={focusItem.backdrop ?? focusItem.poster ?? null} fallback={focusItem.poster ?? null} />
      {/* The glow (Adam: keep it): the same shelf again, blurred and
        * brightened, sliding in lockstep behind the real one across the full
        * width, so every card lights its own rim. Same geometry, same
        * transition, so the light never trails the picture. Dark only. */}
      <span className="shero__step" ref={stepRef} aria-hidden />
      <span className="shero__lead" ref={leadRef} aria-hidden />
      <div className="shero__glowbox" aria-hidden>
        <div className="shero__glowtrack">
          {slots.map((slot) => {
            const item = items[mod(slot, count)];
            if (!item) return null;
            return (
              <div
                key={`${slot}:${item.id}`}
                className={
                  "shero__glowcard" +
                  (slot === v ? " shero__glowcard--active" : "") +
                  (!item.backdrop && item.poster ? " shero__nobd" : "")
                }
              >
                <HeroLayers item={item} backdrop={item.backdrop ?? null} poster={item.poster ?? null} art={wantArt(slot)} />
              </div>
            );
          })}
        </div>
      </div>
      <div
        className="shero__viewport"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={stopDrag}
        onLostPointerCapture={stopDrag}
        // The click after a drag lands on whatever the pointer was released
        // over, the focused card included; it must not open the title.
        onClickCapture={(e) => {
          if (!justDragged.current) return;
          justDragged.current = false;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div className="shero__track">
          {slots.map((slot) => {
            const item = items[mod(slot, count)];
            if (!item) return null;
            const active = slot === v;
            return (
              <HeroCard
                key={`${slot}:${item.id}`}
                item={item}
                active={active}
                art={wantArt(slot)}
                still={!moving}
                // The focused card opens the title; a poster slides in.
                onClick={() => (active ? onOpen(item) : setV(slot))}
              />
            );
          })}
        </div>
      </div>
      <div className={"shero__info" + (out ? " shero__info--out" : "")}>
        <p className="shero__meta">
          {[
            note.year,
            note.runtimeMin ? `${note.runtimeMin} min` : null,
            note.kind === "series" ? "Series" : "Movie",
          ]
            .filter(Boolean)
            // " · ", the app's one separator (016 4.5): three
            // spaces under `white-space: pre` read as a layout gap
            // rather than as a list.
            .join(" · ")}
          {note.rating ? (
            <span className="shero__rating">
              {" · "}★ {note.rating.toFixed(1)}/10
            </span>
          ) : null}
        </p>
        {note.synopsis && <p className="shero__synopsis">{note.synopsis}</p>}
      </div>
    </section>
  );
}

/** The ambient canvases' size: a quarter of the box (1440 x 1300) and the
 * 120px of margin round it, which the blur and the fade are painted at. */
const AMBIENT_W = 420;
const AMBIENT_H = 385;
/** The art, cropped to cover, blurred (90px at full size), more saturated, and
 * faded down the page (opaque at the top, 0.6 at 45%, clear at the bottom of
 * the 1300px box). Painted once per pick: see stream.css, `.shero__ambient`. */
function paintAmbient(c: HTMLCanvasElement, src: string | null, fallback: string | null = null) {
  const g = c.getContext("2d");
  if (!g) return;
  g.clearRect(0, 0, AMBIENT_W, AMBIENT_H);
  if (!src) return;
  const img = new Image();
  img.onload = () => {
    if (c.dataset.src !== src) return; // a newer pick took this layer
    // Drawn larger than the canvas, or the blur fades out at its edges.
    const k = Math.max((AMBIENT_W + 60) / img.naturalWidth, (AMBIENT_H + 60) / img.naturalHeight);
    const w = img.naturalWidth * k;
    const h = img.naturalHeight * k;
    g.clearRect(0, 0, AMBIENT_W, AMBIENT_H);
    g.filter = "blur(22px) saturate(1.5)";
    g.drawImage(img, (AMBIENT_W - w) / 2, (AMBIENT_H - h) / 2, w, h);
    g.filter = "none";
    const fade = g.createLinearGradient(0, 30, 0, AMBIENT_H - 30);
    fade.addColorStop(0, "#000");
    fade.addColorStop(0.45, "rgb(0 0 0 / 0.6)");
    fade.addColorStop(1, "transparent");
    g.globalCompositeOperation = "destination-in";
    g.fillStyle = fade;
    g.fillRect(0, 0, AMBIENT_W, AMBIENT_H);
    g.globalCompositeOperation = "source-over";
  };
  // A backdrop that fails falls back to the poster, as the shelf's card does
  // (from review: the wash went blank).
  img.onerror = () => {
    if (c.dataset.src === src && fallback && fallback !== src) {
      c.dataset.src = fallback;
      paintAmbient(c, fallback);
    }
  };
  img.src = src;
}

/** The focused title's art, blurred to colour behind the top of the page
 * (stream.css, `.shero__ambient`). It lives in the shelf, which already knows
 * the focused title, so the page needs nothing passed up. Two layers: the one
 * not showing takes the new picture and fades in over the other. */
function HeroAmbient({ src, fallback }: { src: string | null; fallback: string | null }) {
  const [slot, setSlot] = useState<{ urls: (string | null)[]; on: number }>({ urls: [src, null], on: 0 });
  if (slot.urls[slot.on] !== src) {
    const on = 1 - slot.on;
    setSlot({ urls: slot.urls.map((u, i) => (i === on ? src : u)), on });
  }
  const layers = useRef<(HTMLCanvasElement | null)[]>([null, null]);
  useEffect(() => {
    slot.urls.forEach((u, i) => {
      const c = layers.current[i];
      if (c && (c.dataset.src ?? "") !== (u ?? "")) {
        c.dataset.src = u ?? "";
        paintAmbient(c, u, fallback);
      }
    });
    // fallback changes with src (the same title), and a layer already showing
    // its picture is not repainted (the dataset check), so this costs nothing.
  }, [slot, fallback]);
  // Lagoon lights the whole page from this art (lib/pageAmbient.ts). Any other
  // theme does nothing here, and the page's own lights come back when the
  // shelf goes or the theme changes.
  const lit = useSyncExternalStore(subscribeShowing, lagoonShowing);
  useEffect(() => {
    if (lit) publishPageAmbient(src ?? fallback);
    else clearPageAmbient();
  }, [lit, src, fallback]);
  useEffect(() => clearPageAmbient, []);
  return (
    <div className="shero__ambient" aria-hidden>
      {slot.urls.map((_, i) => (
        <canvas
          key={i}
          ref={(el) => {
            layers.current[i] = el;
          }}
          className={i === slot.on ? "on" : undefined}
          width={AMBIENT_W}
          height={AMBIENT_H}
        />
      ))}
    </div>
  );
}

/** One card of the shelf: a button whose name is the title. Only the focused
 * one is a tab stop; the posters are reached by click, drag or the arrows.
 * A picture that fails to load counts as missing (HeroLayers draws the
 * fallbacks).
 *
 * The picture leans and catches the sheen the row cards do, a poster with
 * Card's own props and the wide focused card more gently. The button stays
 * OUTSIDE the Tilt, as Card's and
 * ContinueCard's do: it keeps the focus ring and the click, and the details
 * under the shelf don't lean. The logo is inside, so it leans with the
 * picture. The library works the lean out from a rect it cached on
 * mouseenter, and a sliding card's rect is wrong the moment it moves, so a
 * moving shelf holds every card flat (stream.css, `.shero--moving`), no lean
 * is worked out meanwhile (`still`), and when it stops each card measures
 * again. Disabling the tilt doesn't flatten it: the library keeps its angles. */
function HeroCard({ item, active, art, still, onClick }: { item: VodItem; active: boolean; art: boolean; still: boolean; onClick: () => void }) {
  const [backdropBad, setBackdropBad] = useState(false);
  const [posterBad, setPosterBad] = useState(false);
  const backdrop = !backdropBad && item.backdrop ? item.backdrop : null;
  const poster = !posterBad && item.poster ? item.poster : null;
  const tilt = useRef<Tilt>(null);
  const wasStill = useRef(still);
  // Layout effect: it measures at the first frame of the settle, before the
  // card's own transform transition (the library's, 650ms) has moved off flat.
  useLayoutEffect(() => {
    if (still && !wasStill.current) {
      tilt.current?.setSize();
      tilt.current?.mainLoop(new CustomEvent("autoreset"));
    }
    wasStill.current = still;
  }, [still]);
  return (
    <button
      type="button"
      aria-label={item.title}
      tabIndex={active ? 0 : -1}
      className={"shero__card" + (active ? " shero__card--active" : "") + (!backdrop && poster ? " shero__nobd" : "")}
      onClick={onClick}
    >
      <Tilt
        ref={tilt}
        className="shero__tilt"
        tiltEnable={!REDUCED_MOTION && still}
        // The focused card is about 2.7x a poster's width, so the same 5
        // degrees at the library's 1000px perspective swung its near edge
        // ~34px past itself, over its neighbours 16px away (Adam). Weaker
        // and seen from further off, it overhangs ~10px. 2.5 and 1.005 since
        // 1.0.23's bigger card: 3 and 1.01 left it 1.5px off its neighbours.
        tiltMaxAngleX={active ? 2.5 : 5}
        tiltMaxAngleY={active ? 2.5 : 5}
        perspective={active ? 2500 : 1000}
        scale={REDUCED_MOTION ? 1 : active ? 1.005 : 1.03}
        transitionSpeed={650}
        glareEnable={!REDUCED_MOTION}
        glareMaxOpacity={0.12}
        glarePosition="all"
        glareBorderRadius="var(--radius-card)"
      >
        <HeroLayers
          item={item}
          backdrop={backdrop}
          poster={poster}
          art={art}
          onBackdropError={() => setBackdropBad(true)}
          onPosterError={() => setPosterBad(true)}
        />
        <span className="shero__scrim" aria-hidden />
        <HeroTitle key={item.logo ?? item.id} item={item} />
      </Tilt>
    </button>
  );
}

/** A card's two pictures, each at its own size however wide the card is:
 * the 16:9 art as wide as the focused card, the poster as wide as a poster,
 * both anchored at the left, and the card's width reveals or covers them
 * (stream.css has the fading). Missing art (plan 031):
 *  - no 16:9 art: the poster, blurred and darkened, stands in for it, and
 *    the sharp poster sits at the card's right;
 *  - no poster: the 16:9 art, cropped to the poster's box;
 *  - neither: the card's colour and the title's first letter, as a row's
 *    card does. */
function HeroLayers({
  item,
  backdrop,
  poster,
  art,
  onBackdropError,
  onPosterError,
}: {
  item: VodItem;
  backdrop: string | null;
  poster: string | null;
  /** Load the 16:9 art. Once on it stays on. */
  art: boolean;
  onBackdropError?: () => void;
  onPosterError?: () => void;
}) {
  const wide = backdrop ?? poster;
  const tall = poster ?? backdrop;
  const [armed, setArmed] = useState(art);
  if (art && !armed) setArmed(true);
  return (
    <>
      <div className={"shero__layer shero__layer--b" + (wide ? "" : " shero__layer--bare")}>
        {wide && armed && (
          <img
            key={wide}
            className={"shero__art art-in" + (backdrop ? "" : " shero__art--blur")}
            src={wide}
            alt=""
            decoding="async"
            draggable={false}
            onLoad={artLoaded}
            onError={backdrop ? onBackdropError : onPosterError}
          />
        )}
      </div>
      <div className="shero__layer shero__layer--p">
        {tall ? (
          <img
            key={tall}
            className="shero__poster art-in"
            src={tall}
            alt=""
            decoding="async"
            draggable={false}
            onLoad={artLoaded}
            onError={poster ? onPosterError : onBackdropError}
          />
        ) : (
          <span className="shero__mono">{item.title.slice(0, 1)}</span>
        )}
      </div>
    </>
  );
}

/** The hero card's title: the clearlogo, or the name in type when there is
 * no logo or it fails to load. It used to be the browser's broken-image box
 * with the name as its alt text. Either way it only fades in, at its final
 * size and place, once the card has grown (stream.css, `.shero__mark`). */
function HeroTitle({ item }: { item: VodItem }) {
  const [failed, setFailed] = useState(false);
  if (!item.logo || failed)
    // Past a short name the type steps down (stream.css): about two lines.
    return <span className={"shero__mark shero__title" + (item.title.length > 18 ? " shero__title--long" : "")}>{item.title}</span>;
  return (
    <img
      className="shero__mark shero__logo"
      src={item.logo}
      alt={item.title}
      draggable={false}
      onLoad={artLoaded}
      onError={() => setFailed(true)}
    />
  );
}

/** The large hero, the first one (Figma 133-721), back as the second style
 * (Settings, Appearance, Stream, Carousel Style): a ~80vh sliding carousel
 * that never rewinds. Its own classes (`.lhero`) keep it clear of the shelf's
 * `.shero`. The index is VIRTUAL (unbounded, forward-only on auto-advance); slides
 * are a moving window of absolute-positioned cards, each showing
 * items[slot mod n], so wrapping from the 9th back to the 1st is just one
 * more slide to the right, forever. Hovering the section pauses the
 * auto-advance; the active card wears the Figma glow; neighbors stay at
 * full strength and click-slide. */
const LARGE_GAP = 30;
function largeMargin(w: number): number {
  // Side inset ≈ 15% of the window, clamped sane. The card is ~15%
  // thinner than full-bleed and the neighbors fill the reveal.
  return Math.min(320, Math.max(200, w * 0.15));
}
function LargeHero({
  items,
  onOpen,
  onWatchNow,
}: {
  items: VodItem[];
  onOpen: (i: VodItem) => void;
  onWatchNow: (i: VodItem) => void;
}) {
  const [v, setV] = useState(0); // virtual index, never wraps
  const [width, setWidth] = useState(0);
  const [hovered, setHovered] = useState(false);
  /** Keyboard focus is inside the carousel. Autoplay used to pause for the
   * mouse alone, so a focused Watch now slid 1,000px off screen 8s later,
   * taking the focus ring with it. */
  const [focused, setFocused] = useState(false);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const count = items.length;
  // Layout effect: measured BEFORE first paint, so no width-0 frame exists.
  useLayoutEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // A picture under the header (plan 022). Scrolled, the hero passes under
  // the header, whose scrim is the page's colour: in light, a white haze
  // over the art with dark ink on it. While the active card overlaps the
  // header, the root says so and the header takes the picture's ink
  // (tokens.css, .on-picture), which is what dark already draws.
  useEffect(() => {
    const host = hostRef.current;
    const scroller = host?.closest<HTMLElement>(".stream");
    if (!host || !scroller) return;
    const root = document.documentElement;
    let raf = 0;
    const check = () => {
      raf = 0;
      const card = host.querySelector(".lhero__card--active")?.getBoundingClientRect();
      const header = document.querySelector(".header")?.getBoundingClientRect();
      const under = !!card && !!header && card.height > 0 && card.top < header.bottom && card.bottom > header.top;
      if (under !== (root.dataset.headerOver === "picture")) {
        if (under) root.dataset.headerOver = "picture";
        else delete root.dataset.headerOver;
      }
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(check);
    };
    check();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      scroller.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      delete root.dataset.headerOver;
    };
  }, []);
  // Track transitions stay OFF until a frame has painted at the measured
  // geometry, otherwise entering the tab animates the 650ms slide from
  // the width-0 layout ("the slider moves in a bit"). Same guard snaps
  // (not glides) the tracks on window resizes.
  const [animReady, setAnimReady] = useState(false);
  const lastW = useRef(width);
  if (lastW.current !== width) {
    lastW.current = width;
    if (animReady) setAnimReady(false);
  }
  useEffect(() => {
    if (animReady || width === 0) return;
    const id = requestAnimationFrame(() =>
      requestAnimationFrame(() => setAnimReady(true)),
    );
    return () => cancelAnimationFrame(id);
  }, [animReady, width]);
  useEffect(() => {
    // Paused under the pointer, with focus inside, and never at all under
    // reduced motion: content that moves on its own has to be stoppable,
    // and a preference against motion is the clearest "stop" there is.
    if (hovered || focused || REDUCED_MOTION || count < 2) return;
    const id = window.setInterval(() => setV((x) => x + 1), 8000);
    return () => window.clearInterval(id);
  }, [hovered, focused, count]);

  const m = largeMargin(width);
  const cardW = Math.max(0, width - 2 * m);
  const step = cardW + LARGE_GAP;
  // The hero's Apple TV lean rides an inner wrapper (see .lhero__tilt);
  // the slide div's transform is carousel geometry and stays untouched.
  const reducedMotion = REDUCED_MOTION;

  // Window of live slots around the current one: both neighbors visible,
  // one extra each side so a slide-in mounts before it enters the frame.
  // One extra slot AHEAD of the window: the next-next card mounts and
  // decodes ~8s before it ever enters the frame, so a slide never pays
  // an image decode mid-animation.
  const slots = [v - 2, v - 1, v, v + 1, v + 2, v + 3];
  return (
    <div
      className="lhero"
      ref={hostRef}
      role="region"
      aria-label="Featured"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setFocused(false);
      }}
    >
      {/* Adam's shadow slider: the same carousel again, blurred, masked
        * to the stationary (android-style) box behind the center slot.
        * The box never moves; the blurred art sliding through it IS the
        * ambient light reacting to the cards, in exact lockstep (same
        * geometry, same transition). The inner track's offset subtracts
        * the box's own left so both tracks align in screen space. */}
      <div
        className="lhero__glowbox"
        aria-hidden
        style={{ left: m - 210, width: cardW + 420 }}
      >
        <div
          className="lhero__glowtrack"
          style={{
            transform: `translateX(${210 - v * step}px)`,
            transition: animReady ? undefined : "none",
          }}
        >
          {slots.map((slot) => {
            const item = items[((slot % count) + count) % count];
            const art = item?.backdrop ?? item?.poster;
            return art ? (
              <img
                key={`${slot}:${art}`}
                className={slot === v ? "lhero__glow--lit" : undefined}
                src={art}
                alt=""
                decoding="async"
                onLoad={artLoaded}
                style={{ left: slot * step, width: cardW }}
              />
            ) : null;
          })}
        </div>
      </div>
      <div
        className="lhero__track"
        // react-parallax-tilt caches each card's rect on mouseenter, and
        // a slide moves cards WITHOUT re-firing enter (the pointer never
        // "leaves" per the hover state), so every slid card tilts
        // against a rect that's stale by one step, pinning the math at
        // its clamp (reads as a dead hover; only the never-slid first
        // card worked). The lib re-measures on window resize, so poke
        // that when the track's own slide settles. Guard target +
        // property: transitionend bubbles up from the tilt wrappers.
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && e.propertyName === "transform") {
            window.dispatchEvent(new Event("resize"));
          }
        }}
        style={{
          transform: `translateX(${m - v * step}px)`,
          transition: animReady ? undefined : "none",
        }}
      >
        {slots.map((slot) => {
          const item = items[((slot % count) + count) % count];
          if (!item) return null;
          const active = slot === v;
          return (
            <div
              key={slot}
              role="button"
              tabIndex={active ? 0 : -1}
              onKeyDown={(e) => {
                // The card's own key only: Enter on Watch Now bubbled up here
                // and opened the page as well as playing (from review).
                if (active && e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) onOpen(item);
              }}
              className={"lhero__card" + (active ? " lhero__card--active" : "")}
              style={{ left: slot * step, width: cardW }}
              // Whole-card click: neighbors slide into place; the ACTIVE
              // card opens the title's source-selection screen (the
              // buttons stopPropagation, so Watch Now stays instant-play).
              onClick={() => (active ? onOpen(item) : setV(slot))}
            >
              {/* Tilt wraps art+scrim+text but NOT the card div (its
                * left/width + translateZ(0) are the carousel's geometry)
                * and not the .lhero__glowbox layer behind the track,
                * ambient light shouldn't rotate with the object. Active
                * card only: a peeking
                * neighbor pivots around an offscreen center and reads
                * broken. At this size 0.5° is plenty (Adam: 2° read as
                * a barn door); scale is a hair (1.005), just enough to
                * keep the leaning card covering the glow behind its own
                * edge; glare is faint (text lives here). */}
              <Tilt
                className="lhero__tilt"
                tiltEnable={active && !reducedMotion}
                tiltMaxAngleX={0.5}
                tiltMaxAngleY={0.5}
                // Tilting shrinks the projection on the receding side a
                // couple px, unveiling the bright glow behind the card's
                // own edge (read as a rim). The hair of scale keeps the
                // card covering its footprint at full lean.
                scale={reducedMotion ? 1 : 1.005}
                perspective={2500}
                transitionSpeed={1000}
                // Faint: text and buttons live on this card, so the
                // sheen must never read as glare over UI. MUST be
                // constant: the lib creates the glare element only if
                // enabled AT MOUNT, and slides mount non-active (the
                // pre-decode window), so gating on `active` here means
                // no glare ever exists. CSS hides it on non-active
                // cards instead (.lhero__card rule).
                glareEnable={!reducedMotion}
                glareMaxOpacity={0.12}
                glarePosition="all"
                glareBorderRadius="var(--radius-card)"
              >
              {(item.backdrop ?? item.poster) && (
                <img
                  key={item.backdrop ?? item.poster}
                  className="lhero__art art-in"
                  src={item.backdrop ?? item.poster}
                  alt=""
                  decoding="async"
                  onLoad={artLoaded}
                />
              )}
              <div className="lhero__scrim" aria-hidden />
              <div className="lhero__text on-picture">
                <LargeHeroTitle key={item.logo ?? item.id} item={item} />
                {item.synopsis && (
                  <p className="lhero__synopsis">{item.synopsis}</p>
                )}
                <p className="lhero__meta">
                  {[
                    item.year,
                    item.runtimeMin ? `${item.runtimeMin} min` : null,
                    item.kind === "series" ? "Series" : "Movie",
                  ]
                    .filter(Boolean)
                    // " · ", the app's one separator (016 4.5): three
                    // spaces under `white-space: pre` read as a layout gap
                    // rather than as a list.
                    .join(" · ")}
                  {item.rating ? (
                    <span className="lhero__rating">
                      {" · "}★ {item.rating.toFixed(1)}/10
                    </span>
                  ) : null}
                </p>
                <div className="lhero__actions">
                  {/* Out of the tab order on the peeking slides. They were
                    * all tab stops, so 8 of the hero's 12 led to buttons
                    * off the edge of the screen. `inert` would also stop
                    * a click on a neighbour sliding it in, so it's this. */}
                  <Button
                    variant="default"
                    type="button"
                    tabIndex={active ? undefined : -1}
                    onClick={(e) => {
                      e.stopPropagation();
                      onWatchNow(item);
                    }}
                  >
                    Watch Now
                  </Button>
                  <Button
                    variant="secondary"
                    type="button"
                    tabIndex={active ? undefined : -1}
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(item);
                    }}
                  >
                    More Info
                  </Button>
                </div>
              </div>
              </Tilt>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** The hero card's title: the clearlogo, fading in once decoded, or the
 * name in type when there is no logo or it fails to load. It used to be
 * the browser's broken-image box with the name as its alt text. */
function LargeHeroTitle({ item }: { item: VodItem }) {
  const [failed, setFailed] = useState(false);
  if (!item.logo || failed)
    // Past a short name the type steps down (stream.css): about two lines.
    return <h2 className={"lhero__title" + (item.title.length > 18 ? " lhero__title--long" : "")}>{item.title}</h2>;
  return (
    <img
      className="lhero__logo art-in"
      src={item.logo}
      alt={item.title}
      onLoad={artLoaded}
      onError={() => setFailed(true)}
    />
  );
}

// ---------------------------------------------------------------------------

/** One Discover-config resolve per session for the More Like This rows
 * (loadDiscover refetches the manifest otherwise). Keyed by the connection
 * (its manifest URL, or the sign-in): a session-lifetime memo kept querying
 * a REPLACED manifest, resending the old credential-bearing URL, until app
 * restart (fleet finding). Failures clear the entry for retry. */
let discoverCfgCache: {
  url: string;
  promise: Promise<DiscoverConfig>;
} | null = null;
function discoverCfg(): Promise<DiscoverConfig> {
  const url = discoverKey();
  if (!discoverCfgCache || discoverCfgCache.url !== url) {
    const promise = loadDiscover().catch((e: unknown) => {
      if (discoverCfgCache?.promise === promise) discoverCfgCache = null;
      throw e;
    });
    discoverCfgCache = { url, promise };
  }
  return discoverCfgCache.promise;
}

/** Genre pills on the detail screens — each one jumps to Discover with
 * that genre selected (the mailbox flips the nav; DiscoverScreen drains
 * and normalizes casing/unknowns itself). */
function GenrePills({ genres }: { genres: string[] }) {
  if (genres.length === 0) return null;
  return (
    <div className="vod-detail__pills">
      {genres.slice(0, 5).map((g) => (
        <Hint key={g} label={`Browse ${g} in Discover`}>
        <Button
          variant="outline"
          size="sm"
          type="button"
          onClick={() => requestDiscoverGenre(g)}
        >
          {g}
        </Button>
        </Hint>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------

/** Detail page: backdrop + info left, the addon's pre-ranked sources right.
 * For an episode, `episodeId` scopes the source resolve. Sources re-resolve
 * on every open — debrid links can be short-lived. */
/** "Watched Sep 12" for a film Trakt has as watched, or null. The year
 * too when it was not this year. A film only AIOStreams has as played says
 * "Watched" (plan 023): its list carries no day. */
function watchedOn(id: string): string | null {
  const at = loadTrakt().movies?.[id];
  if (at == null)
    return loadAioWatched().films.includes(id) || loadJfWatched().films.includes(id) ? "Watched" : null;
  if (!at) return "Watched";
  const d = new Date(at);
  return `Watched ${dayLabel(d)}`;
}

function Detail({
  item,
  episodeId,
  episodeLabel,
  onBack,
  onPlaySource,
  onOpenItem,
}: {
  item: VodItem;
  episodeId?: string;
  episodeLabel?: string;
  onBack: () => void;
  onPlaySource: (s: StreamSource, queue: StreamSource[]) => void;
  /** Enables the More Like This strip (movie detail only). */
  onOpenItem?: (i: VodItem) => void;
}) {
  const classic = useClassic();
  const [sources, setSources] = useState<StreamSource[] | null | "failed">(
    null,
  );
  // What AIOStreams said beside the sources (an addon's error, a statistic).
  // Shown in the empty state only, as the why.
  const [notices, setNotices] = useState<string[]>([]);
  // More Like This: first-genre neighbors from the user's own catalogs
  // (Discover's conglomerate machinery), current title excluded. Movie
  // detail only — the episode source screen stays utilitarian. Pure
  // garnish: any failure just means no row.
  const [more, setMore] = useState<VodItem[]>([]);
  const moreGenre = item.genres[0];
  useEffect(() => {
    setMore([]);
    // Not for a title from your Jellyfin: the neighbours come from the addon's
    // catalogs, and the card they would open plays the addon's streams.
    if (episodeId || !onOpenItem || !moreGenre || item.from) return;
    let stale = false;
    (async () => {
      try {
        const cfg = await discoverCfg();
        // The addon's own catalogs: this strip is the addon's, and its cards
        // open the addon's streams (a Jellyfin title has no strip at all).
        const serving = gridCatalogs(
          cfg.catalogs.filter((c) => !c.from),
          item.kind,
          moreGenre,
        );
        if (serving.length === 0) return;
        // Spread across the WHOLE manifest, capped — anchoring to the
        // first catalogs recommended anime for everything on a manifest
        // that leads with two anime lists (the Discover grid's old
        // anchoring bug, same class).
        const MAXC = 6;
        const step = Math.max(1, Math.ceil(serving.length / MAXC));
        const cats = serving.filter((_, i) => i % step === 0).slice(0, MAXC);
        const pages = await Promise.all(
          cats.map((c) =>
            fetchDiscoverPage(cfg, c, moreGenre, 0).catch(() => []),
          ),
        );
        const seen = new Set([item.id]);
        const picks: VodItem[] = [];
        for (const v of interleave(...pages)) {
          if (seen.has(v.id) || !v.poster) continue;
          seen.add(v.id);
          picks.push(v);
          if (picks.length >= 18) break;
        }
        if (!stale) setMore(picks);
      } catch {
        /* no row */
      }
    })();
    return () => {
      stale = true;
    };
  }, [item.id, item.kind, item.from, moreGenre, episodeId, onOpenItem]);
  const [sourcesTick, setSourcesTick] = useState(0);
  const fluent = useFluent();
  useEffect(() => {
    let stale = false;
    setSources(null);
    setNotices([]);
    resolveVodList(item.kind, episodeId ?? item.id, { from: item.from }).then(
      (l) => {
        if (stale) return;
        setNotices(l.notices);
        setSources(l.sources);
      },
      () => !stale && setSources("failed"),
    );
    return () => {
      stale = true;
    };
  }, [item.kind, item.id, item.from, episodeId, sourcesTick]);

  if (fluent)
    return (
      <FluentTitle
        item={item}
        meta={[
          item.year,
          item.runtimeMin ? `${item.runtimeMin} min` : null,
          item.rating ? `★ ${item.rating.toFixed(1)}` : null,
          item.kind === "movie" ? watchedOn(item.id) : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        episodeLabel={episodeLabel}
        sources={sources}
        notices={notices}
        onRetry={() => setSourcesTick((t) => t + 1)}
        onBack={onBack}
        onPlaySource={onPlaySource}
        more={more}
        onOpenItem={onOpenItem}
      />
    );
  if (classic)
    return (
      <ClassicTitle
        item={item}
        episodeLabel={episodeLabel}
        watched={item.kind === "movie" ? watchedOn(item.id) : null}
        sources={sources}
        notices={notices}
        onRetry={() => setSourcesTick((t) => t + 1)}
        onPick={onPlaySource}
      />
    );
  return (
    <div className="vod-detail on-picture">
      {item.backdrop && (
        <img className="vod-detail__backdrop" src={item.backdrop} alt="" />
      )}
      <div className="vod-detail__scrim" aria-hidden />
      <BackButton className="vod-back" onClick={onBack} />
      <div className="vod-detail__body">
        <div className="vod-detail__info">
          {item.logo ? (
            <img className="vod-detail__logo" src={item.logo} alt={item.title} />
          ) : (
            <h2 className="vod-detail__title">{item.title}</h2>
          )}
          {episodeLabel && <p className="vod-detail__episode">{episodeLabel}</p>}
          <p className="vod-detail__meta">
            {[
              item.year,
              item.runtimeMin ? `${item.runtimeMin} min` : null,
              item.rating ? `★ ${item.rating.toFixed(1)}` : null,
              // A film watched, from Trakt (plan 015, D6): anywhere, this
              // app included once connected.
              item.kind === "movie" ? watchedOn(item.id) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {item.cast.length > 0 && (
            <p className="vod-detail__castline">
              With {item.cast.slice(0, 6).join(", ")}
            </p>
          )}
          {item.synopsis && (
            <p className="vod-detail__synopsis">{item.synopsis}</p>
          )}
          {/* key: More Like This navigates Detail-to-Detail in the SAME
            instance - without a remount the lazy saved-state kept the
            previous title's answer and toggles corrupted My List. */}
          <SaveButton key={item.id} item={item} />
          <GenrePills genres={item.genres} />
        </div>
        {/* One glass column from under the header to the window's bottom
          * edge, scrolling inside (plan 019, "Sources"): Adam, "i still want
          * it to extend all the way down when possible". */}
        <div className="vod-sources">
          {/* The column's heading, for a screen reader's H: its visible
            * labels are the groups' (Cached, Not cached), and an aria-label
            * on a div with no role is read by nothing. */}
          <h3 className="sr-only">Sources</h3>
          {/* The column's states are the StateCard (plan 019, K8). */}
          {sources === null && (
            <StateCard size="tile" onImage role="status" busy title="Finding Sources…" />
          )}
          {sources === "failed" && (
            <StateCard
              size="tile"
              onImage
              role="alert"
              icon={<WarnIcon size={22} />}
              title="Couldn’t Load Sources"
              actions={
                <Button
                  variant="default"
                  type="button"
                  onClick={() => setSourcesTick((t) => t + 1)}
                >
                  Try Again
                </Button>
              }
            />
          )}
          {Array.isArray(sources) && sources.length === 0 && (
            <StateCard
              size="tile"
              onImage
              icon={<PlayIcon size={22} />}
              title="No Sources Available"
              sub={
                <>
                  Your addons came back with nothing playable for this one.
                  {/* Why, as AIOStreams said it. */}
                  {notices.map((n) => (
                    <span key={n} className="state__note">
                      AIOStreams: {n}
                    </span>
                  ))}
                </>
              }
            />
          )}
          {Array.isArray(sources) && sources.length > 0 && (
            <SourceList
              sources={sources}
              onPick={(s, queue) => onPlaySource(s, queue)}
            />
          )}
        </div>
      </div>
      {/* Full-width band BELOW the body — the info column clipped it
        * (66ch cap + internal scroll ate horizontal overflow). First
        * card aligns with the info text; scrolled cards run to the true
        * viewport edge (no left fade), fade on the right only. */}
      {more.length > 0 && (
        <div className="vod-more">
          <h4 className={`vod-more__title ${EYEBROW_ON_IMAGE}`}>More like this</h4>
          <RowScroller>
            {more.map((v) => (
              <button
                key={v.id}
                type="button"
                className="vod-more__card"
                data-hint={v.title}
                onClick={() => onOpenItem?.(v)}
              >
                {/* Same lean and glare as every other poster in the app.
                  * Props match Card exactly. The glare layer is clipped by
                  * its own radius, not the button's, so it takes the
                  * picture's token. */}
                <Tilt
                  className="vod-more__tilt"
                  tiltEnable={!REDUCED_MOTION}
                  tiltMaxAngleX={5}
                  tiltMaxAngleY={5}
                  scale={REDUCED_MOTION ? 1 : 1.03}
                  transitionSpeed={650}
                  glareEnable={!REDUCED_MOTION}
                  glareMaxOpacity={0.12}
                  glarePosition="all"
                  glareBorderRadius="var(--radius-pic)"
                >
                  <img
                    src={v.poster}
                    alt=""
                    loading="lazy"
                    draggable={false}
                  />
                </Tilt>
                {/* A poster has its caption under it everywhere (plan 019,
                  * K7); this row was the one without. */}
                <span className="vod-more__cap">
                  <span className="vod-more__name">{v.title}</span>
                  {v.year && <span className="vod-more__year">{v.year}</span>}
                </span>
              </button>
            ))}
          </RowScroller>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

function Episodes({
  item,
  metaState = "ready",
  onRetryMeta,
  onBack,
  onPick,
}: {
  item: VodItem;
  /** Whether the full-meta resolve for THIS item settled (see open()). */
  metaState?: "pending" | "failed" | "ready";
  onRetryMeta?: () => void;
  onBack: () => void;
  onPick: (
    episodeId: string,
    label: string,
    info: { season: number; episode: number; title: string },
  ) => void;
}) {
  // Watched ledger (checkmarks). Re-read per mount — playback marks land
  // between visits to this screen.
  // MAL's counts tick episodes too (plan 021, D2 b). The hook's number
  // moves when it has written new ones for loadWatched to read.
  const classic = useClassic();
  const malTicks = useMalTicks(item);
  // And AIOStreams' (plan 023, D3): the union of yours, Trakt's, MAL's and
  // its own, re-read after each of its syncs.
  const aioTicks = useAioTicks();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const watched = useMemo(() => loadWatched(item.id), [item.id, malTicks, aioTicks]);
  // Next up: the episode after the last one watched/played (the CW entry
  // knows exactly where you are; the ledger covers checkmark-only state).
  const entry = useMemo(
    () => loadWatching().find((w) => w.id === item.id),
    [item.id],
  );
  const last = useMemo(
    () =>
      entry
        ? {
            episodeId: entry.episodeId,
            finished:
              !!entry.posSec && !!entry.durSec && entry.posSec >= entry.durSec * 0.9,
          }
        : undefined,
    [entry],
  );
  const nextUp = useMemo(
    () => nextUpEpisode(item.seasons, watched, last),
    [item, watched, last],
  );
  // Smart resume: open on the season you're actually in, not Season 1.
  // The screen mounts with the LIGHTWEIGHT item (seasons: []) and the
  // full meta lands async — the initializer alone always saw an empty
  // list and parked everyone on Specials/Season 1 (fleet finding). The
  // effect syncs once the seasons arrive, standing down after a manual
  // season pick. Caught up (the next episode not out yet) there is no Next
  // up, and it opens where that next episode is, not on the first tab.
  const openAt = openingSeason(item.seasons, nextUp, last);
  const [seasonIdx, setSeasonIdx] = useState(openAt);
  const pickedSeasonRef = useRef(false);
  useEffect(() => {
    if (!pickedSeasonRef.current) setSeasonIdx(openAt);
  }, [openAt]);
  const season =
    item.seasons[Math.min(seasonIdx, Math.max(0, item.seasons.length - 1))];
  const now = Date.now();
  const fluent = useFluent();
  if (fluent)
    return (
      <FluentEpisodes
        item={item}
        meta={[
          item.year,
          item.seasons.filter((s) => s.number > 0).length
            ? `${item.seasons.filter((s) => s.number > 0).length} seasons`
            : null,
          item.rating ? `★ ${item.rating.toFixed(1)}` : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        metaState={metaState}
        onRetryMeta={onRetryMeta}
        onBack={onBack}
        seasonIdx={seasonIdx}
        onSeason={(i) => {
          pickedSeasonRef.current = true; // user override wins
          setSeasonIdx(i);
        }}
        season={season}
        watched={watched}
        entry={entry}
        nextUp={nextUp}
        now={now}
        onPick={(s, e) =>
          onPick(e.id, `S${s.number} · E${e.number}: ${e.title}`, {
            season: s.number,
            episode: e.number,
            title: e.title,
          })
        }
      />
    );
  if (classic)
    return (
      <ClassicEpisodes
        item={item}
        metaState={metaState}
        onRetryMeta={onRetryMeta}
        season={season}
        seasonIdx={seasonIdx}
        onSeason={(i) => {
          pickedSeasonRef.current = true; // user override wins
          setSeasonIdx(i);
        }}
        watched={watched}
        nextUp={nextUp}
        now={now}
        onPick={onPick}
      />
    );
  return (
    <div className="vod-detail on-picture">
      {item.backdrop && (
        <img className="vod-detail__backdrop" src={item.backdrop} alt="" />
      )}
      <div className="vod-detail__scrim" aria-hidden />
      <BackButton className="vod-back" onClick={onBack} />
      <div className="vod-detail__body vod-detail__body--episodes">
        <div className="vod-detail__info">
          {item.logo ? (
            <img className="vod-detail__logo" src={item.logo} alt={item.title} />
          ) : (
            <h2 className="vod-detail__title">{item.title}</h2>
          )}
          {item.synopsis && (
            <p className="vod-detail__synopsis">{item.synopsis}</p>
          )}
          {item.cast.length > 0 && (
            <p className="vod-detail__castline">
              With {item.cast.slice(0, 6).join(", ")}
            </p>
          )}
          {/* key: More Like This navigates Detail-to-Detail in the SAME
            instance - without a remount the lazy saved-state kept the
            previous title's answer and toggles corrupted My List. */}
          <SaveButton key={item.id} item={item} />
          <GenrePills genres={item.genres} />
        </div>
        {item.seasons.length === 0 ? (
          metaState === "failed" ? (
            <StateCard
              size="tile"
              onImage
              className="vod-episodes__state"
              role="alert"
              icon={<WarnIcon size={22} />}
              title="Couldn’t Load Episodes"
              actions={
                <Button
                  variant="default"
                  type="button"
                  onClick={onRetryMeta}
                >
                  Try Again
                </Button>
              }
            />
          ) : metaState === "ready" ? (
            <StateCard
              size="tile"
              onImage
              className="vod-episodes__state"
              icon={<PlayIcon size={22} />}
              title="No Episodes Listed"
            />
          ) : (
            <StateCard
              size="tile"
              onImage
              className="vod-episodes__state"
              role="status"
              busy
              title="Loading Episodes…"
            />
          )
        ) : (
          <>
            <Segmented
              className="season-bar"
              label="Season"
              options={item.seasons.map((s, i) => ({ key: String(i), label: s.name }))}
              value={String(seasonIdx)}
              onChange={(k) => {
                pickedSeasonRef.current = true; // user override wins
                setSeasonIdx(Number(k));
              }}
            />
            {/* shadcn's Item, in the `#header` arrangement Adam asked for:
              * an ItemHeader carrying the picture above an ItemContent
              * carrying the title and a description. ItemGroup is
              * `role="list"` and comes with `flex flex-col`, so the grid has
              * to be said as UTILITIES here: a `display: grid` in
              * stream.css would lose to ItemGroup's own class, `utilities`
              * outranking `app`.
              *
              * Since plan 019 (K7) the Item is a TILE rather than a card:
              * no box, the picture exactly 16:9 on the picture ground,
              * progress as a 3px track under it, the caption under that.
              * The still keeps 16/9, Adam's one constraint when this became
              * an Item ("keeping thumbnail aspect ratio the same"). */}
            <ItemGroup className="grid grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-x-3.5 gap-y-5">
              {season?.episodes.map((e) => {
                const seen = watched.has(e.id);
                // Not aired yet: drawn dim with its day, and not a button
                // that does anything. A disabled one is also skipped by Tab
                // and read as unavailable, so the list needs no key handling
                // of its own.
                const out = isOut(e, now);
                const airs = !out && e.airsAt != null ? dayLabel(new Date(e.airsAt)) : null;
                // The track: full once watched, where you are for the one
                // you're part-way through, nothing otherwise (kept in the
                // flow, hidden, so every caption in a row lines up).
                const at =
                  entry?.episodeId === e.id && entry.posSec && entry.durSec
                    ? Math.min(100, (entry.posSec / entry.durSec) * 100)
                    : null;
                const track = seen ? 100 : at;
                return (
                <Item
                  key={e.id}
                  asChild
                  size="sm"
                  className={
                    // `text-left` is a FIX: shadcn's Item is a <div>, and
                    // rendering it `asChild` over a <button> picks up the UA
                    // stylesheet's `text-align: center`, which centred every
                    // title and date. (The sidebar rows hit this too.)
                    //
                    // `p-0 gap-2` because a tile has no box to pad: the
                    // picture's edge is the tile's edge, as in multi-view.
                    // `flex-row` because `.tile` is a column and Item's
                    // `#header` arrangement is a WRAPPING row (every part
                    // `basis-full`); a column there shrank the picture to
                    // nothing under Item's `items-center`.
                    //
                    // `content-start` because the grid stretches every tile
                    // in a row to the tallest one, and Item is a WRAPPING
                    // flex container: with the default `align-content`, that
                    // spare height is shared out between the lines instead
                    // of pooling at the bottom, so a tile next to a
                    // three-line title grew a gap between its picture and
                    // its text. Pack the lines at the top and the slack
                    // lands where it belongs.
                    "episode-card tile flex-row content-start gap-2 p-0 text-left" +
                    (out ? " cursor-pointer" : " is-unaired cursor-default") +
                    (e.id === nextUp ? " is-next" : "")
                  }
                >
                  <button
                    type="button"
                    disabled={!out}
                    onClick={() =>
                      onPick(
                        e.id,
                        `S${season.number} · E${e.number}: ${e.title}`,
                        {
                          season: season.number,
                          episode: e.number,
                          title: e.title,
                        },
                      )
                    }
                  >
                    {/* The picture ground stands in when there is no
                      * still, with the episode's number on it, so a season
                      * with a few stills missing is still a grid of one
                      * shape. */}
                    <ItemHeader className="episode-card__thumb tile__pic">
                      {e.still ? (
                        <img
                          src={e.still}
                          alt=""
                          loading="lazy"
                          className="tile__art"
                        />
                      ) : (
                        <span className="episode-card__mono" aria-hidden>
                          {e.number}
                        </span>
                      )}
                      <span className="tile__scrim" aria-hidden />
                      <span className="episode-card__cue" aria-hidden>
                        <PlayIcon size={36} />
                      </span>
                    </ItemHeader>
                    <span
                      className={
                        "tile__track basis-full" + (track == null ? " invisible" : "")
                      }
                      aria-hidden
                    >
                      <i style={{ width: `${track ?? 0}%` }} />
                    </span>
                    <ItemContent>
                      {/* `block w-full` over ItemTitle's own `flex w-fit`.
                        * The docs clamp their titles to one line, and this
                        * WRAPS instead, Adam's call: real episode titles run
                        * past 280px constantly ("Starting Life from Zero in
                        * Another World" is 40 characters before the E-number)
                        * and a card that shows half a title is not showing
                        * the title. `flex` with a `w-fit` width cannot wrap
                        * usefully, hence the block. The E-number rides inline
                        * so a wrapped line runs under it with no hanging
                        * indent. */}
                      <ItemTitle className={"block w-full" + (out ? "" : " text-on-image/50")}>
                        {/* Quiet metadata, then the title, which is how
                          * shadcn separates the two inside one line. The
                          * page pins a light foreground over the backdrop,
                          * so the quiet tier is the on-image one, not
                          * --muted-foreground (dark in the light theme). */}
                        <span className={"mr-2 " + (out ? "text-on-image/60" : "text-on-image/40")}>
                          E{e.number}
                        </span>
                        {e.title}
                        {/* Watched: a check in the caption, with the full
                          * track above it. */}
                        {seen && (
                          <span
                            className="episode-card__seen"
                            role="img"
                            aria-label="Watched"
                          >
                            <CheckIcon size={13} />
                          </span>
                        )}
                      </ItemTitle>
                      {airs ? (
                        <ItemDescription className="text-on-image/60">
                          Airs {airs}
                        </ItemDescription>
                      ) : (
                        e.airDate && (
                          <ItemDescription className="text-on-image/60">
                            {e.airDate}
                          </ItemDescription>
                        )
                      )}
                    </ItemContent>
                  </button>
                </Item>
                );
              })}
            </ItemGroup>
          </>
        )}
      </div>
    </div>
  );
}
