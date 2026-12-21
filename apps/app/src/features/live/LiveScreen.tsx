import { Button } from "../../components/ui/button";
import {
  SIDEBAR_ITEM,
  SIDEBAR_ITEM_ACTIVE,
  SIDEBAR_LABEL,
  SIDEBAR_RAIL_ITEM,
} from "../../ui/sidebarItem";
import {
  Fragment,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ChevronIcon,
  EyeOffIcon,
  PanelIcon,
  RainbowStarIcon,
  RecentsIcon,
  RecordIcon,
  StarIcon,
  TvIcon,
  WarnIcon,
} from "../../ui/icons";
import { Segmented, type SegOption } from "../../ui/Segmented";
import { LineMeter } from "../../ui/LineMeter";
import { StateCard } from "../../ui/StateCard";
import { useQuietHeader } from "../../lib/useIdle";
import {
  isTauri,
  onPopoutClosed,
  popoutOpenedBy,
  tauriMpvFrost,
  tauriMpvFrostRect,
  tauriMpvGoLive,
  tauriPopoutOpen,
  type TheaterMeta,
} from "../../lib/tauri";
import { setFullscreenChecked } from "../../lib/fullscreen";
import { RecordButton, type RecordTarget } from "../recordings/RecordButton";
import { RecordingList } from "../recordings/RecordingList";
import { formatSize } from "../recordings/format";
import { onPlayRecordingRequest, takePlayRecordingRequest } from "../recordings/playRequest";
import { playlistOf, useRecording } from "../recordings/store";
import { formatWhen } from "../../lib/time";
import { loadClockFormat } from "../settings/clockFormat";
import { createPortal } from "react-dom";
import { frostRegion } from "./hole";
import { setOverlayApiOverride } from "./overlayApi";
import { IN_CAPSULE, TheaterOverlay } from "./TheaterOverlay";
import { useDirectOverlay } from "./useDirectOverlay";

/** Native player present (the inverted layer is THE architecture; in a
 * plain browser tab there is no player at all). */
const INV = isTauri();
import {
  loadPlaylists,
  onPlaylistsChange,
  savePlaylists,
  toggleHiddenCategory,
} from "../settings/playlists";
import { ClassicFolders } from "../classic/guide/ClassicFolders";
import { ClassicHero } from "../classic/guide/ClassicHero";
import { useClassic } from "../classic/useClassic";
import { InvertedPlayer } from "./InvertedPlayer";
import { useConnections } from "./connections";
import { splitTitleEmoji } from "./emoji";
import { loadFavorites, toggleFavorite } from "./favorites";
import { Hint } from "../../ui/Hint";
import { FluentFolders } from "../fluent/lists/FluentFolders";
import { FluentHero } from "../fluent/lists/FluentHero";
import { FluentLiveHead } from "../fluent/lists/FluentLiveHead";
import { useFluent } from "../fluent/useFluent";
import { Guide } from "./Guide";
import { Hero } from "./Hero";
import type { MiniGuideData } from "./miniGuideModel";
import type { Channel, GuideChannel, LiveData, Programme } from "./model";
import { airing } from "./mvTile";
import { resumesGuide } from "./popoutBack";
import { loadRecents, recordRecent } from "./recents";
import {
  onWatchRequest,
  requestAddToMultiview,
  takeWatchRequest,
  watchWantsTheater,
} from "./multiviewEntry";
import {
  loadLive,
  onLiveRefreshed,
  peekLive,
  PLAYLIST_SETTLE_MS,
} from "./source";
import { buildMeta, resolveStreamUrl, streamUserAgent } from "./stream";
import { renewalFor } from "../recordings/renewal";

export type Mode = "playlist" | "favorites" | "recents" | "recordings";

const MODES: SegOption<Mode>[] = [
  { key: "playlist", label: "Playlist", icon: () => <TvIcon /> },
  {
    key: "favorites",
    label: "Favorites",
    // The star is the one mark that changes when selected.
    icon: (active) => (active ? <RainbowStarIcon /> : <StarIcon />),
  },
  { key: "recents", label: "Recents", icon: () => <RecentsIcon /> },
  { key: "recordings", label: "Recordings", icon: () => <RecordIcon /> },
];

type LoadState =
  | { status: "loading" }
  | { status: "ready"; data: LiveData }
  | { status: "error"; message: string };

const NO_PROGRAMMES: Programme[] = [];

/** The source/folder rail, extracted + memoized: LiveScreen re-renders on
 * every guide hover-preview and folded-rail tooltip move, and this list
 * (groups x folders, splitTitleEmoji per folder) re-rendered every time.
 * Every prop is identity-stable across preview/tip churn (useConnections
 * documents its stable Map; the callbacks are useCallback'd), so memo
 * skips it entirely in the hottest interaction path. */
