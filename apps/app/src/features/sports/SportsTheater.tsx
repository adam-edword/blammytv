import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../components/ui/button";
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Tilt } from "../../ui/Tilt";
import { REDUCED_MOTION } from "../../lib/reducedMotion";
import { ChevronIcon, PanelIcon } from "../../ui/icons";
import {
  loadTheaterFolded,
  loadTheaterRailShut,
  saveTheaterFolded,
  saveTheaterRailShut,
} from "../settings/theaterFolded";
import {
  clampSide,
  loadTheaterSide,
  saveTheaterSide,
  SIDE_DEFAULT,
  SIDE_MAX,
  SIDE_MIN,
} from "../settings/theaterSide";
import { useMouseNav } from "../../lib/mouseNav";
import {
  isTauri,
  tauriIsFullscreen,
  tauriMpvGoLive,
  tauriPopoutOpen,
  type TheaterMeta,
} from "../../lib/tauri";
import { setFullscreenChecked } from "../../lib/fullscreen";
import { InvertedPlayer } from "../live/InvertedPlayer";
import { TheaterOverlay } from "../live/TheaterOverlay";
import { useDirectOverlay } from "../live/useDirectOverlay";
import { setOverlayApiOverride } from "../live/overlayApi";
import { resolveStreamUrl, streamUserAgent } from "../live/stream";
import { requestAddToMultiview } from "../live/multiviewEntry";
import { gameLabel } from "../live/mvGames";
import { loadFavorites, toggleFavorite } from "../live/favorites";
import { Hint } from "../../ui/Hint";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuTrigger,
} from "../../components/ui/context-menu";
import { Matchup } from "./Matchup";
import { CompactCard } from "./CompactCard";
import { autoPlay, nextSource } from "./autoplay";
import { tunedChannel } from "./catalog";
import { CARD_CONFIDENCE, railFor } from "./matcher";
import { presumedMatches } from "./useGames";
import { logPairing } from "./pairingLog";
import type { Catalog, Match } from "./matcher";
import type { Fixture, Game } from "./model";
import { BackButton } from "../../ui/BackButton";
import { ChannelLogo } from "../../ui/ChannelLogo";
import { useQuietHeader } from "../../lib/useIdle";

/** CSS corner radius of .sportstheater__slot. Two things round by it and
 * they must agree: the stylesheet below, and the rect InvertedPlayer cuts
 * the hole with. */
const SLOT_RADIUS = 10;

/** A playback in progress. The url is its identity; the rest is what the
 * rail and the chrome need to say what is on. */
interface Tuned {
  id: string;
  name: string;
  logo?: string;
  url: string;
  /** The channel's playlist's own User-Agent, when it has one (live/stream.ts
   * `streamUserAgent`): what mpv asks the provider with, in the player and
   * in the pop-out. */
  userAgent?: string;
}

/**
 * Theater: one game, the player, and the ways into it (plan 010).
 *
 * The hub has two modes and this is the second. The board answers "what is
 * on"; this answers "I am watching this one". There is deliberately no
 * middle mode with a small player on the board: a mini player either
 * competes with the thing it sits beside or is too small to be worth the
 * room, and the board is already the place you go to stop watching.
 *
 * The video is a NATIVE window showing through a hole cut in the page, so
 * the layout is built around one rule: nothing may overlap the slot. The
 * sidebar sits beside it, never over it, and the matchup header carries no
 * chrome that could stray across the boundary.
 */