const SidebarSources = memo(function SidebarSources({
  groups,
  conns,
  closedGroups,
  folder,
  collapsed,
  onToggleGroup,
  onPickFolder,
  onTip,
  onFolderMenu,
  onHideFolder,
}: {
  groups: LiveData["groups"];
  conns: ReturnType<typeof useConnections>;
  closedGroups: Set<string>;
  folder: string | null;
  collapsed: boolean;
  onToggleGroup: (id: string) => void;
  onPickFolder: (id: string, active: boolean) => void;
  onTip: (t: { label: string; x: number; y: number } | null) => void;
  /** Right-click on a folder: open the hide menu at the cursor. */
  onFolderMenu: (m: {
    x: number;
    y: number;
    groupId: string;
    folderId: string;
    name: string;
  }) => void;
  /** The hover eye: hide this folder right now (toast carries the undo). */
  onHideFolder: (groupId: string, folderId: string, name: string) => void;
}) {
  return (
    <div className="live-sidebar__list">
      {groups.map((g) => {
        const open = !closedGroups.has(g.id);
        const c = conns.get(g.id);
        return (
          <Fragment key={g.id}>
            {collapsed ? (
              /* Folded, a playlist's header is a hairline: where one list of
               * icons ends and the next begins, and nothing taller. A
               * playlist with no icons showing has nothing to divide. */
              open &&
              g.folders.length > 0 && (
                <div className="live-rail__rule" aria-hidden />
              )
            ) : (
              <Button
                variant="ghost"
                type="button"
                className={`live-group ${SIDEBAR_LABEL}`}
                aria-expanded={open}
                onClick={() => onToggleGroup(g.id)}
              >
                <ChevronIcon
                  className={
                    "live-group__caret" +
                    (open ? "" : " live-group__caret--closed")
                  }
                />
                <span className="live-group__name">{g.name}</span>
                {/* Connection usage (Xtream only): multi-view's meter (plan
                 * 019, K5), a dash a stream, so the line being full is
                 * something you see. */}
                {c && (
                  <LineMeter
                    size="sm"
                    className={"live-conns" + (c.active >= c.max ? " live-conns--full" : "")}
                    max={c.max}
                    used={c.active}
                    text={`${c.active} of ${c.max}`}
                    label={`${c.active} of ${c.max} streams in use`}
                  />
                )}
              </Button>
            )}
            {g.error && !collapsed && (
              <p className="live-group__error">
                Couldn&rsquo;t Load This Playlist: {g.error}
              </p>
            )}
            {open && g.folders.length > 0 && (
              <div
                className="live-sidebar__folders"
                onScroll={() => onTip(null)}
              >
                {g.folders.map((f) => {
                  const { emoji, label } = splitTitleEmoji(f.name);
                  const active = folder === f.id;
                  return (
                    <span className="live-folder-row" key={f.id}>
                      <Button variant="ghost"
                        type="button"
                        aria-label={label}
                        aria-current={active ? "true" : undefined}
                        // Expanded, long names fade at the edge, and the
                        // hint (ui/Hint's HintLayer) makes the full name
                        // recoverable. Folded, the custom .live-tip owns
                        // that, so skip it.
                        data-hint={collapsed ? undefined : label}
                        className={
                          `live-folder ${collapsed ? SIDEBAR_RAIL_ITEM : SIDEBAR_ITEM}` +
                          (active
                            ? ` live-folder--active ${SIDEBAR_ITEM_ACTIVE}`
                            : "")
                        }
                        onClick={() => onPickFolder(f.id, active)}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          onTip(null);
                          // The keyboard's menu key sends 0,0: anchor on
                          // the row instead.
                          const r = e.currentTarget.getBoundingClientRect();
                          const cx = e.clientX || r.right - 8;
                          const cy = e.clientY || r.top + r.height / 2;
                          onFolderMenu({
                            x: cx,
                            y: cy,
                            groupId: g.id,
                            folderId: f.id,
                            name: label,
                          });
                        }}
                        onMouseEnter={(e) => {
                          if (!collapsed) return;
                          const r = e.currentTarget.getBoundingClientRect();
                          onTip({
                            label,
                            x: r.right + 12,
                            y: r.top + r.height / 2,
                          });
                        }}
                        onMouseLeave={() => onTip(null)}
                      >
                        {emoji ? (
                          <span className="live-folder__emoji" aria-hidden>
                            {emoji}
                          </span>
                        ) : (
                          <TvIcon className="live-folder__icon" />
                        )}
                        <span className="live-folder__name">{label}</span>
                      </Button>
                      {/* The hover eye (the guide-star pattern): hides this
                        * folder in one click; the toast carries the undo.
                        * No room folded — the context menu covers there. */}
                      {!collapsed && (
                        <Button variant="ghost" size="icon-sm"
                          type="button"
                          className="live-folder__hide"
                          aria-label={`Hide ${label}`}
                          data-hint={`Hide ${label}`}
                          onClick={() => onHideFolder(g.id, f.id, label)}
                        >
                          <EyeOffIcon />
                        </Button>
                      )}
                    </span>
                  );
                })}
              </div>
            )}
          </Fragment>
        );
      })}
    </div>
  );
});

export function LiveScreen({ modalOpen = false }: { modalOpen?: boolean }) {
  const classic = useClassic();
  const fluent = useFluent();
  // Fluent's header Now button: the Guide hands its jump over.
  const jumpNow = useRef<(() => void) | null>(null);
  const [mode, setMode] = useState<Mode>("playlist");
  const [collapsed, setCollapsed] = useState(false);
  const collapsedRef = useRef(collapsed);
  collapsedRef.current = collapsed;
  // The mini-guide folds the sidebar while it is open and gives it back when
  // it shuts, unless it was folded already (Adam, 1.2.4).
  const foldedForGuide = useRef(false);
  const onGuideOpen = useCallback((open: boolean) => {
    if (open) {
      foldedForGuide.current = !collapsedRef.current;
      setCollapsed(true);
    } else if (foldedForGuide.current) {
      foldedForGuide.current = false;
      setCollapsed(false);
    }
  }, []);
  // Fluent, narrow: the folders column folds away and Folders opens it over the
  // grid (fluent-lists.css); a choice, a click outside or Escape shuts it.
  const [foldersOpen, setFoldersOpen] = useState(false);
  useEffect(() => {
    if (!foldersOpen) return;
    const away = (e: Event) => {
      if (e.target instanceof Element && !e.target.closest(".fl-aside, .fl-head__folders")) setFoldersOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      setFoldersOpen(false);
      document.querySelector<HTMLElement>(".fl-head__folders")?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [foldersOpen]);
  const [closedGroups, setClosedGroups] = useState<Set<string>>(new Set());
  const [folder, setFolder] = useState<string | null>(null);
  /** Source-name tooltip for the folded rail (fixed-position so the
   * scrolling list can't clip it). */
  const [tip, setTip] = useState<{ label: string; x: number; y: number } | null>(
    null,
  );
  /** The folder context menu (right-click → Hide): cursor-anchored, one
   * action. Unhide lives in Settings → Sources' folder editor. */
  const [folderMenu, setFolderMenu] = useState<{
    x: number;
    y: number;
    groupId: string;
    folderId: string;
    name: string;
  } | null>(null);
  const folderMenuRef = useRef<HTMLDivElement | null>(null);
  const folderMenuRef2 = useRef<typeof folderMenu>(null);
  folderMenuRef2.current = folderMenu;
  /** K: the element that invoked the menu — focus returns to it on close
   * (Escape/click-away/hide), so keyboard users keep their place. */
  const menuInvokerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!folderMenu) return;
    // Capture the invoker once per open (the folder row still holds focus
    // at this point; the menu's autoFocus steals it a tick later).
    if (!(menuInvokerRef.current instanceof HTMLElement))
      menuInvokerRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
    const onDown = (e: MouseEvent) => {
      if (!folderMenuRef.current?.contains(e.target as Node))
        setFolderMenu(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFolderMenu(null);
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [folderMenu]);
  // Focus returns to the invoking row when the menu closes (it may be
  // gone after a hide — closest surviving ancestor list handles that by
  // simply not focusing).
  useEffect(() => {
    if (folderMenu) return;
    const el = menuInvokerRef.current;
    menuInvokerRef.current = null;
    if (el && el.isConnected) el.focus();
  }, [folderMenu]);
  /** Optimistically-hidden folder ids: a hide must vanish INSTANTLY, but
   * hiddenCategories is part of the disk-cache fingerprint, so the real
   * pipeline is a debounced full reload (seconds). This set filters the
   * sidebar AND the guide's channels immediately; entries dissolve when a
   * landed reload no longer carries the folder (the applied signal). */
  const [pendingHidden, setPendingHidden] = useState<Set<string>>(
    () => new Set(),
  );
  /** Bottom-center toast, one at a time, 5s. Undo restores the folder. A
   * toast with nothing to undo (a Fix guide…) is only its line. */
  const [toast, setToast] = useState<{ msg: string; undo?: () => void } | null>(
    null,
  );
  const toastTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  const notice = useCallback((msg: string) => {
    setToast({ msg });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 5000);
  }, []);
  const hideFolderNow = useCallback(
    (groupId: string, folderId: string, name: string) => {
      // A group without a stored playlist has nothing to persist into —
      // a hide there would toast a lie.
      if (!loadPlaylists().some((p) => p.id === groupId)) return;
      // folder.id is `${playlistId}:${categoryId}` (source.ts#folderId);
      // hiddenCategories stores the RAW category id — slice by the known
      // playlist prefix. Same store + signal as the Settings editor, so
      // folders/channels/EPG drop together and Live refreshes silently.
      const catId = folderId.slice(groupId.length + 1);
      savePlaylists(toggleHiddenCategory(loadPlaylists(), groupId, catId));
      setPendingHidden((prev) => new Set(prev).add(folderId));
      // Hiding the folder you're filtered to: back to the full guide.
      setFolder((f) => (f === folderId ? null : f));
      setToast({
        msg: `Hid “${name}”`,
        undo: () => {
          savePlaylists(
            toggleHiddenCategory(loadPlaylists(), groupId, catId),
          );
          setPendingHidden((prev) => {
            const next = new Set(prev);
            next.delete(folderId);
            return next;
          });
          window.clearTimeout(toastTimer.current);
          setToast(null);
        },
      });
      window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 5000);
    },
    [],
  );
  // NOT inside the setFolderMenu updater: updaters must be pure
  // (StrictMode double-invokes them — a toggle inside ran twice and the
  // hide silently un-persisted; the codebase documented this exact bug
  // class on StreamScreen's Back pop).
  /** G: clamp to the viewport (fixed coords, zoomed space) so a
   * bottom-edge right-click can't push the menu off-screen. */
  const openFolderMenu = useCallback(
    (m: {
      x: number;
      y: number;
      groupId: string;
      folderId: string;
      name: string;
    }) => {
      setFolderMenu({
        ...m,
        x: Math.min(m.x, window.innerWidth - 300),
        y: Math.min(m.y, window.innerHeight - 96),
      });
    },
    [],
  );
  const hideFolder = useCallback(() => {
    const m = folderMenuRef2.current;
    setFolderMenu(null);
    if (m) hideFolderNow(m.groupId, m.folderId, m.name);
  }, [hideFolderNow]);

  // Stable handlers for the memoized SidebarSources (setTip is stable by
  // construction; these two must be too or the memo is defeated).
  const toggleGroup = useCallback(
    (id: string) =>
      setClosedGroups((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );
  const pickFolder = useCallback(
    (id: string, active: boolean) => {
      setFolder(active ? null : id);
      // A folded-rail click tunes the EPG to this source. (Identity only
      // changes on collapse toggles — rare, never the hover-churn path.)
      if (collapsed) setMode("playlist");
    },
    [collapsed],
  );
  // Classic's folders tree picks a mode or a folder in one move: a folder
  // means the playlist's list filtered to it, and All Channels clears it.
  const pickMode = useCallback((m: Mode) => {
    setMode(m);
    if (m === "playlist") setFolder(null);
  }, []);
  const pickTreeFolder = useCallback((id: string) => {
    setMode("playlist");
    setFolder(id);
  }, []);
  // Resume the last-watched channel (recents[0]) so a tab switch or app
  // restart doesn't dump the selection back on the catalog's first row.
  const [channelId, setChannelId] = useState(() => loadRecents()[0] ?? "");
  // Whether the native player is live. Selecting a channel starts it
  // (auto-play); the chrome's ✕ (onClose) stops it. Left off on launch
  // so a restored selection doesn't stream until the user actually tunes in.
  const [playing, setPlaying] = useState(false);
  // A recording the player has open (plan 029), instead of a channel: the
  // two are never open together. Its file plays as a film, in the same
  // player and the same chrome.
  const [recId, setRecId] = useState<string | null>(null);
  const recIdRef = useRef(recId);
  recIdRef.current = recId;
  // Player size: mini (default) → theater (large windowed) → fullscreen.
  // The chrome drives these via its DirectOverlayHandlers callbacks; the box
  // geometry is CSS (classes below), the rAF follows.
  const [theater, setTheater] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  // The header goes quiet over the theater when the pointer rests, as it
  // does over multi-view (plan 019, K13). Fullscreen covers it anyway.
  useQuietHeader(theater && !fullscreen);
  /** Hover preview from the guide: the hero shows whatever the cursor is
   * over (channel or exact programme) without changing the selection. */
  const [preview, setPreview] = useState<{
    channel: Channel;
    programme: Programme | null;
  } | null>(null);

  // The live catalog, from the configured playlists (this screen only
  // renders with at least one enabled). Loaded once up front (the old
  // build's proven
  // strategy), served from the session cache on remounts (tab switches
  // unmount this screen), and re-fetched when the playlists change in
  // Settings.
  const [live, setLive] = useState<LoadState>(() => {
    const cached = peekLive();
    return cached ? { status: "ready", data: cached } : { status: "loading" };
  });
  /** What the loader is doing right now — big playlists spend seconds per
   * stage, and a stalled label pinpoints the wedged one. */
  const [stage, setStage] = useState<string | null>(null);
  const liveRef = useRef(live);
  liveRef.current = live;
  const seqRef = useRef(0);
  const refresh = useCallback((silent: boolean, force = false) => {
    const seq = ++seqRef.current;
    if (!silent) setLive({ status: "loading" });
    loadLive(
      new Date(),
      (label) => {
        if (seq === seqRef.current && !silent) setStage(label);
      },
      force,
    )
      .then((data) => {
        if (seq === seqRef.current) setLive({ status: "ready", data });
      })
      .catch((err) => {
        if (seq === seqRef.current)
          setLive({
            status: "error",
            message: err instanceof Error ? err.message : String(err),
          });
      });
  }, []);
  useEffect(() => {
    // Mounted warm from the cache: nothing to fetch.
    if (liveRef.current.status !== "ready") refresh(false);
  }, [refresh]);
  // Disk-hydrated launches revalidate in the background; when the fresh data
  // lands, re-read the (now-updated) memory cache without a loading flash.
  useEffect(
    () => onLiveRefreshed(() => refresh(true)),
    [refresh],
  );
  useEffect(() => {
    let timer = 0;
    const off = onPlaylistsChange(() => {
      // Settings saves fire per toggle; refetch once the burst settles.
      // Silent while data is already up — no flash back to "Loading".
      // Forced: the whole point is to rebuild past the cache.
      window.clearTimeout(timer);
      timer = window.setTimeout(
        () => refresh(liveRef.current.status === "ready", true),
        PLAYLIST_SETTLE_MS,
      );
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [refresh]);

  // Adopt a valid selection whenever the catalog changes: first channel on
  // first load, and again if a refresh dropped the selected one. A stale
  // folder filter clears rather than showing an empty guide.
  useEffect(() => {
    if (live.status !== "ready") return;
    const { channels, groups } = live.data;
    if (channels.length && !channels.some((c) => c.id === channelId)) {
      // The selected channel vanished (hidden/removed). Adopting the
      // catalog's first channel is fine for a parked selection — but if
      // it was PLAYING, auto-tuning an unrelated channel is a jumpscare:
      // stop instead (hiding the folder you're watching means stop).
      if (playing) setPlaying(false);
      // Against the CURRENT selection, not this render's: a channel chosen
      // in the same commit (a multi-view tile's Watch in player, taken as
      // the Guide mounts) is valid, and StrictMode's replay of this effect,
      // still holding the empty mount-time id, would put the first channel
      // back over it (v0.9.121: the News tile's Watch played ESPN).
      setChannelId((cur) => (channels.some((c) => c.id === cur) ? cur : channels[0].id));
    }
    if (
      folder &&
      !groups.some((g) => g.folders.some((f) => f.id === folder))
    )
      setFolder(null);
  }, [live, channelId, folder, playing]);

  // Favorites and recents live here (not in the guide) because the modes
  // filter on them. Selecting a channel records it as recent.
  const [favorites, setFavorites] = useState(loadFavorites);
  const [recents, setRecents] = useState(loadRecents);
  const selectChannel = useCallback((id: string) => {
    setChannelId(id);
    setPlaying(true); // auto-play on select
    setRecId(null);
    setRecents((list) => recordRecent(list, id));
  }, []);
  // A multi-view tile's Watch in player (plan 017): its channel, tuned, in
  // the theater with the player's full controls. Asked for as the tab is
  // left, so it is usually waiting when this mounts.
  useEffect(() => {
    const take = () => {
      const theaterToo = watchWantsTheater();
      const id = takeWatchRequest();
      if (!id) return;
      selectChannel(id);
      if (theaterToo) setTheater(true);
    };
    take();
    return onWatchRequest(take);
  }, [selectChannel]);
  // A recording to play: the list's Play, and Library's, which sends the
  // Guide here in Recordings mode (recordings/playRequest).
  const playRecording = useCallback((id: string) => {
    setPlaying(false);
    setRecId(id);
  }, []);
  useEffect(() => {
    const take = () => {
      const id = takePlayRecordingRequest();
      if (!id) return;
      setMode("recordings");
      playRecording(id);
    };
    take();
    return onPlayRecordingRequest(take);
  }, [playRecording]);
  // Leave fullscreen fully — player state + the OS window together.
  const leaveFullscreen = useCallback(() => {
    setFullscreen(false);
    if (isTauri()) void setFullscreenChecked(false).catch(() => {});
  }, []);
  // The player-chrome handlers (directApi below, plus the popout-closed
  // listener) are stable objects that fire long after the render that made
  // them — they read the live stream URL / channel id off refs kept current
  // each render instead of re-subscribing on every channel change.
  const playUrlRef = useRef<string | null>(null);
  const heroIdRef = useRef<string | undefined>(undefined);
  const handleToggleFavorite = useCallback((id: string) => {
    setFavorites((list) => toggleFavorite(list, id));
  }, []);
  // Closing the PiP window brings the stream back in-app as the mini
  // player — popping out is for browsing the EPG, so resuming into theater
  // would just cover the guide the user came back to. (theater is already
  // false from the pop-out; just re-arm playback.) Tauri's listen()
  // reaches shell internals, so guard the browser dev path.
  useEffect(() => {
    if (!isTauri()) return;
    return onPopoutClosed(() => {
      // Only a popout the Guide opened (plan 016 F11), and not over a
      // recording the player has open since (`resumesGuide`).
      if (resumesGuide(popoutOpenedBy(), heroIdRef.current, recIdRef.current)) setPlaying(true);
    });
  }, []);

  // What the guide shows, per mode, with each channel's programmes riding
  // along. Memoized: a fresh identity per render would bust the guide's
  // memoization on every hover-preview update (it re-renders constantly
  // while scrolling with the cursor over cells).
  // Entries dissolve once a landed reload no longer carries the folder.
  useEffect(() => {
    if (live.status !== "ready") return;
    setPendingHidden((prev) => {
      if (prev.size === 0) return prev;
      const still = new Set(
        [...prev].filter((id) =>
          live.data.groups.some((g) => g.folders.some((f) => f.id === id)),
        ),
      );
      return still.size === prev.size ? prev : still;
    });
  }, [live]);

  // The stored id list only the id modes read, so a tune (recents) or a star
  // doesn't re-filter every channel in playlist mode.
  const ids = mode === "favorites" ? favorites : mode === "recents" ? recents : null;
  const visible = useMemo(() => {
    if (live.status !== "ready") return [];
    const { programmes } = live.data;
    // Optimistic hide: a just-hidden folder's channels drop NOW; the
    // debounced reload catches up and the pending set dissolves.
    const channels = pendingHidden.size
      ? live.data.channels.filter((c) => !pendingHidden.has(c.folderId))
      : live.data.channels;
    const attach = (c: Channel) => ({
      channel: c,
      programmes: programmes.get(c.id) ?? NO_PROGRAMMES,
    });
    if (ids) {
      // BY ID, not by scanning (plan 010 #29). Both of these render in the
      // stored list's order rather than source order, and both used to find
      // each id with a linear scan of the loaded channels: 500 favourites
      // over a 20k catalog is ten million comparisons and measured 20.8ms,
      // on a path that re-runs whenever the mode or the list changes.
      // Building the index costs one pass over the channels instead.
      const byId = new Map(channels.map((c) => [c.id, c]));
      // Render in the STORED order (the user's hand-sort for favourites;
      // most-recent-first for recents), which is why this maps the id list
      // rather than filtering the channels. A channel that isn't loaded
      // (source disabled) drops out.
      return ids
        .map((id) => byId.get(id))
        .filter((c): c is Channel => !!c)
        .map(attach);
    }
    return channels
      .filter((c) => !folder || c.folderId === folder)
      .map(attach);
  }, [live, ids, folder, pendingHidden]);

  const ready = live.status === "ready" ? live.data : null;
  // Each source's guide channels, for the Guide's Fix guide… item. Only an
  // Xtream or M3U source whose guide has been read carries a list (Stalker's
  // guide comes per channel), so a source with one is the source to offer it
  // for.
  const guideLists = useMemo(() => {
    const lists = new Map<string, readonly GuideChannel[]>();
    for (const g of ready?.groups ?? [])
      if (g.guideChannels?.length) lists.set(g.id, g.guideChannels);
    return lists;
  }, [ready]);
  // The sidebar's groups with pending-hidden folders already gone.
  const visibleGroups = useMemo(() => {
    if (!ready) return null;
    if (pendingHidden.size === 0) return ready.groups;
    return ready.groups.map((g) => ({
      ...g,
      folders: g.folders.filter((f) => !pendingHidden.has(f.id)),
    }));
  }, [ready, pendingHidden]);
  // Memoized: hover previews re-render this screen constantly, and a scan
  // over a six-figure channel list per render is real time.
  const heroChannel = useMemo(
    () =>
      ready
        ? (ready.channels.find((c) => c.id === channelId) ??
          ready.channels[0])
        : undefined,
    [ready, channelId],
  );
  // The mini-guide's list (plan 036): what the Guide shows, in its order, under
  // the name the Guide gives it: the mode's tab, or the folder's name as the
  // sidebar writes it.
  const miniGuide = useMemo<MiniGuideData>(() => {
    const folderName = ready?.groups
      .flatMap((g) => g.folders)
      .find((f) => f.id === folder)?.name;
    const listName =
      mode === "favorites" || mode === "recents"
        ? (MODES.find((m) => m.key === mode)?.label ?? "")
        : folderName
          ? splitTitleEmoji(folderName).label
          : "Playlist";
    return { channels: visible, listName, playingId: heroChannel?.id, onTune: selectChannel, onOpenChange: onGuideOpen };
  }, [visible, ready, folder, mode, heroChannel, selectChannel, onGuideOpen]);
  // The folder's name as the tree writes it, for Classic's "Channel N · Folder".
  const shownFolderName = useMemo(() => {
    const id = (preview?.channel ?? heroChannel)?.folderId;
    const f = ready?.groups.flatMap((g) => g.folders).find((x) => x.id === id);
    return f ? splitTitleEmoji(f.name).label : undefined;
  }, [ready, preview, heroChannel]);
  // Fluent's header line and the folder a channel is filed under, read off the
  // same catalog the sidebar draws.
  const fluentFolderName = (c: Channel | undefined) => {
    const f = c && ready?.groups.flatMap((g) => g.folders).find((x) => x.id === c.folderId);
    return f ? splitTitleEmoji(f.name).label : undefined;
  };
  const fluentList =
    mode === "playlist" ? miniGuide.listName : (MODES.find((m) => m.key === mode)?.label ?? "");
  const fluentSubtitle =
    mode === "recordings"
      ? "Recordings"
      : `${fluentList === "Playlist" ? "All Channels" : fluentList} · ${visible.length} ${visible.length === 1 ? "channel" : "channels"}`;
  // A hover preview shows that channel's own listings, so the hero can
  // find its airing programme when the cursor is on the card (no cell).
  const shownChannel = preview?.channel ?? heroChannel;
  const shownProgrammes =
    (ready && shownChannel && ready.programmes.get(shownChannel.id)) ||
    NO_PROGRAMMES;

  // The native player streams the COMMITTED channel (heroChannel), never the
  // transient hover preview. Resolution is ASYNC (stream.ts): M3U carries
  // its URL, Xtream rebuilds it synchronously under the hood, and Stalker
  // exchanges the channel's cmd via create_link — so the URL lands in state
  // one tick later and the player mounts then (imperceptible for the sync
  // kinds). A null url (browser build, resolve failure) means
  // no player mounts. Keyed on the channel ID, not the object — a background
  // data refresh must not re-resolve (a fresh Stalker link would rebuild the
  // player mid-watch); the ref carries the current object into the effect.
  const [playUrl, setPlayUrl] = useState<string | null>(null);
  // The playing channel's playlist's own User-Agent, if it has one, set with
  // the url it belongs to (Settings → Sources → Advanced).
  const [playAgent, setPlayAgent] = useState<string | undefined>(undefined);
  const playAgentRef = useRef(playAgent);
  playAgentRef.current = playAgent;
  // Sidebar connection pills; keyed on the tuned stream so each tune
  // re-polls once the panel has registered the session.
  const conns = useConnections(playUrl);
  // The Guide's Record counts a programme against the line when it is used,
  // so it reads the latest and the Guide never renders for a new reading.
  const connsRef = useRef(conns);
  connsRef.current = conns;
  const lineFor = useCallback((playlistId: string) => connsRef.current.get(playlistId) ?? null, []);
  const heroChannelRef = useRef(heroChannel);
  heroChannelRef.current = heroChannel;
  const heroId = heroChannel?.id;
  useEffect(() => {
    const ch = heroChannelRef.current;
    if (!(isTauri() && playing && ch)) {
      setPlayUrl(null);
      setPlayAgent(undefined);
      return;
    }
    let stale = false;
    resolveStreamUrl(ch).then(
      (url) => {
        if (stale) return;
        setPlayUrl(url);
        setPlayAgent(streamUserAgent(ch.id));
      },
      () => {
        if (stale) return;
        setPlayUrl(null);
        setPlayAgent(undefined);
        // Stopped, so the next click on this channel starts the effect again.
        // `playing` stuck on with the id unchanged left it dead until another
        // channel was tuned.
        setPlaying(false);
        notice("Couldn’t open this channel. Try again.");
      },
    );
    return () => {
      stale = true;
    };
  }, [playing, heroId, notice]);
  playUrlRef.current = playUrl;
  heroIdRef.current = heroChannel?.id;
  // The overlay meta's clock: a 30s pulse (plus a fresh beat on tune-in) so
  // the memoized meta below still tracks programme rollover. Without the
  // memo, this object rebuilt on EVERY render — each guide hover-preview
  // re-rendered the whole theater chrome through useDirectOverlay's
  // identity-keyed meta effect.
  const [metaNow, setMetaNow] = useState(() => new Date());
  useEffect(() => {
    if (!playUrl) return;
    setMetaNow(new Date());
    const id = window.setInterval(() => setMetaNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, [playUrl]);
  const playMeta = useMemo(() => {
    if (!playUrl || !ready || !heroChannel) return null;
    const onAir = airing(ready.programmes.get(heroChannel.id), metaNow).now ?? undefined;
    return buildMeta(
      heroChannel,
      onAir,
      metaNow,
      undefined,
      favorites.includes(heroChannel.id),
    );
  }, [playUrl, ready, heroChannel, favorites, metaNow]);

  // The recording the player has open, drawn as the hero and the chrome draw
  // a film: its programme (or the channel) as the title, its span as the
  // times, none of it live.
  const playingRec = useRecording(recId);
  const recHero = useMemo(() => {
    if (!playingRec) return null;
    const channel: Channel = ready?.channels.find(
      (c) => playlistOf(c.id) === playingRec.playlistId && c.name === playingRec.channel,
    ) ?? {
      id: playingRec.id,
      name: playingRec.channel,
      quality: null,
      folderId: "",
      archiveDays: 0,
    };
    const programme: Programme = {
      title: playingRec.programme ?? playingRec.channel,
      synopsis: `Recorded ${formatWhen(new Date(playingRec.startedAt), new Date(), loadClockFormat())}. ${formatSize(playingRec.bytes)}.`,
      start: new Date(playingRec.startedAt),
      end: new Date(playingRec.endedAt ?? playingRec.startedAt),
    };
    return { channel, programme };
  }, [playingRec, ready]);
  const recMeta = useMemo<TheaterMeta | null>(
    () =>
      recHero && playingRec
        ? {
            channelName: playingRec.channel,
            logo: recHero.channel.logo,
            title: playingRec.programme ?? playingRec.channel,
            live: false,
          }
        : null,
    [recHero, playingRec],
  );
  // What Record asks native to record: the channel's link NOW (a Stalker one
  // is fetched fresh, as Go Live does) and its playlist's User-Agent.
  const resolveRecordTarget = useCallback(async (): Promise<RecordTarget> => {
    const ch = heroChannelRef.current;
    if (!ch) return null;
    const url = await resolveStreamUrl(ch);
    return url ? { url, userAgent: streamUserAgent(ch.id), renew: renewalFor(ch) } : null;
  }, []);
  // Classic's Record is for the channel its Now Playing shows, which a
  // hovered guide row can make another than the one playing.
  const resolveRecordTargetFor = async (ch: Channel): Promise<RecordTarget> => {
    const url = await resolveStreamUrl(ch);
    return url ? { url, userAgent: streamUserAgent(ch.id), renew: renewalFor(ch) } : null;
  };

  // Inline chrome for the inverted player: a direct OverlayApi (mpv commands
  // + a status poll) injected into TheaterOverlay, which renders into a
  // fixed host div OUTSIDE .app-shell — the clip-path hole would cut any
  // chrome painted inside the shell. InvertedPlayer keeps the host glued
  // to the slot rect alongside the hole itself.
  const feedKey = playUrl ?? (recId ? `rec:${recId}` : null);
  const directApi = useDirectOverlay(INV && !!feedKey, feedKey, playMeta ?? recMeta, {
    onClose: () => {
      setPlaying(false);
      setRecId(null);
      setTheater(false);
      leaveFullscreen();
    },
    onExpand: () => setTheater(true),
    onCollapse: () => {
      setTheater(false);
      leaveFullscreen();
    },
    onFullscreen: () => {
      setFullscreen(true);
      void setFullscreenChecked(true).catch(() => {});
    },
    onExitFullscreen: leaveFullscreen,
    // A recording played to its end: the player closes. (Only a file reaches
    // this; a live channel never completes.)
    onEnded: () => {
      if (!recIdRef.current) return;
      setRecId(null);
      setTheater(false);
      leaveFullscreen();
    },
    onPopout: () => {
      // A recording has no link to pop out; the button is not drawn for it.
      if (recIdRef.current) return;
      const url = playUrlRef.current;
      // Heal the shell's clip hole BEFORE Rust tears the video child down:
      // popout_open closes the in-app player main-thread-side, and losing
      // the race against InvertedPlayer's unmount cleanup would flash the
      // desktop through the still-cut hole. Idempotent with that cleanup.
      const shell = document.querySelector<HTMLElement>(".app-shell");
      if (shell) shell.style.clipPath = "";
      if (url) void tauriPopoutOpen(url, true, "guide", playAgentRef.current).catch(() => {});
      setPlaying(false);
      setTheater(false);
      leaveFullscreen();
    },
    // Watch in multi-view (plan 017, P6b): this channel joins the grid and
    // takes the sound. App flips to the tab, and leaving the Guide stops
    // this player, which frees its connection for the grid. Out of the
    // window's full screen first: multi-view has its own (F).
    onMultiview: () => {
      const ch = heroChannelRef.current;
      if (!ch) return;
      leaveFullscreen();
      requestAddToMultiview({ channelId: ch.id, label: ch.name });
    },
    onToggleFavorite: () => {
      const id = heroIdRef.current;
      if (id) handleToggleFavorite(id);
    },
    // Go-live for Stalker channels re-resolves the URL first: the playing
    // one's play_token is short-lived, and mpv's in-place reload of a stale
    // token is a guaranteed 403. A changed URL swaps into state and rebuilds
    // the player fresh; same-URL (token still valid) and every other kind
    // fall through to the plain reload. The tune watchdog's silent retries
    // ride this same handler, so mid-play death recovery gets fresh tokens.
    onGoLive: () => {
      const ch = heroChannelRef.current;
      if (!ch?.streamCmd) {
        void tauriMpvGoLive().catch(() => {});
        return;
      }
      resolveStreamUrl(ch).then(
        (url) => {
          if (heroIdRef.current !== ch.id) return; // switched away meanwhile
          if (url && url !== playUrlRef.current) setPlayUrl(url);
          else void tauriMpvGoLive().catch(() => {});
        },
        () => void tauriMpvGoLive().catch(() => {}),
      );
    },
  });
  // First-frame gate for the shell hole (see InvertedPlayer.ready): the
  // status poll's loading signal — true re-arms on every tune, false on
  // mpv's first presented frame.
  const [videoReady, setVideoReady] = useState(false);
  useEffect(() => directApi.onLoading((v) => setVideoReady(!v)), [directApi]);
  // Must be set before TheaterOverlay renders (its state initializers read
  // the api synchronously); idempotent, so the render-path call is safe.
  if (INV) setOverlayApiOverride(directApi);
  const chromeHostRef = useRef<HTMLDivElement | null>(null);
  if (INV && !chromeHostRef.current) {
    const host = document.createElement("div");
    host.id = "inv-chrome";
    chromeHostRef.current = host;
  }
  // UP WITH THE FEED, DOWN WITH IT, as SportsTheater and StreamScreen do.
  // It was appended on mount, so on the Guide with nothing playing it was
  // in the document anyway, and two things read its presence as "playing":
  // Settings' "Restart now" sat disabled with "Finish watching first", and
  // the header's `/` search shortcut did nothing (v0.9.93). After a stop it
  // also kept InvertedPlayer's last inline box, an empty layer over the
  // guide.
  const hasFeed = !!feedKey;
  useEffect(() => {
    const host = chromeHostRef.current;
    if (!host || !hasFeed) return;
    document.body.appendChild(host);
    return () => {
      host.remove();
      setOverlayApiOverride(null);
    };
  }, [hasFeed]);

  // Live glass: while a modal covers the app, mpv GPU-blurs ONLY the
  // region under the settings card. The shader loads once; every geometry
  // change (tab-switch reflows via ResizeObserver, window resizes) is a
  // pure uniform update, rAF-throttled — no reloads, no stale rects. The
  // rect hugs the card exactly (no pad), so the frost never halos.
  useEffect(() => {
    if (!modalOpen || !INV || !playUrlRef.current || !videoReady) return;
    // data-frost signals capability to CSS: "0" downgrades the settings
    // card to a solid background (glass over un-frostable live video is
    // unreadable). Absent = normal glass (no video, or frost active).
    //
    // Gated on videoReady, and in the deps below, because `current-vo` is
    // UNSET until mpv has a video output. Asking during a tune therefore
    // answered "cannot frost" for a player that frosts perfectly well, and
    // nothing re-asked: opening Settings while a channel buffered downgraded
    // that whole modal session to a solid card.
    void tauriMpvFrost(true)
      .then((ok) => {
        document.documentElement.dataset.frost = ok ? "1" : "0";
      })
      .catch(() => {
        document.documentElement.dataset.frost = "0";
      });
    let raf = 0;
    const push = () => {
      raf = 0;
      const slot = document.getElementById("player-slot");
      const card = document.querySelector(".settings");
      if (!slot || !card) return;
      const r = frostRegion(
        slot.getBoundingClientRect(),
        card.getBoundingClientRect(),
      );
      // Degenerate (card off the video) → parked uniforms = no frost.
      if (!r) void tauriMpvFrostRect(1, 1, 0, 0).catch(() => {});
      else void tauriMpvFrostRect(r.x0, r.y0, r.x1, r.y1).catch(() => {});
    };
    const queue = () => {
      if (!raf) raf = requestAnimationFrame(push);
    };
    queue();
    const ro = new ResizeObserver(queue);
    const card = document.querySelector(".settings");
    const slot = document.getElementById("player-slot");
    if (card) ro.observe(card);
    if (slot) ro.observe(slot);
    window.addEventListener("resize", queue);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", queue);
      if (raf) cancelAnimationFrame(raf);
      delete document.documentElement.dataset.frost;
      void tauriMpvFrost(false).catch(() => {});
    };
  }, [modalOpen, videoReady]);

  return (
    <div
      className={
        "live" +
        (theater ? " live--theater" : "") +
        (fullscreen ? " live--fullscreen" : "")
      }
    >
      {classic ? (
        <ClassicFolders
          groups={visibleGroups ?? ready?.groups ?? []}
          conns={conns}
          closedGroups={closedGroups}
          mode={mode}
          folder={folder}
          onToggleGroup={toggleGroup}
          onPickMode={pickMode}
          onPickFolder={pickTreeFolder}
          onFolderMenu={openFolderMenu}
        />
      ) : fluent ? (
        <aside
          id="fl-folders-pane"
          className={"live-sidebar fl-aside" + (collapsed ? " fl-aside--folded" : "") + (foldersOpen ? " fl-aside--open" : "")}
        >
          {ready && (
            <FluentFolders
              groups={visibleGroups ?? ready.groups}
              channels={ready.channels}
              conns={conns}
              mode={mode}
              folder={folder}
              favorites={favorites.length}
              recents={recents.length}
              onMode={(m) => {
                setMode(m);
                setFoldersOpen(false);
              }}
              onFolder={(id) => {
                setMode("playlist");
                setFolder(id);
                setFoldersOpen(false);
              }}
              onFolderMenu={openFolderMenu}
            />
          )}
        </aside>
      ) : (
      <aside
        className={"live-sidebar" + (collapsed ? " live-sidebar--collapsed" : "")}
      >
        <div className="live-sidebar__top">
          <Hint label={collapsed ? "Expand Sidebar" : "Collapse Sidebar"} side="right">
            <Button variant="ghost" size="icon"
                        type="button"
                        className="live-collapse"
                        aria-label={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
                        aria-expanded={!collapsed}
                        onClick={() => {
                          setTip(null);
                          setCollapsed((c) => !c);
                        }}
                      >
                        <PanelIcon />
                      </Button>
          </Hint>
          {!collapsed && (
            <Segmented role="tabs" words="chosen" size="sm" fill label="Guide mode" options={MODES} value={mode} onChange={setMode} />
          )}
        </div>

        {/* The source list stays mounted through collapse — the same rows
         * just lose their labels, so the icons never move and scroll
         * position survives. Folded, it doubles as a quick-switch rail. */}
        {(collapsed || mode === "playlist") && ready && (
          <SidebarSources
            groups={visibleGroups ?? ready.groups}
            conns={conns}
            closedGroups={closedGroups}
            folder={folder}
            collapsed={collapsed}
            onToggleGroup={toggleGroup}
            onPickFolder={pickFolder}
            onTip={setTip}
            onFolderMenu={openFolderMenu}
            onHideFolder={hideFolderNow}
          />
        )}
      </aside>
      )}

      {collapsed && tip && (
        <div className="live-tip" style={{ left: tip.x, top: tip.y }} aria-hidden>
          {tip.label}
        </div>
      )}

      {/* Portaled: fixed overlays inside .app-shell get cut by the
        * player's clip hole (theater mode carved the toast/menu away). */}
      {folderMenu &&
        createPortal(
          <div
            ref={folderMenuRef}
            className="folder-menu"
            role="menu"
            aria-label={`${folderMenu.name} options`}
            style={{ left: folderMenu.x, top: folderMenu.y }}
          >
            <Button variant="ghost" size="sm"
              type="button"
              role="menuitem"
              className="folder-menu__item"
              aria-describedby="folder-menu-hint"
              autoFocus
              onClick={hideFolder}
            >
              Hide &ldquo;{folderMenu.name}&rdquo;
            </Button>
            <p
              className="folder-menu__hint"
              id="folder-menu-hint"
              role="none"
            >
              Unhide any time in Settings &rarr; Sources.
            </p>
          </div>,
          document.body,
        )}

      {toast &&
        createPortal(
          <div className="live-toast" role="status">
            <span className="live-toast__msg">{toast.msg}</span>
            {toast.undo && (
              <Button variant="link" size="sm"
                type="button"
                className="live-toast__undo"
                onClick={toast.undo}
              >
                Undo
              </Button>
            )}
          </div>,
          document.body,
        )}

      <div className="live-main">
        {/* The whole tab's states are the StateCard (plan 019, K8). An
          * error keeps its Try again with the message, as plan 016 3.3
          * asked. */}
        {live.status === "loading" && mode !== "recordings" && (
          <StateCard
            className="live-status"
            role="status"
            aria-live="polite"
            busy
            title={stage ?? "Loading Channels…"}
          />
        )}
        {mode !== "recordings" &&
          (live.status === "error" ||
            (ready && !shownChannel && ready.groups.some((g) => g.error))) && (
          <StateCard
            className="live-status live-status--error"
            role="alert"
            icon={<WarnIcon size={28} />}
            title="Couldn’t Load Your Playlists"
            sub={
              <>
                {live.status === "error"
                  ? live.message
                  : ready!.groups.find((g) => g.error)!.error}
                . Check them in Settings → Sources.
              </>
            }
            actions={
              <Button
                variant="default"
                type="button"
                className="live-status__retry"
                onClick={() => refresh(false)}
              >
                Try Again
              </Button>
            }
          />
        )}
        {mode !== "recordings" && ready && !shownChannel && !ready.groups.some((g) => g.error) && (
          <StateCard
            className="live-status"
            role="status"
            icon={<TvIcon size={28} />}
            title="No Channels Here Yet"
            sub="Add a playlist in Settings → Sources."
          />
        )}
        {/* The recordings need no channel catalog: Library's Play lands here
          * with no playlist, a provider error or a catalog still loading, and
          * the file plays all the same. Only the channel parts wait for it. */}
        {(recId || (ready && shownChannel)) && (
          <>
            {fluent && ready && (
              <FluentLiveHead
                subtitle={fluentSubtitle}
                onNow={() => jumpNow.current?.()}
                foldersOpen={foldersOpen}
                onFolders={() => {
                  setFoldersOpen((o) => !o);
                  requestAnimationFrame(() => document.querySelector<HTMLInputElement>(".fl-aside--open .fl-filter input")?.focus());
                }}
              />
            )}
            {(recHero || (ready && shownChannel)) && (
              classic ? (
                <ClassicHero
                  channel={(recHero?.channel ?? shownChannel)!}
                  programmes={recHero ? NO_PROGRAMMES : shownProgrammes}
                  programme={recHero?.programme ?? preview?.programme ?? undefined}
                  folderName={shownFolderName}
                  favorite={!!shownChannel && favorites.includes(shownChannel.id)}
                  onWatch={recHero || !shownChannel ? undefined : () => selectChannel(shownChannel.id)}
                  onToggleFavorite={shownChannel ? () => handleToggleFavorite(shownChannel.id) : undefined}
                  record={
                    !recHero && shownChannel ? (
                      <RecordButton
                        labelled
                        playlistId={playlistOf(shownChannel.id)}
                        channel={shownChannel.name}
                        programme={airing(shownProgrammes, new Date()).now?.title}
                        resolve={() => resolveRecordTargetFor(shownChannel)}
                        line={conns.get(playlistOf(shownChannel.id)) ?? null}
                      />
                    ) : undefined
                  }
                  onBackdropClick={
                    theater && !fullscreen ? () => setTheater(false) : undefined
                  }
                />
              ) : fluent ? (
                <FluentHero
                  channel={(recHero?.channel ?? shownChannel)!}
                  folderName={fluentFolderName(recHero?.channel ?? shownChannel)}
                  programmes={recHero ? NO_PROGRAMMES : shownProgrammes}
                  programme={recHero?.programme ?? preview?.programme ?? undefined}
                  onBackdropClick={
                    theater && !fullscreen ? () => setTheater(false) : undefined
                  }
                  actions={
                    !recHero && heroChannel
                      ? {
                          favorite: favorites.includes(heroChannel.id),
                          onWatch: () => selectChannel(heroChannel.id),
                          onToggleFavorite: () => handleToggleFavorite(heroChannel.id),
                          record: (
                            <RecordButton
                              playlistId={playlistOf(heroChannel.id)}
                              channel={heroChannel.name}
                              programme={playMeta?.title}
                              resolve={resolveRecordTarget}
                              line={conns.get(playlistOf(heroChannel.id)) ?? null}
                              className="fl-rec"
                            />
                          ),
                        }
                      : undefined
                  }
                />
              ) : (
              <Hero
                channel={(recHero?.channel ?? shownChannel)!}
                programmes={recHero ? NO_PROGRAMMES : shownProgrammes}
                programme={recHero?.programme ?? preview?.programme ?? undefined}
                // Theater only: clicking the black space around the picture
                // drops back to mini (clicks ON the picture hit the inline
                // chrome, which owns play/pause). Fullscreen has no space to
                // click, mini's hero space is normal UI.
                onBackdropClick={
                  theater && !fullscreen ? () => setTheater(false) : undefined
                }
              />
              )
            )}
            {/* Headless: opens mpv into #player-slot and follows the box.
             * Only in Tauri with a real stream URL, so the browser build
             * is untouched. */}
            {ready && shownChannel && playUrl && (
              <InvertedPlayer
                url={playUrl}
                live
                userAgent={playAgent}
                squared={theater || fullscreen}
                ready={videoReady}
              />
            )}
            {/* Inverted path: the player chrome lives in the main webview,
             * portaled outside the shell so the clip hole can't cut it. */}
            {recId && (
              <InvertedPlayer
                url={`rec:${recId}`}
                recording={recId}
                squared={theater || fullscreen}
                ready={videoReady}
              />
            )}
            {INV &&
              feedKey &&
              (recId || (ready && shownChannel)) &&
              chromeHostRef.current &&
              createPortal(
                <TheaterOverlay
                  // A recording and a channel are different chrome (a film's
                  // scrubber, a channel's live rail): a fresh one each way.
                  key={recId ? "recording" : "channel"}
                  frame={
                    fullscreen ? "fullscreen" : theater ? "theater" : "mini"
                  }
                  playbackKey={feedKey}
                  vod={!!recId}
                  file={!!recId}
                  miniGuide={miniGuide}
                  recordSlot={
                    !recId && heroChannel ? (
                      <RecordButton
                        playlistId={playlistOf(heroChannel.id)}
                        channel={heroChannel.name}
                        programme={playMeta?.title}
                        resolve={resolveRecordTarget}
                        line={conns.get(playlistOf(heroChannel.id)) ?? null}
                        className={IN_CAPSULE}
                      />
                    ) : undefined
                  }
                />,
                chromeHostRef.current,
              )}
            {mode === "recordings" ? (
              <div className="rec-page">
                <RecordingList
                  playingId={recId}
                  onPlay={playRecording}
                  onBeforeDelete={(id) => {
                    if (id === recIdRef.current) setRecId(null);
                  }}
                  empty={
                    <StateCard
                      className="guide-empty"
                      icon={<RecordIcon size={28} />}
                      title="No Recordings Yet"
                      sub="Press Record while you watch a channel and it shows up here."
                    />
                  }
                />
              </div>
            ) : !ready || !shownChannel ? null : visible.length === 0 ? (
              <StateCard
                className="guide-empty"
                icon={
                  mode === "favorites" ? (
                    <StarIcon size={28} />
                  ) : mode === "recents" ? (
                    <RecentsIcon size={28} />
                  ) : (
                    <TvIcon size={28} />
                  )
                }
                title={
                  mode === "favorites"
                    ? "Nothing Starred Yet"
                    : mode === "recents"
                      ? "Nothing Watched Yet"
                      : "No Channels in This Folder"
                }
                sub={
                  mode === "favorites"
                    ? "Hover a channel card and hit the star."
                    : undefined
                }
              />
            ) : (
              <Guide
                channels={visible}
                selectedId={channelId}
                favorites={favorites}
                resetKey={`${mode}|${folder ?? ""}`}
                onSelect={selectChannel}
                onToggleFavorite={handleToggleFavorite}
                onPreview={setPreview}
                guidePending={live.status === "ready" && !!live.data.guidePending}
                guideLists={guideLists}
                onNotice={notice}
                lineFor={lineFor}
                nowRef={jumpNow}
              />
            )}
            {/* The catalog no longer waits on the guide (a big provider's
             * xmltv is ~100MB and takes a minute), so say so — otherwise a
             * screen of "No Information" lanes reads as a provider with no
             * guide at all. Clears itself when the programmes land and the
             * refresh event re-reads. */}
            {live.status === "ready" && !!shownChannel && live.data.guidePending && (
              <p className="guide-pending" role="status">
                <span className="guide-pending__dot" aria-hidden />
                Guide Still Downloading…
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