export function SportsTheater({
  game,
  others,
  catalog,
  onOpen,
  onClose,
}: {
  game: Fixture;
  /** The other games on now, to switch to. Not this one. */
  others: Fixture[];
  /** The user's channels. The rail resolves its own, rather than taking the
   * card's list: the card counts only what it is sure of, and the rail is
   * the one place a doubtful match can be shown honestly, with its odds. */
  catalog: Catalog | null;
  /** Switch the theater to another game, from the live scores below. The
   * same handler the board opens a card with, so switching in here and
   * arriving from out there land in exactly the same place. */
  onOpen: (game: Game) => void;
  onClose: () => void;
}) {
  // Every channel that may be showing this game, best odds first, with a
  // network's odds split by the other games it has at this kick-off
  // (game.shared): the same list the card counts the sure part of
  // (matcher.railFor). Where the schedule's names reach nothing, the curated
  // map's channels the card says "Usually found on" (presumedMatches), so
  // what the card names is what the theater plays.
  const matches = useMemo(() => {
    if (!catalog) return [];
    const listed = railFor(game.broadcasts, catalog, game, game.shared);
    return listed.length > 0 ? listed : presumedMatches(game, catalog, game.shared);
  }, [game, catalog]);

  /**
   * The other live games, by league, in the order their first one started.
   *
   * A Map keyed on the league name, because it keeps insertion order: the
   * board hands `others` over sorted by kick-off, so the league whose games
   * began earliest heads the list and every group keeps that order inside
   * itself. Nothing here re-sorts, which is the point.
   */
  const groups = useMemo(() => {
    const by = new Map<string, Fixture[]>();
    for (const g of others) {
      const seen = by.get(g.league);
      if (seen) seen.push(g);
      else by.set(g.league, [g]);
    }
    return [...by];
  }, [others]);

  /**
   * What is playing, and it is a URL rather than a channel on purpose.
   *
   * The url IS the identity of a playback: InvertedPlayer keys its whole
   * effect on it, and useDirectOverlay re-arms `loading` on it. The id and
   * the name ride along only so the rail can mark its own row and the
   * chrome can say what it is showing.
   */
  const [tuned, setTuned] = useState<Tuned | null>(null);
  const tunedRef = useRef<Tuned | null>(null);
  tunedRef.current = tuned;
  const [fullscreen, setFullscreen] = useState(false);
  // The header goes quiet over the theater when the pointer rests, as it
  // does over multi-view (plan 019, K13). Fullscreen covers it anyway.
  useQuietHeader(!fullscreen);
  /** Read by `stop` and by the unmount cleanup, both of which are stable
   * callbacks that must not close over a stale flag. Declared here, beside
   * the state, because both readers sit above where it used to live. */
  const fsRef = useRef(fullscreen);
  fsRef.current = fullscreen;
  /**
   * The side column, folded down to a strip (Adam's).
   *
   * PERSISTED, like Live TV's sidebar and for the same reason: how wide you
   * want the picture is a statement about how you watch, not about this
   * game, and having to say it again on every game would be the whole of
   * the annoyance the button exists to fix.
   *
   * Its own setting rather than the Live sidebar's, because they are
   * different panels on different screens and one key would have collapsing
   * the guide silently fold the theater too.
   */
  const [folded, setFolded] = useState(loadTheaterFolded);
  const toggleFold = useCallback(() => {
    setFolded((on) => {
      saveTheaterFolded(!on);
      return !on;
    });
  }, []);
  /** The channel list shut to its heading, so the scores under it come up
   * (Adam's). Remembered like the fold (theaterFolded.ts). */
  const [railShut, setRailShut] = useState(loadTheaterRailShut);
  const toggleRail = useCallback(() => {
    setRailShut((on) => {
      saveTheaterRailShut(!on);
      return !on;
    });
  }, []);
  /**
   * The rail's sure channels, and the guesses folded under them (Adam picked
   * this from five mockups, 2026-10-02).
   *
   * A CUT, not a sort: railFor already puts everything at the card's bar
   * ahead of everything under it (matcher.test.ts holds it to that), so
   * autoplay and failover still walk the list the eye reads.
   *
   * The fold is open for one game at a time. Opening it says this game's
   * sure channels let you down, which says nothing about the next game's.
   */
  const sure = matches.filter((c) => c.confidence >= CARD_CONFIDENCE);
  const guesses = matches.filter((c) => c.confidence < CARD_CONFIDENCE);
  const [guessesFor, setGuessesFor] = useState<string | null>(null);
  const guessesOpen = guessesFor === game.id;

  /**
   * The side column's width, dragged by its edge (Adam's), remembered as
   * the fold is. The Guide's channel column is the model: drag, arrows,
   * Home and End, a double-click for the default.
   *
   * The picture follows the drag live. InvertedPlayer already re-measures
   * the slot every frame and moves mpv to it, which is what resizing the
   * window has always done.
   *
   * Saved when a drag ends, not on every move of it.
   */
  const [sideW, setSideW] = useState(loadTheaterSide);
  const [resizing, setResizing] = useState(false);
  const sideRef = useRef<HTMLElement>(null);
  const dragRef = useRef<{ x: number; w: number } | null>(null);
  useEffect(() => {
    if (!resizing) saveTheaterSide(sideW);
  }, [sideW, resizing]);
  /** What the column is drawn at, which the stylesheet's 40% cap can hold
   * under what was asked for. Moves start from here, so the edge never
   * lags the pointer while the setting unwinds from above the cap. */
  const shownSide = () => {
    const el = sideRef.current;
    return el ? el.getBoundingClientRect().width : sideW;
  };
  const onEdgeDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    dragRef.current = { x: e.clientX, w: shownSide() };
    setResizing(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onEdgeMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d) return;
    setSideW(clampSide(d.w + (e.clientX - d.x)));
  };
  const onEdgeEnd = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setResizing(false);
  };
  const onEdgeKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const w = shownSide();
    let next: number;
    if (e.key === "ArrowLeft") next = w - 24;
    else if (e.key === "ArrowRight") next = w + 24;
    else if (e.key === "Home") next = SIDE_MIN;
    else if (e.key === "End") next = SIDE_MAX;
    else return;
    e.preventDefault();
    setSideW(clampSide(next));
  };

  /**
   * Tune a rail row.
   *
   * `want` is the guard against a fast second click: resolving is async
   * (Stalker exchanges a play_token over the network), so two clicks race
   * and the SLOWER one must not win.
   *
   * A COUNTER, not the channel id. On identity it only held for clicks on
   * DIFFERENT rows: click the same row twice on a slow portal and both
   * resolves pass `want.current === id`, so the second lands, opens, and
   * then the first lands with an older play_token, tears mpv down and
   * reopens on the stale one. The slower click won, which is precisely
   * what this guard exists to prevent. The tune watchdog re-resolves on
   * its own, so overlapping requests for one row are the designed path.
   */
  const want = useRef(0);
  // For the pairing log (pairingLog.ts): which game, where the feed sat in
  // the rail, and the tune still waiting for its first frame. Refs, because
  // tune is stable and read long after the render that made it.
  const gameName = `${game.away.name} at ${game.home.name}`;
  const gameNameRef = useRef(gameName);
  gameNameRef.current = gameName;
  /** The line the theater's bottom-center toast says (Live's, same look). */
  const [notice, setNotice] = useState<string | null>(null);
  const noticeTimer = useRef(0);
  useEffect(() => () => window.clearTimeout(noticeTimer.current), []);
  const waiting = useRef<{ channel: string; at: number } | null>(null);
  const tune = useCallback((channel: Match, how: "auto" | "hand" | "failover") => {
    // The Channel, not the Tunable: the matcher's type carries no stream
    // credentials, deliberately. Null means the catalog moved under the
    // rail, which is exactly when not to play something.
    const real = tunedChannel(channel.id);
    // Bumped AFTER the lookup: a failed one used to leave `want` pointing
    // at a channel that never played, silently cancelling a tune already
    // in flight for a different row.
    if (!real) return;
    const gen = ++want.current;
    logPairing({
      t: Date.now(),
      kind: "tune",
      game: gameNameRef.current,
      channel: channel.name,
      quality: channel.quality,
      confidence: channel.confidence,
      rank: railRef.current.findIndex((m) => m.id === channel.id),
      how,
    });
    waiting.current = { channel: channel.name, at: performance.now() };
    // A feed that would not open says so. It used to say nothing at all: a
    // portal that fails once (a blip, or a line limit) left the row looking
    // pressed and the stage as it was. The row takes another click, since
    // nothing here refuses a repeat.
    const failed = () => {
      if (gen !== want.current) return;
      waiting.current = null;
      setNotice("Couldn’t open this channel. Try again.");
      window.clearTimeout(noticeTimer.current);
      noticeTimer.current = window.setTimeout(() => setNotice(null), 5000);
    };
    void resolveStreamUrl(real).then(
      (url) => {
        // Checked after the await, which is the only place it means
        // anything.
        if (gen !== want.current) return;
        if (!url) return failed();
        setNotice(null);
        setTuned({ id: channel.id, name: channel.name, logo: channel.logo, url, userAgent: streamUserAgent(real.id) });
      },
      failed,
    );
  }, []);

  /*
   * Clearing the feed. NO BUTTON REACHES THIS any more, and that is the
   * fix: the chrome's Back used to, which is how pressing back left a dead
   * black stage instead of leaving the screen.
   *
   * What still calls it is the game-change effect below — a channel
   * belongs to the game it was matched to, and a Cubs feed under a Blue
   * Jays matchup is worse than silence. Changing FEED never needed it: the
   * rail is a list of channels and clicking one tunes it.
   */
  const stop = useCallback(() => {
    // Bumping is how a counter says "nothing in flight is wanted".
    want.current++;
    setTuned(null);
  }, []);

  /**
   * FAILOVER: this feed is dead, so try the next one down the rail.
   *
   * Called by the overlay the moment its watchdog gives up, which is
   * already after two silent reloads of the same URL — so by the time this
   * runs, "reload it again" has been tried and answered.
   *
   * Read through a ref rather than closed over, because this handler is
   * held by useDirectOverlay for the life of the playback and the rail is
   * rebuilt whenever the catalog refreshes behind it.
   */
  const railRef = useRef(matches);
  railRef.current = matches;
  /**
   * Rows marked wrong for this game from the rail's right-click menu. For
   * the pairing log only: nothing is reordered on the strength of a mark
   * until the marks have been read (pairingLog.ts).
   */
  const [wrong, setWrong] = useState<ReadonlySet<string>>(new Set());
  const [wrongFor, setWrongFor] = useState(game.id);
  if (wrongFor !== game.id) {
    setWrongFor(game.id);
    setWrong(new Set());
  }
  const markWrong = (c: Match) => {
    setWrong((was) => new Set(was).add(c.id));
    logPairing({
      t: Date.now(),
      kind: "wrong",
      game: gameName,
      channel: c.name,
      confidence: c.confidence,
      rank: matches.findIndex((m) => m.id === c.id),
    });
  };
  /** One rail row, wherever the list puts it. */
  const row = (c: Match) => (
    <Rail
      key={c.id}
      channel={c}
      on={tuned?.id === c.id}
      onPlay={(ch) => tune(ch, "hand")}
      wrong={wrong.has(c.id)}
      onWrong={markWrong}
    />
  );
  const failover = useCallback(() => {
    const t = tunedRef.current;
    if (!t) return;
    logPairing({ t: Date.now(), kind: "dead", game: gameNameRef.current, channel: t.name });
    const next = nextSource(railRef.current, t.id);
    // End of the rail: nothing left to try, so let the overlay's dead card
    // stand rather than starting the same walk over.
    if (next) tune(next, "failover");
  }, [tune]);

  /**
   * The subject changed, so decide again what is playing. ONE effect, and
   * it has to be one.
   *
   * This was two — stop on game change, autoplay on matches — and under
   * StrictMode the pair raced and autoplay never survived it. React
   * double-invokes effects on mount, so the order was: stop, autoplay
   * (tune fires, resolve in flight), then stop AGAIN, then autoplay sees
   * itself already armed and declines. The second stop cleared `want`, and
   * when the resolve landed the guard that exists to drop a stale tune
   * dropped the only real one. Autoplay was dead on arrival while clicking
   * the same top row by hand worked perfectly, because a click has no
   * second effect running behind it.
   *
   * Both halves are now guarded by what actually happened rather than by a
   * dependency array: `subject` is the game we last cleared for, `armed`
   * the game we last auto-played for. A repeat invocation with the same
   * game does nothing, which is the property StrictMode is checking for.
   *
   * They are two refs rather than one because they legitimately disagree:
   * a finished game gets cleared and never armed, and a cold start clears
   * on mount and arms later, when the catalog finally lands. That second
   * case is also why `matches` is in the deps and not just the id.
   */
  const subject = useRef<string | null>(null);
  const armed = useRef<string | null>(null);
  useEffect(() => {
    // A channel belongs to the game it was matched to. Nothing carries
    // over: a Cubs feed under a Blue Jays matchup is worse than silence.
    if (subject.current !== game.id) {
      subject.current = game.id;
      stop();
    }
    // OPENING THE THEATER PUTS THE GAME ON. Every reason not to lives in
    // autoplay.ts; `armed` is this side's half of it.
    const pick = autoPlay(game, matches, armed.current);
    if (!pick) return;
    armed.current = game.id;
    tune(pick, "auto");
  }, [game, matches, tune, stop]);

  const meta = useMemo<TheaterMeta | null>(
    () =>
      tuned && {
        channelName: tuned.name,
        logo: tuned.logo,
        // The chrome's title line is the GAME, not the programme: the EPG
        // says "MLB Baseball" where the panel already knows exactly which
        // fixture this channel was matched to.
        title: `${game.home.name} v ${game.away.name}`,
        description: game.status,
        // Content type, never derived from EPG coverage. See TheaterMeta.
        live: true,
        sourceName: game.league,
        favorite: loadFavorites().includes(tuned.id),
      },
    [tuned, game],
  );

  const directApi = useDirectOverlay(isTauri() && !!tuned, tuned?.url ?? null, meta, {
    /*
     * BACK MEANS BACK. It used to mean `stop`, on the reasoning that you
     * are still watching this game and only wanted a different feed for it
     * — so it dropped you on the rail rather than the board.
     *
     * That reasoning does not survive contact with the button. There are
     * two controls reading "Back" on this screen, this one and the side
     * panel's, and a person who presses the one inside the picture is
     * leaving, not shopping for a channel. What they got instead was a
     * dead black stage: no picture, and the chrome that offered the button
     * gone with the feed, because it is portaled and gated on `tuned`.
     * Adam reported it as the back button being broken, and he was right.
     *
     * Picking another feed never needed a button anyway — the rail is a
     * list of channels and clicking one tunes it.
     */
    onClose,
    onExpand: () => {},
    /*
     * COLLAPSE IS THE ONE THE BUTTON ACTUALLY CALLS. The chrome's top-left
     * control fires `collapse` in theater and `exitFullscreen` in
     * fullscreen (TheaterOverlay renders one button for both) — `close` is
     * the old X and nothing reaches it any more. Wiring only `close` here
     * would read like a fix and change nothing, which is exactly the
     * mistake this comment exists to stop the next reader repeating.
     *
     * `t` shares this handler, and leaving is the right answer there too:
     * collapse means "out of the player", and this screen has no mini
     * player to collapse into.
     */
    onCollapse: onClose,
    onFullscreen: () => {
      setFullscreen(true);
      void setFullscreenChecked(true).catch(() => {});
    },
    onExitFullscreen: () => {
      setFullscreen(false);
      void setFullscreenChecked(false).catch(() => {});
    },
    // The same open sequence both other hosts use: heal the shell's clip
    // hole BEFORE Rust tears the video child down, because losing that
    // race flashes the desktop through a hole nothing is left to close.
    onPopout: () => {
      const t = tunedRef.current;
      if (!t) return;
      const shell = document.querySelector<HTMLElement>(".app-shell");
      if (shell) shell.style.clipPath = "";
      // Always live: a sports feed is a broadcast. Without this the native
      // side falls back to its duration heuristic, which a real provider was
      // measured to fail, and the PiP opens at a resume point on a live
      // stream. See tauriPopoutOpen.
      void tauriPopoutOpen(t.url, true, undefined, t.userAgent).catch(() => {});
      stop();
    },
    // Watch in multi-view (plan 017, P6b): this game, on the channel it is
    // playing on, joins the grid as a game, so its tile carries the score.
    // App flips to the tab; leaving Sports stops this player and frees its
    // connection, and the unmount above takes the window out of full screen.
    onMultiview: () => {
      const t = tunedRef.current;
      if (!t) return;
      requestAddToMultiview({
        channelId: t.id,
        label: gameLabel(game),
        gameId: game.id,
        league: game.leagueKey,
        start: game.start.getTime(),
      });
    },
    onToggleFavorite: () => {
      const t = tunedRef.current;
      // Persists inside; the overlay tracks its own state after a toggle.
      if (t) toggleFavorite(loadFavorites(), t.id);
    },
    // The rail IS the failover list. Live TV has no equivalent and so
    // passes no handler, which is what keeps this change to this screen.
    onNextSource: failover,
    // Go-live on a Stalker channel has to re-resolve: the playing URL's
    // play_token is short-lived and mpv's in-place reload of a stale one is
    // a guaranteed 403. A changed URL rebuilds the player; anything else
    // falls through to the plain reload.
    onGoLive: () => {
      const t = tunedRef.current;
      const real = t ? tunedChannel(t.id) : null;
      if (!t || !real?.streamCmd) {
        void tauriMpvGoLive().catch(() => {});
        return;
      }
      resolveStreamUrl(real).then(
        (url) => {
          if (tunedRef.current?.id !== t.id) return;
          if (url && url !== t.url) setTuned({ ...t, url });
          else void tauriMpvGoLive().catch(() => {});
        },
        () => void tauriMpvGoLive().catch(() => {}),
      );
    },
  });
  // First-frame gate for the shell hole (see InvertedPlayer.ready): true
  // re-arms on every tune, false on mpv's first presented frame.
  const [videoReady, setVideoReady] = useState(false);
  useEffect(
    () =>
      directApi.onLoading((v) => {
        setVideoReady(!v);
        // The first frame of the feed last put on: it played, and this long
        // after it was asked for (pairingLog).
        const w = waiting.current;
        if (v || !w) return;
        waiting.current = null;
        logPairing({
          t: Date.now(),
          kind: "played",
          game: gameNameRef.current,
          channel: w.channel,
          ms: Math.round(performance.now() - w.at),
        });
      }),
    [directApi],
  );
  // Must be set before TheaterOverlay renders: its state initializers read
  // the api synchronously. Idempotent, so the render-path call is safe.
  if (isTauri() && tuned) setOverlayApiOverride(directApi);

  // The chrome lives in the main webview but OUTSIDE .app-shell, so the
  // clip hole cannot cut it. Same host id the other two players use; only
  // one of the three is ever mounted.
  const chromeHost = useRef<HTMLDivElement | null>(null);
  if (isTauri() && !chromeHost.current) {
    const host = document.createElement("div");
    host.id = "inv-chrome";
    chromeHost.current = host;
  }
  /*
   * UP WITH THE FEED, DOWN WITH IT. Keyed on `tuned`, not on mount.
   *
   * The host is position:fixed with no box of its own; InvertedPlayer's rAF
   * gives it one by writing left/top/width/height inline, and nothing ever
   * takes those off again. So a host left in the document after the feed
   * stopped is an EMPTY layer, still the size of the stage, sitting over
   * the theater and eating every click inside it. In fullscreen that box is
   * the whole window. StreamScreen has guarded exactly this since the
   * pop-out work ("an empty full-window layer above the app swallowed every
   * click"); this host never got the same treatment.
   *
   * The override is cleared here too rather than only on unmount: it points
   * at an api for a playback that has stopped.
   */
  const playing = !!tuned;
  useEffect(() => {
    const host = chromeHost.current;
    if (!host || !playing) return;
    document.body.appendChild(host);
    return () => {
      host.remove();
      setOverlayApiOverride(null);
    };
  }, [playing]);

  useMouseNav(onClose);
  useEffect(() => {
    /**
     * Escape leaves fullscreen first and the theater second, and the test
     * for "am I fullscreen" is THE WINDOW, not this component's flag.
     *
     * The flag is only true when fullscreen was entered through the
     * overlay's own button. F11 is handled at app level and the
     * window-state plugin restores fullscreen across launches, so the
     * window can be fullscreen while this component has no idea — and then
     * one Escape dropped the window out of fullscreen (App's handler) AND
     * left the hub (this one), which is exactly what it looked like.
     *
     * App.tsx already takes the window out of fullscreen on Escape, so
     * this does not have to. All it has to do is not ALSO leave.
     */
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Something over this screen took it: Settings or the palette (both
      // Radix dialogs, Settings since v0.10.33), or the rail's right-click
      // menu, which used to leave the theater too when Escape shut it.
      // Radix marks the Escape it takes, on the document, before this
      // window listener hears it. This asked lib/modalOpen first while
      // Settings was hand-rolled.
      if (e.defaultPrevented) return;
      if (!isTauri()) {
        onClose();
        return;
      }
      void tauriIsFullscreen().then(
        (full) => {
          if (full) setFullscreen(false);
          else onClose();
        },
        // No answer from the window: closing on a maybe would be the bad
        // half of the bug again, so stay put.
        () => undefined,
      );
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Leaving the theater with the window still in OS fullscreen would strand
  // the whole app there, with no player left to take it out.
  useEffect(
    () => () => {
      if (fsRef.current) void setFullscreenChecked(false).catch(() => {});
    },
    [],
  );

  return (
    <div
      className={
        "sportstheater" +
        (fullscreen ? " sportstheater--full" : "") +
        (resizing ? " sportstheater--resizing" : "")
      }
      style={{ "--side-w": `${sideW}px` } as CSSProperties}
    >
      <aside
        ref={sideRef}
        className={
          "sportstheater__side" + (folded ? " sportstheater__side--folded" : "")
        }
      >
        {/* FOLD THE COLUMN, giving its 360px to the picture.
          *
          * NOT to zero, and that is the difference between this and
          * fullscreen. The way out of the theater lives in this column, so
          * a fold that took the whole thing would leave a screen with no
          * visible exit and no way to unfold it either. Fullscreen gets
          * away with that because it is a mode you are obviously IN and
          * Escape is the obvious way out; a folded panel just looks like a
          * theater that lost its rail. So the strip stays, carrying this
          * button and the back pill.
          *
          * Live TV's sidebar mark and Live TV's behaviour, deliberately:
          * this asks the same question in the same shape, and a second
          * control that nearly matched would be worse than reusing the
          * one people already know. */}
        <div className="sportstheater__fold">
          <Hint label={folded ? "Expand Channels" : "Collapse Channels"} side="right">
            <Button variant="ghost" size="icon"
                        type="button"
                        className="live-collapse"
                        aria-label={folded ? "Expand Channels" : "Collapse Channels"}
                        aria-expanded={!folded}
                        onClick={toggleFold}
                      >
                        <PanelIcon />
                      </Button>
          </Hint>
        </div>
        {/* THE WAY OUT, said out loud. Escape and the mouse's back button
         * both already left the theater, and neither is discoverable — the
         * only visible exit was the one you could not see. Same pill as
         * Stream's and the Library's rather than a new shape: it is the
         * same question in the same place, and this screen is where the app
         * gets asked it most.
         *
         * IN FLOW, above the matchup, not absolutely positioned like the
         * other two. The theater already pads its top past the header, so
         * an absolute copy would land on top of the matchup instead of
         * above it. It goes with the side panel in fullscreen, where the
         * picture takes the window: mpv is a native surface BELOW the page
         * and cannot be overlapped, so a button drawn over it would not be
         * there at all. Escape and mouse-back still work in that state. */}
        <BackButton className="vod-back sportstheater__back" onClick={onClose} />
        <Matchup game={game} />

        {/* Every channel of yours carrying this game. The schedule names
         * networks ("NBC", "MASN") and the matcher turns those into your
         * own channels; the card's "Live on 3 channels" is a promise that
         * lands here, and clicking one plays it. */}
        {/* The list's heading, and the way to shut it: a game with a long
          * rail pushed the other games' scores out of reach (Adam, 2026-10-02).
          * Shut, the channel playing stays, so the column still says what is
          * on. Only when there is a list to shut. */}
        {matches.length > 0 && (
          <Button
            variant="ghost"
            type="button"
            className="sportstheater__railhead h-auto w-full justify-start gap-2.5 px-0 py-1 has-[>svg]:px-0 hover:bg-transparent"
            aria-expanded={!railShut}
            aria-controls="sportstheater-rail"
            onClick={toggleRail}
          >
            <span className="sportstheater__railname">Channels</span>
            <span className="sportstheater__railcount">{matches.length}</span>
            <ChevronIcon
              className={"sportstheater__caret" + (railShut ? " sportstheater__caret--shut" : "")}
            />
          </Button>
        )}
        <nav id="sportstheater-rail" className="sportstheater__rail">
          {matches.length > 0 ? (
            railShut ? (
              matches.filter((c) => tuned?.id === c.id).map(row)
            ) : (
              <>
                {sure.map(row)}
                {/* The guesses, folded to a line. Only under something sure:
                  * with nothing sure, the guesses ARE the rail, and folding
                  * them would leave a list with nothing in it. A guess that
                  * is playing stays in sight, as the shut list keeps its
                  * playing row. */}
                {sure.length > 0 && guesses.length > 0 && (
                  <Button
                    variant="ghost"
                    type="button"
                    className="sportstheater__guesshead h-auto w-full justify-start gap-2 px-1 py-1 has-[>svg]:px-1 hover:bg-transparent"
                    aria-expanded={guessesOpen}
                    aria-controls="sportstheater-guesses"
                    onClick={() => setGuessesFor(guessesOpen ? null : game.id)}
                  >
                    <span className="sportstheater__guessname">Less Likely</span>
                    <span className="sportstheater__railcount">{guesses.length}</span>
                    <ChevronIcon
                      className={"sportstheater__caret" + (guessesOpen ? "" : " sportstheater__caret--shut")}
                    />
                  </Button>
                )}
                <div id="sportstheater-guesses" className="sportstheater__guesses">
                  {(sure.length === 0 || guessesOpen
                    ? guesses
                    : guesses.filter((c) => tuned?.id === c.id)
                  ).map(row)}
                </div>
              </>
            )
          ) : (
            <p className="sportstheater__empty">
              {/* Same three states as the card: unknown is not none. */}
              {game.channelsPending
                ? "Checking Your Channels\u2026"
                : game.broadcasts.length > 0
                  ? `On ${game.broadcasts.join(", ")}. None of your channels carry it.`
                  : "No Broadcast Listed for This Game"}
            </p>
          )}
        </nav>

        {groups.length > 0 && (
          <section className="sportstheater__scores">
            <h3 className="sportstheater__heading">
              <span className="gamepip" aria-hidden />
              Live Scores
            </h3>
            {/* The league, said once over its games instead of on every
              * line. The rows lost their own tag because it was the one
              * thing on them whose width the sport did not bound; as a
              * heading it has the whole width and can say "Premier League"
              * in full. */}
            {groups.map(([league, games]) => (
              <div className="sportstheater__group" key={league}>
                <h4 className="sportstheater__league">{league}</h4>
                {/* Leaning, and live. On the board a compact line is a
                  * finished game and answers the pointer with nothing,
                  * because there is nothing to choose. Here every one of
                  * them is a game running right now that you can switch
                  * to, so it gets the rail's lean and the rail's glare and
                  * opens on click.
                  *
                  * The lean is a wrapper rather than something inside the
                  * card: the card is shared with the board, and the board's
                  * copies should stay flat and cheap. */}
                {games.map((g) => (
                  <Lean className="scorelean" key={g.id}>
                    <CompactCard game={g} onOpen={onOpen} />
                  </Lean>
                ))}
              </div>
            ))}
          </section>
        )}
      </aside>

      {/* The hole. InvertedPlayer glues mpv to whatever box carries this
       * id and follows it every frame, so the slot needs no wiring beyond
       * existing: it is an empty slate until a channel is chosen. */}
      <div className="sportstheater__stage">
        {/* The column's edge, in the gap beside the picture and never over
          * it: the picture is a native window a page element can't cover.
          * Gone when folded or fullscreen, where there is no edge to drag. */}
        {!folded && !fullscreen && (
          <Hint label="Drag to Resize · Double-Click to Reset" side="right">
            <div
              className={
                "sportstheater__edge" + (resizing ? " sportstheater__edge--active" : "")
              }
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize channels"
              aria-valuemin={SIDE_MIN}
              aria-valuemax={SIDE_MAX}
              aria-valuenow={sideW}
              tabIndex={0}
              onPointerDown={onEdgeDown}
              onPointerMove={onEdgeMove}
              onPointerUp={onEdgeEnd}
              onPointerCancel={onEdgeEnd}
              onLostPointerCapture={onEdgeEnd}
              onKeyDown={onEdgeKey}
              onDoubleClick={() => setSideW(SIDE_DEFAULT)}
            >
              <i aria-hidden />
            </div>
          </Hint>
        )}
        <div id="player-slot" className="sportstheater__slot" />
      </div>

      {/* Headless: opens mpv into the slot above and follows the box.
       * Radius said out loud because this slot is not the hero's 12px, and
       * the rect mpv draws into and the hole cut above it both round by
       * that number. */}
      {tuned && (
        <InvertedPlayer
          url={tuned.url}
          live
          userAgent={tuned.userAgent}
          squared={fullscreen}
          radius={SLOT_RADIUS}
          ready={videoReady}
        />
      )}

      {notice &&
        createPortal(
          <div className="live-toast" role="status">
            <span className="live-toast__msg">{notice}</span>
          </div>,
          document.body,
        )}

      {/* The chrome, portaled OUT of .app-shell so the clip hole cannot cut
       * it. Always the theater frame: this panel has no mini player to
       * collapse into, which is the whole reason the hub has two modes. */}
      {isTauri() &&
        tuned &&
        chromeHost.current &&
        createPortal(
          <TheaterOverlay
            frame={fullscreen ? "fullscreen" : "theater"}
            playbackKey={tuned.url}
            vod={false}
          />,
          chromeHost.current,
        )}
    </div>
  );
}

/**
 * One channel, and how sure we are that it is the game.
 *
 * Only a guess says so on screen. A number lets a doubtful match be offered
 * honestly instead of hidden or dressed up as certain; on a sure row it said
 * nothing the order hadn't, and a bar and a colour on every row made the
 * rail read like a meter (Adam picked this from five mockups, 2026-10-02).
 */
function Rail({
  channel,
  on,
  onPlay,
  wrong,
  onWrong,
}: {
  channel: Match;
  /** This row is the one playing. */
  on: boolean;
  onPlay: (channel: Match) => void;
  /** Marked wrong for this game, from its right-click menu. */
  wrong: boolean;
  onWrong: (channel: Match) => void;
}) {
  const guess = channel.confidence < CARD_CONFIDENCE;
  return (
    // Right-click to say this is not the game (pairingLog.ts). The menu is
    // the same shadcn one the Guide's channels use.
    <ContextMenu>
    <ContextMenuTrigger asChild>
    <button
      type="button"
      className={
        "sportsrail" + (on ? " is-on" : "") + (guess ? " is-guess" : "") + (wrong ? " is-wrong" : "")
      }
      data-hint={channel.name}
      // Which row is playing was carried by a CSS class alone, so the
      // accessible name was identical playing or not. Same shape the
      // sidebar already uses on its own toggles.
      aria-pressed={on}
      onClick={() => onPlay(channel)}
    >
      <Lean className="sportsrail__tilt on-picture">
        <ChannelLogo name={channel.name} logo={channel.logo} size={34} lazy className="sportsrail__logo" />
        <span className="sportsrail__name">{channel.name}</span>
        {wrong && <span className="sportsrail__wrong">Marked Wrong</span>}
        {channel.quality && (
          <span className="sportsrail__badge">{channel.quality}</span>
        )}
        {/* Read aloud, every row still says its odds, with the words it
          * needs: "15%" of WHAT. */}
        {guess ? (
          <span className="sportsrail__odds">
            <span className="vh">chance it's this game: </span>
            {channel.confidence}%
          </span>
        ) : (
          <span className="vh">chance it's this game: {channel.confidence}%</span>
        )}
      </Lean>
    </button>
    </ContextMenuTrigger>
    <ContextMenuContent className="min-w-56">
      <ContextMenuLabel className="truncate text-xs text-muted-foreground">
        {channel.name}
      </ContextMenuLabel>
      <ContextMenuItem disabled={wrong} onSelect={() => onWrong(channel)}>
        {wrong ? "Marked Wrong for This Game" : "Wrong Channel for This Game"}
      </ContextMenuItem>
    </ContextMenuContent>
    </ContextMenu>
  );
}

/**
 * The panel's lean and glare, over anything row-shaped in it.
 *
 * One component rather than the props twice, because both users are the
 * same shape to within a few pixels: the channel row is 344x62 and the
 * score line 344x65. Tilt reads its angles as degrees and the eye reads
 * them as pixels swept at the corner, so two rows this alike must not be
 * given different numbers.
 *
 * The angles are deliberately NOT the cards' numbers. Half-width times
 * sin(3deg) is 8.9px and half-height times sin(6deg) is 3.2px, which lands
 * on the wide card's own 10.3 and 3.6. Copying its 1.5deg would have been
 * almost no movement at this size.
 *
 * The glare's radius is the pill's, and both rows are pills. It is its own
 * layer with its own clip, so a mismatch shows as a square sheen poking out
 * of a round corner.
 */
function Lean({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <Tilt
      className={className}
      tiltEnable={!REDUCED_MOTION}
      tiltMaxAngleX={6}
      tiltMaxAngleY={3}
      scale={REDUCED_MOTION ? 1 : 1.015}
      transitionSpeed={650}
      glareEnable={!REDUCED_MOTION}
      glareMaxOpacity={0.1}
      glarePosition="all"
      glareBorderRadius="100px"
    >
      {children}
    </Tilt>
  );
}
