import { Button } from "../components/ui/button";
import { useCursorGlow } from "../ui/useCursorGlow";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import {
  isValidManifestUrl,
  loadAioUrl,
  saveAioUrl,
} from "../features/settings/aiostreams";
import {
  CLOCK_TABS,
  loadClockFormat,
  saveClockFormat,
  type ClockFormat,
} from "../features/settings/clockFormat";
import {
  loadStartupTab,
  saveStartupTab,
  shownStartup,
  type StartupTab,
} from "../features/settings/startupTab";
import { currentStartupChoices } from "../features/settings/startupSources";
import {
  EMPTY_PLAYLIST_FORM,
  KIND_TABS,
  addPlaylist,
  draftFrom,
  isFormComplete,
  loadPlaylists,
  replacePlaylist,
  savePlaylists,
  type PlaylistDraft,
  type PlaylistFormState,
  type PlaylistKind,
} from "../features/settings/playlists";
import {
  probeAioStreams,
  probeVerdict,
  type ProbeStep,
} from "../features/settings/aioProbe";
import { authenticate } from "../data/xtream";
import { discoverEndpoint } from "../data/stalker";
import { httpGetText } from "../lib/http";
import { scrubbedMessage } from "../lib/errors";
import { AccentPicker } from "../features/settings/AccentPicker";
import { faceAccent, loadThemePack, packInfo, packShowing, themeAccentStore } from "../features/settings/themePack";
import { TraktSection } from "../features/settings/TraktSection";
import { MalSection } from "../features/settings/MalSection";
import { readSignIn } from "../features/aiojf/account";
import { AioCode } from "../features/aiojf/AioCode";
import { aiojfCanSource } from "../features/aiojf/client";
import { syncAiojf } from "../features/aiojf/sync";
import { APPROVE_NOTE, useAioSignIn } from "../features/aiojf/useSignIn";
import { malStatus } from "../features/mal/client";
import { traktStatus } from "../features/trakt/client";
import { Segmented } from "../ui/Segmented";
import { markOnboarded } from "./onboardingGate";
import { bootVars, markWelcomePlayed } from "./welcome";
import { BootScene, BOOT_TIMELINE_MS, type BootSceneHandle } from "./BootScene";

/**
 * First-run onboarding (Adam's mockup 2026-07-11; ONE-PIECE boot motion
 * per his Figma spec, v0.4.39): the backdrop IS frame zero of the boot
 * timeline — BootScene's oversized brand-conic sheet drifting at 65%
 * over a blur-softened black screen, under a Bayer dither field. Each
 * advance gives the sheet a quick "thinking" spin; the finale simply
 * plays the timeline forward (unwind → unblur → shrink → lockup) on
 * the same persistent nodes, then fades to the app. There is no second
 * animation and nothing ever mounts — see BootScene.tsx / boot.css.
 *
 * The source steps VERIFY, not just collect (v0.4.21): Continue runs
 * the real connection machinery (probeAioStreams for an AIOStreams
 * manifest, the same path as Settings' Connection Test, Cloudflare
 * verdicts and all; authenticate() for Xtream) while the sheet spins
 * "thinking". Success saves and auto-advances; failure shows the verdict
 * and offers "Continue anyway". Verification must never hard-wall
 * onboarding.
 *
 * AIOStreams signs in by default (plan 024): the address, then a code
 * approved on its configure page, which advances the step on its own. The
 * manifest URL is "Use a manifest URL instead", and the whole step on a
 * native build that cannot sign in.
 *
 * Steps: 0 logo · 1 sign in to AIOStreams · 2 live tv · 3 follow what you
 * watch (Trakt, MyAnimeList; skipped both ways when this build has neither
 * key) · 4 accent+clock · 5 startup tab · 6 tour · 7 Ctrl+K · 8 done
 * (go-explore-Settings nudge).
 *
 * Unlike a cold boot, the finale is NOT input-skippable (Adam's call:
 * it's the earned finale, not a wait).
 */

/** The app-reveal fade OVERLAPS the boot hold's tail — the app
 * materializing beneath the settled lockup is itself the reveal. */
const RELEASE_OVERLAP_MS = 200;
const RELEASE_FADE_MS = 450;
/** Dither + cursor glow are fully faded (830ms landing) here — unmount
 * the spent layers (removing invisible layers reveals nothing). */
const SWEEP_MS = 900;
/** Content out-transition before the step swaps: onb-out is 300ms and
 * the last staggered child starts at +90ms — swap after the full tail. */
const SWAP_MS = 400;
/** How long a verification may hold the step before it reads as hung. */
const VERIFY_TIMEOUT_MS = 12_000;
/** Success message dwell before the step auto-advances. */
const VERIFIED_DWELL_MS = 750;

/** The steps, in order (see the header). */
const STEP = {
  logo: 0,
  signIn: 1,
  tv: 2,
  follow: 3,
  look: 4,
  start: 5,
  tour: 6,
  keys: 7,
  done: 8,
} as const;
const LAST_STEP = STEP.done;

/** The tour's three lines. Each was checked against the app: the Guide's
 * right-click menu, multi-view's four-tile ceiling, Discover's genre rail
 * and search, Sports' games with the channels that carry them. */
const TOUR = [
  { name: "Multi-View", line: "Up to four channels at once. Right-click a channel in the Guide to add it." },
  { name: "Discover", line: "Search your catalogs, or browse them by genre." },
  { name: "Sports", line: "Today’s games, with the channels showing them." },
] as const;

/** The Ctrl+K step's three examples: what is typed, what it finds, and the
 * palette's own word for the kind (its groups are Channels, Films and Series,
 * and a Settings row says "Settings"). */
const KEYS_EXAMPLES = [
  { query: "espn", result: "ESPN", kind: "Channel" },
  { query: "la la land", result: "La La Land", kind: "Film" },
  { query: "subtitles", result: "Subtitle Size", kind: "Setting" },
] as const;

const idx = (i: number) => ({ "--i": String(i) }) as CSSProperties;

/** Ask password managers to leave these fields alone — provider URLs
 * and panel logins aren't web accounts, and the injected autofill
 * chrome was visually disruptive mid-flow (each vendor reads its own
 * attribute; autocomplete="off" alone is widely ignored). */
const PM_IGNORE = {
  "data-1p-ignore": "",
  "data-lpignore": "true",
  "data-bwignore": "true",
  "data-protonpass-ignore": "true",
  "data-form-type": "other",
} as const;

function raceTimeout<T>(p: Promise<T>, msg: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error(msg)), VERIFY_TIMEOUT_MS),
    ),
  ]);
}

type VerifyMsg = { ok: boolean; text: string } | null;

export function Onboarding({ onDone, onFinish }: { onDone: () => void; onFinish?: () => void }) {
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<"in" | "out">("in");
  const [finale, setFinale] = useState(false);
  /** Dither + cursor glow have fully faded — unmount them. */
  const [swept, setSwept] = useState(false);
  /** The overlay's exit fade — set once the boot lockup has settled. */
  const [leaving, setLeaving] = useState(false);
  const [vars, setVars] = useState(bootVars);
  // Once a step's entrance has played, the animations are REMOVED
  // (is-settled): password-manager extensions inject DOM when a field
  // focuses, and that style invalidation replayed the filled entrance
  // animations (Adam's repro). Settled elements have nothing to replay.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (phase !== "in") return;
    setSettled(false);
    // Past the longest entrance tail: step 0's button lands at ~2.7s,
    // every other step by ~1.4s.
    const t = window.setTimeout(() => setSettled(true), step === 0 ? 2900 : 1600);
    return () => window.clearTimeout(t);
  }, [step, phase]);

  const bootRef = useRef<BootSceneHandle>(null);
  /** The overlay root, as state so the accent picker re-renders with it.
   * Its Custom popover portals here rather than to <body>, to share the
   * overlay's counter-zoom (see AccentPicker's portalContainer). */
  const [root, setRoot] = useState<HTMLDivElement | null>(null);
  const swapTimer = useRef(0);
  const autoTimer = useRef(0);
  /** Which verification may still arm the auto-advance. Every move bumps
   * it, so a check that lands after Back (or any other move) saves what it
   * verified but leaves the step where it is: its `.then` used to arm
   * `advance` after `retreat` had cleared the timer, and the step jumped
   * forward again. A check reads it at the start and compares on landing. */
  const checkGen = useRef(0);

  useEffect(() => {
    const onResize = () => setVars(bootVars());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  /** Fixed at mount, like the rAF gate below: reduced-motion users get a
   * quick fade to the app instead of the boot phase. */
  const reducedMotion = useRef(
    window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  ).current;

  // Finish exactly once, on plain timers — nothing here waits on
  // transitionend anymore (the blur transition it guarded is gone), so
  // nothing can be swallowed. onDone rides a ref so a parent re-render
  // mid-finale can't restart the timers.
  const doneRef = useRef(false);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;
  useEffect(() => {
    if (!finale) return;
    // This launch's boot IS the one-piece finale — the cold-boot
    // overlay must not replay on relaunch.
    markWelcomePlayed();
    // The scene plays the whole boot timeline (P4 hold ends ~3200ms,
    // see boot.css's spec); the overlay fade
    // OVERLAPS its hold's tail (the app materializing beneath the
    // settled lockup is itself the reveal). Reduced motion: BootScene
    // never plays — quick fade to the app.
    if (!reducedMotion) bootRef.current?.beginFinale();
    const leaveMs = reducedMotion
      ? 100
      : BOOT_TIMELINE_MS - RELEASE_OVERLAP_MS;
    const sweep = window.setTimeout(() => setSwept(true), SWEEP_MS);
    const leave = window.setTimeout(() => setLeaving(true), leaveMs);
    const done = window.setTimeout(() => {
      if (doneRef.current) return;
      doneRef.current = true;
      onDoneRef.current();
    }, leaveMs + RELEASE_FADE_MS);
    return () => {
      window.clearTimeout(sweep);
      window.clearTimeout(leave);
      window.clearTimeout(done);
    };
  }, [finale, reducedMotion]);

  useEffect(
    () => () => {
      window.clearTimeout(swapTimer.current);
      window.clearTimeout(autoTimer.current);
    },
    [],
  );

  // The app shell behind the overlay must be unreachable: without
  // `inert`, Tab walks into the invisible header and Enter activates
  // hidden controls (review finding — opening Settings UNDER the
  // overlay). Chromium/WebView2 support inert natively.
  useEffect(() => {
    const els = document.querySelectorAll<HTMLElement>(
      ".app-shell > .header, .app-shell > .flc-title, .app-shell > .flc-pane, .app-shell > .app-main",
    );
    els.forEach((el) => el.setAttribute("inert", ""));
    return () => els.forEach((el) => el.removeAttribute("inert"));
  }, []);

  // The cursor glow lerps toward the pointer ON BOOTSCENE'S CLOCK
  // (onTick — one rAF loop, ever). Reduced-motion never runs the loop,
  // so the glow stays hidden rather than stuck at 0,0.
  // The lerp is ui/useCursorGlow.ts, which Prism's glow shares.
  const cursorRef = useRef<HTMLDivElement>(null);
  const cursorTick = useCursorGlow(cursorRef);

  const think = () => bootRef.current?.think();
  /** Verifications hold the spin the whole time they run. */
  const thinkHard = () => bootRef.current?.thinkHard();
  const thinkDone = () => bootRef.current?.thinkDone();

  // Enter advances every step — via a ref so one listener always sees
  // the current step's action. Repeat is ignored (holding Enter must
  // not blow through the whole flow), and INPUT/BUTTON targets handle
  // Enter natively (a focused swatch must pick, not pick-and-advance).
  //
  // Both keys belong to the accent picker's popover while it is open.
  // Radix closes it on Escape and marks the event handled, and that
  // Escape must not also step back. Enter on the colour square (a div
  // slider, so the tag test misses it) must not advance past it.
  const primaryRef = useRef<() => void>(() => {});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.defaultPrevented) return;
      if (e.key === "Escape") {
        retreatRef.current();
        return;
      }
      if (e.key !== "Enter") return;
      const target = e.target as HTMLElement;
      if (target.tagName === "INPUT" || target.tagName === "BUTTON") return;
      if (target.closest?.("[data-slot='popover-content']")) return;
      primaryRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // The Ctrl+K step presses its two keycaps. App's own Ctrl+K stays shut
  // while onboarding is up (App.tsx), so this only draws the press. Matched
  // by code, so a layout where K is elsewhere still works.
  const [keysDown, setKeysDown] = useState(false);
  const [keysFlash, setKeysFlash] = useState(0);
  useEffect(() => {
    if (step !== STEP.keys) return;
    const down = (e: KeyboardEvent) => {
      if (e.code !== "KeyK" || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      if (e.repeat) return;
      setKeysDown(true);
      setKeysFlash((n) => n + 1);
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === "KeyK" || e.key === "Control" || e.key === "Meta") setKeysDown(false);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      setKeysDown(false);
    };
  }, [step]);

  /** Whether this build has a Trakt or MyAnimeList app key to connect with.
   * A ref: the swap reads it 400ms after the press, long after the status
   * answered. */
  const followAny = useRef(false);
  /** The step `dir` away from `from`. The follow step is not there when the
   * build has nothing to follow with, and the start step is not there when
   * there is nothing to choose between (fewer than two places to open on),
   * in either direction. */
  const hop = (from: number, dir: 1 | -1) => {
    const next = from + dir;
    if (next === STEP.follow && !followAny.current) return next + dir;
    if (next === STEP.start && currentStartupChoices().length < 2) return next + dir;
    return next;
  };

  const advance = () => {
    // Any move ends a verified step's dwell. Left armed, it fired after
    // Enter had already moved on (its `advance` is the one from when the
    // check landed, and saw the old phase), and skipped the next step.
    window.clearTimeout(autoTimer.current);
    checkGen.current++;
    if (phase === "out" || finale) return;
    think();
    setPhase("out");
    window.clearTimeout(swapTimer.current);
    swapTimer.current = window.setTimeout(() => {
      // The start step skipped for having one place to open on: that place
      // is the answer, so save it.
      const only = currentStartupChoices();
      if (step + 1 === STEP.start && only.length === 1) saveStartupTab(only[0].key);
      setStep((s) => hop(s, 1));
      setPhase("in");
    }, SWAP_MS);
  };

  const finish = () => {
    // Same in-flight guard as advance: Skip during a swap must not arm
    // a second timer over the first (step-flash + orphaned timeout).
    window.clearTimeout(autoTimer.current);
    checkGen.current++;
    if (phase === "out" || finale) return;
    markOnboarded();
    onFinish?.();
    think();
    setPhase("out");
    window.clearTimeout(swapTimer.current);
    swapTimer.current = window.setTimeout(() => setFinale(true), SWAP_MS);
  };

  /** One step back — no "thinking" burst; that's forward energy. */
  const retreat = () => {
    window.clearTimeout(autoTimer.current);
    checkGen.current++;
    if (phase === "out" || finale || step === 0) return;
    setPhase("out");
    window.clearTimeout(swapTimer.current);
    swapTimer.current = window.setTimeout(() => {
      setStep((s) => hop(s, -1));
      setPhase("in");
    }, SWAP_MS);
  };
  const retreatRef = useRef(retreat);
  retreatRef.current = retreat;

  // --- Sign-in step (plan 024) ------------------------------------------
  // The sign-in is on offer when the native side has the commands and can
  // open sources by it (conn.ts); without that this step is the manifest step
  // below, as it was. Null until the native side has answered, which is long
  // before anyone reaches this step.
  const [canSignIn, setCanSignIn] = useState<boolean | null>(null);
  /** "Use a manifest URL instead". */
  const [useManifest, setUseManifest] = useState(false);
  const [aioAddress, setAioAddress] = useState("");
  /** Signed in before onboarding (a replay), or by this step. */
  const [signedIn, setSignedIn] = useState<{ name?: string } | null>(null);
  /** The attempt's `checkGen`, so an approval that lands after a move saves
   * the sign-in but leaves the step where it is. */
  const signGen = useRef(0);
  useEffect(() => {
    let live = true;
    void (async () => {
      const s = await readSignIn();
      const usable = s.supported && (await aiojfCanSource());
      if (!live) return;
      setCanSignIn(usable);
      if (usable && s.connected) setSignedIn({ name: s.userName });
    })();
    return () => {
      live = false;
    };
  }, []);
  const flow = useAioSignIn((s) => {
    if (!s.connected) return;
    setSignedIn({ name: s.userName });
    // The first sync runs on its own: what you watched elsewhere comes back.
    void syncAiojf();
    if (signGen.current !== checkGen.current) return;
    window.clearTimeout(autoTimer.current);
    autoTimer.current = window.setTimeout(advance, VERIFIED_DWELL_MS);
  });
  // A code under way belongs to this step: leaving it ends the attempt.
  const cancelSignIn = flow.cancel;
  useEffect(() => {
    if (step !== STEP.signIn) cancelSignIn();
  }, [step, cancelSignIn]);
  // The sheet spins while the address is checked and the code asked for.
  const signInStarting = flow.phase.at === "starting";
  useEffect(() => {
    if (!signInStarting) return;
    const boot = bootRef.current;
    boot?.thinkHard();
    return () => boot?.thinkDone();
  }, [signInStarting]);
  const signInMode = canSignIn !== false && !useManifest;
  const continueSignIn = () => {
    if (signInStarting || phase === "out" || finale) return;
    if (signedIn) {
      advance();
      return;
    }
    // Enter with the code up opens the page it is approved on.
    if (flow.phase.at === "code") {
      flow.openAio();
      return;
    }
    const address = aioAddress.trim();
    if (!address) {
      advance();
      return;
    }
    signGen.current = checkGen.current;
    void flow.start(address);
  };
  const ghostSignIn = () => {
    if (signInStarting) return;
    flow.cancel();
    advance();
  };
  const onAddressKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.repeat) continueSignIn();
  };

  // --- Streams step, the manifest way: input + REAL verification --------
  const [manifest, setManifest] = useState(loadAioUrl);
  // The invalid hint waits for a submit attempt or blur — flashing an
  // error while someone is mid-typing a URL is noise, not help.
  const [manifestTouched, setManifestTouched] = useState(false);
  const [streamsChecking, setStreamsChecking] = useState(false);
  const [streamsMsg, setStreamsMsg] = useState<VerifyMsg>(null);
  const [streamsFailed, setStreamsFailed] = useState(false);
  const manifestTrimmed = manifest.trim();
  const manifestOk =
    manifestTrimmed === "" || isValidManifestUrl(manifestTrimmed);
  const showManifestHint =
    manifestTouched && !manifestOk && streamsMsg === null;

  const continueStreams = () => {
    if (streamsChecking || phase === "out" || finale) return;
    if (!manifestOk) {
      setManifestTouched(true);
      return;
    }
    if (!manifestTrimmed) {
      advance();
      return;
    }
    setStreamsChecking(true);
    setStreamsMsg(null);
    thinkHard();
    const gen = checkGen.current;
    raceTimeout(
      probeAioStreams(manifestTrimmed),
      "Couldn’t reach the instance. It didn’t answer in time.",
    )
      .then((steps: ProbeStep[]) => {
        if (steps[0]?.ok) {
          saveAioUrl(manifestTrimmed);
          const n = /(\d+) catalog/.exec(steps[0].detail)?.[1];
          setStreamsMsg({
            ok: true,
            text: n ? `Connected. ${n} catalog${n === "1" ? "" : "s"}.` : "Connected.",
          });
          if (gen !== checkGen.current) return;
          window.clearTimeout(autoTimer.current);
          autoTimer.current = window.setTimeout(advance, VERIFIED_DWELL_MS);
        } else {
          setStreamsFailed(true);
          setStreamsMsg({
            ok: false,
            text:
              probeVerdict(steps) ??
              steps[0]?.detail ??
              "The instance rejected the connection.",
          });
        }
      })
      .catch((e: unknown) => {
        setStreamsFailed(true);
        setStreamsMsg({ ok: false, text: scrubbedMessage(e) });
      })
      .finally(() => {
        setStreamsChecking(false);
        thinkDone();
      });
  };
  const ghostStreams = () => {
    if (streamsChecking) return;
    // After a failed check, the ghost saves what they typed anyway —
    // verification must never hard-wall onboarding.
    if (streamsFailed && manifestTrimmed && manifestOk) {
      saveAioUrl(manifestTrimmed);
    }
    advance();
  };
  const onManifestKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.repeat) continueStreams();
  };

  // --- Live TV step: kind rail + per-kind REAL verification -------------
  const [tvKind, setTvKind] = useState<PlaylistKind>("xtream");
  const [tvForm, setTvForm] = useState<PlaylistFormState>(EMPTY_PLAYLIST_FORM);
  // Replay/showcase runs (existing users): their playlists are intact —
  // say so, so nobody re-enters credentials and duplicates a source.
  const [existingTvCount] = useState(() => loadPlaylists().length);
  const [tvTouched, setTvTouched] = useState(false);
  const [tvChecking, setTvChecking] = useState(false);
  const [tvMsg, setTvMsg] = useState<VerifyMsg>(null);
  const [tvFailed, setTvFailed] = useState(false);
  const setTv = (field: keyof PlaylistFormState) => (value: string) => {
    setTvForm((f) => ({ ...f, [field]: value }));
    setTvMsg(null);
    setTvFailed(false);
  };
  const switchTvKind = (k: PlaylistKind) => {
    if (tvChecking) return;
    setTvKind(k);
    setTvTouched(false);
    setTvMsg(null);
    setTvFailed(false);
  };
  const tvEmpty =
    tvKind === "xtream"
      ? !tvForm.server.trim() && !tvForm.username.trim() && !tvForm.password
      : tvKind === "m3u"
        ? !tvForm.url.trim()
        : !tvForm.portal.trim() && !tvForm.mac.trim();
  const tvComplete = isFormComplete(tvKind, tvForm);
  const showTvHint = tvTouched && !tvEmpty && !tvComplete && tvMsg === null;
  const TV_HINTS: Record<PlaylistKind, string> = {
    xtream:
      "Fill in all three: server URL (with http), username, and password. Or leave them all empty to skip.",
    m3u: "That needs a full playlist URL, starting with http(s).",
    stalker:
      "Fill in both: portal URL (with http) and the MAC address. Or leave them empty to skip.",
  };

  /** Verify with the kind's REAL client, resolving to the draft to save
   * (stalker keeps the discovered endpoint so first load skips the
   * probe, same as the Settings add-form). */
  const verifyTv = (): Promise<PlaylistDraft> => {
    const draft = draftFrom(tvKind, tvForm);
    switch (draft.kind) {
      case "xtream":
        return raceTimeout(
          authenticate({
            ...draft,
            id: "onboarding-probe",
            name: "probe",
            enabled: true,
          }),
          "Couldn’t reach the panel. It didn’t answer in time.",
        ).then(() => draft);
      case "m3u":
        return raceTimeout(
          httpGetText(draft.url),
          "Couldn’t reach the playlist. It didn’t answer in time.",
        ).then((text) => {
          if (!text.trimStart().startsWith("#EXTM3U")) {
            throw new Error("That URL didn't return an M3U playlist.");
          }
          return draft;
        });
      case "stalker":
        return raceTimeout(
          discoverEndpoint({
            ...draft,
            id: "onboarding-probe",
            name: "probe",
            enabled: true,
          }),
          "Couldn’t reach the portal. It didn’t answer in time.",
        ).then((endpoint) => ({ ...draft, endpoint }));
    }
  };
  /** The id of the playlist THIS run saved. A later save on the same run
   * (Back, then Continue again on the filled form) replaces that playlist
   * rather than adding another, which put every channel in the Guide twice.
   * Null until a save, so a replay for someone who already has playlists
   * never touches one it didn't save. */
  const savedTvId = useRef<string | null>(null);
  const saveTvDraft = (draft: PlaylistDraft) => {
    const list = loadPlaylists();
    const id = savedTvId.current;
    // Gone from storage since (nothing in onboarding removes it, but the
    // list is shared): add afresh rather than write nowhere.
    if (id && list.some((p) => p.id === id)) {
      savePlaylists(replacePlaylist(list, id, draft));
      return;
    }
    const fresh = crypto.randomUUID();
    savedTvId.current = fresh;
    savePlaylists(addPlaylist(list, draft, fresh));
  };
  const continueTv = () => {
    if (tvChecking || phase === "out" || finale) return;
    if (tvEmpty) {
      advance();
      return;
    }
    if (!tvComplete) {
      setTvTouched(true);
      return;
    }
    setTvChecking(true);
    setTvMsg(null);
    thinkHard();
    const gen = checkGen.current;
    verifyTv()
      .then((draft) => {
        saveTvDraft(draft);
        setTvMsg({ ok: true, text: "Connected. Your channels are in." });
        if (gen !== checkGen.current) return;
        window.clearTimeout(autoTimer.current);
        autoTimer.current = window.setTimeout(advance, VERIFIED_DWELL_MS);
      })
      .catch((e: unknown) => {
        setTvFailed(true);
        setTvMsg({ ok: false, text: scrubbedMessage(e) });
      })
      .finally(() => {
        setTvChecking(false);
        thinkDone();
      });
  };
  const ghostTv = () => {
    if (tvChecking) return;
    if (tvFailed && tvComplete) saveTvDraft(draftFrom(tvKind, tvForm));
    advance();
  };
  const onTvKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.repeat) continueTv();
  };

  // --- Follow step: which of Trakt and MyAnimeList this build can connect ---
  const [follow, setFollow] = useState<{ trakt: boolean; mal: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([traktStatus(), malStatus()]).then(([t, m]) => {
      if (!live) return;
      followAny.current = t.configured || m.configured;
      setFollow({ trakt: t.configured, mal: m.configured });
    });
    return () => {
      live = false;
    };
  }, []);

  // --- Clock step ---------------------------------------------------------
  const [clock, setClock] = useState<ClockFormat>(loadClockFormat);
  const pickClock = (next: ClockFormat) => {
    setClock(next);
    saveClockFormat(next);
  };

  // Replayed from Settings, the app may wear a theme (plan 035): the accent
  // picker then writes that theme's store, as Appearance's does, and a theme
  // with no accent of its own (Prism) has no picker. Read when the step shows.
  const themed = step === STEP.look && packShowing(loadThemePack()) ? packInfo(loadThemePack()) : null;
  const themedLight = document.documentElement.dataset.theme === "light";
  const themedHex = themed ? faceAccent(themed, themedLight) : null;

  // --- Startup tab step ---------------------------------------------------
  const [startup, setStartup] = useState<StartupTab>(loadStartupTab);
  // Read when the step shows: the sources are added on the steps before it.
  const startupOpts = step === STEP.start ? currentStartupChoices() : [];
  const pickStartup = (tab: StartupTab) => {
    setStartup(tab);
    saveStartupTab(tab);
  };

  primaryRef.current =
    step === STEP.logo ? advance
    : step === STEP.signIn ? (signInMode ? continueSignIn : continueStreams)
    : step === STEP.tv ? continueTv
    : step === STEP.follow || step === STEP.look || step === STEP.start || step === STEP.tour || step === STEP.keys ? advance
    : finish;

  const quick = flow.phase.at === "code" ? flow.phase.start : null;

  const content =
    step === STEP.logo ? (
      <>
        <div className="onb-lockup" style={idx(0)}>
          <span className="onb-mark">
            <span className="onb-mark__hole" />
          </span>
          <span className="onb-word">BlammyTV</span>
        </div>
        <Button variant="default" size="lg"
          type="button"
          className="onb-btn onb-btn--hero"
          style={idx(1)}
          onClick={advance}
        >
          Get Started
        </Button>
      </>
    ) : step === STEP.signIn ? (
      signInMode ? (
        signedIn ? (
          <>
            <h1 className="onb-title" style={idx(0)}>
              Sign In to AIOStreams
            </h1>
            <p className="onb-hint onb-hint--ok" role="status" style={idx(1)}>
              {signedIn.name ? `Signed in as ${signedIn.name}.` : "Signed in."}
            </p>
            <div className="onb-row" style={idx(2)}>
              <Button variant="default" size="lg" type="button" className="onb-btn" onClick={advance}>
                Continue
              </Button>
            </div>
          </>
        ) : quick ? (
          <>
            <h1 className="onb-title" style={idx(0)}>
              Sign In to AIOStreams
            </h1>
            <div style={idx(1)}>
              <AioCode
                variant="onboarding"
                code={quick.code}
                copied={flow.copied}
                onCopy={() => void flow.copyCode(quick.code)}
              />
            </div>
            <p className="onb-sub" style={idx(2)}>
              {APPROVE_NOTE}
            </p>
            <div className="onb-row" style={idx(3)}>
              <Button variant="default" size="lg" type="button" className="onb-btn" onClick={flow.openAio}>
                Open AIOStreams
              </Button>
              <Button variant="ghost" type="button" className="onb-ghost" onClick={flow.cancel}>
                Cancel
              </Button>
            </div>
          </>
        ) : (
          <>
            <h1 className="onb-title" style={idx(0)}>
              Sign In to AIOStreams
            </h1>
            <p className="onb-sub" style={idx(1)}>
              Type your AIOStreams address and approve the code it gives you. No manifest URL to
              paste. Once you're in, any app signed in to your AIOStreams picks up where you
              left off.
            </p>
            <input
              className="onb-input"
              style={idx(2)}
              type="text"
              value={aioAddress}
              onChange={(e) => setAioAddress(e.target.value)}
              onKeyDown={onAddressKey}
              placeholder="aiostreams.example.com"
              spellCheck={false}
              autoComplete="off"
              {...PM_IGNORE}
              disabled={signInStarting}
              autoFocus
            />
            {flow.phase.at === "idle" && flow.phase.note && (
              <p className="onb-hint" role="alert">
                {flow.phase.note}
              </p>
            )}
            <div className="onb-row" style={idx(3)}>
              <Button
                variant="default"
                size="lg"
                type="button"
                className="onb-btn"
                disabled={signInStarting}
                onClick={continueSignIn}
              >
                {signInStarting ? "Connecting…" : "Continue"}
              </Button>
              <Button
                variant="ghost"
                type="button"
                className="onb-ghost"
                disabled={signInStarting}
                onClick={ghostSignIn}
              >
                I’ll Do This Later
              </Button>
              <Button
                variant="ghost"
                size="sm"
                type="button"
                className="onb-link"
                disabled={signInStarting}
                onClick={() => setUseManifest(true)}
              >
                Use a Manifest URL Instead
              </Button>
            </div>
          </>
        )
      ) : (
        <>
          <h1 className="onb-title" style={idx(0)}>
            Bring Your Streams
          </h1>
          <p className="onb-sub" style={idx(1)}>
            Paste your AIOStreams manifest URL. Stream&rsquo;s movies and series
            come from it. We check it before you move on.
          </p>
          <input
            className={"onb-input" + (showManifestHint ? " is-invalid" : "")}
            style={idx(2)}
            type="text"
            value={manifest}
            onChange={(e) => {
              setManifest(e.target.value);
              setStreamsMsg(null);
              setStreamsFailed(false);
            }}
            onKeyDown={onManifestKey}
            onBlur={() => setManifestTouched(true)}
            placeholder="https://aiostreams.example.com/…/manifest.json"
            aria-invalid={showManifestHint || undefined}
            spellCheck={false}
            autoComplete="off"
            {...PM_IGNORE}
            disabled={streamsChecking}
            autoFocus
          />
          {showManifestHint && (
            <p className="onb-hint" role="alert">
              That doesn&rsquo;t look like a manifest URL. It should start
              with http(s) and end in /manifest.json.
            </p>
          )}
          {streamsMsg && (
            <p
              className={"onb-hint" + (streamsMsg.ok ? " onb-hint--ok" : "")}
              role={streamsMsg.ok ? "status" : "alert"}
            >
              {streamsMsg.text}
            </p>
          )}
          <div className="onb-row" style={idx(3)}>
            <Button variant="default" size="lg"
              type="button"
              className="onb-btn"
              disabled={!manifestOk || streamsChecking}
              onClick={continueStreams}
            >
              {streamsChecking ? "Connecting…" : "Continue"}
            </Button>
            <Button variant="ghost"
              type="button"
              className="onb-ghost"
              disabled={streamsChecking}
              onClick={ghostStreams}
            >
              {streamsFailed ? "Continue Anyway" : "I’ll Do This Later"}
            </Button>
            {canSignIn && (
              <Button
                variant="ghost"
                size="sm"
                type="button"
                className="onb-link"
                disabled={streamsChecking}
                onClick={() => setUseManifest(false)}
              >
                Sign In with an Address Instead
              </Button>
            )}
          </div>
        </>
      )
    ) : step === STEP.tv ? (
      <>
        <h1 className="onb-title" style={idx(0)}>
          Connect Live TV
        </h1>
        <p className="onb-sub" style={idx(1)}>
          Pick the type your provider gave you.
        </p>
        {existingTvCount > 0 && (
          <p className="onb-hint onb-hint--ok" style={idx(2)}>
            {existingTvCount === 1
              ? "1 playlist is"
              : `${existingTvCount} playlists are`}{" "}
            already connected.
          </p>
        )}
        <div className="onb-chips" style={idx(2)}>
          <Segmented role="tabs" label="Playlist type" options={KIND_TABS} value={tvKind} onChange={switchTvKind} />
        </div>
        <div className="onb-fields" style={idx(3)}>
          {tvKind === "xtream" ? (
            <>
              <input
                className="onb-input"
                type="text"
                value={tvForm.server}
                onChange={(e) => setTv("server")(e.target.value)}
                onKeyDown={onTvKey}
                onBlur={() => setTvTouched(true)}
                placeholder="http://panel.example.com:8080"
                spellCheck={false}
                autoComplete="off"
          {...PM_IGNORE}
                disabled={tvChecking}
                autoFocus
              />
              <div className="onb-fields__row">
                <input
                  className="onb-input"
                  type="text"
                  value={tvForm.username}
                  onChange={(e) => setTv("username")(e.target.value)}
                  onKeyDown={onTvKey}
                  onBlur={() => setTvTouched(true)}
                  placeholder="Username"
                  spellCheck={false}
                  autoComplete="off"
          {...PM_IGNORE}
                  disabled={tvChecking}
                />
                <input
                  className="onb-input"
                  type="password"
                  value={tvForm.password}
                  onChange={(e) => setTv("password")(e.target.value)}
                  onKeyDown={onTvKey}
                  onBlur={() => setTvTouched(true)}
                  placeholder="Password"
                  autoComplete="off"
          {...PM_IGNORE}
                  disabled={tvChecking}
                />
              </div>
            </>
          ) : tvKind === "m3u" ? (
            <input
              className="onb-input"
              type="text"
              value={tvForm.url}
              onChange={(e) => setTv("url")(e.target.value)}
              onKeyDown={onTvKey}
              onBlur={() => setTvTouched(true)}
              placeholder="https://example.com/playlist.m3u8"
              spellCheck={false}
              autoComplete="off"
          {...PM_IGNORE}
              disabled={tvChecking}
              autoFocus
            />
          ) : (
            <div className="onb-fields__row">
              <input
                className="onb-input"
                type="text"
                value={tvForm.portal}
                onChange={(e) => setTv("portal")(e.target.value)}
                onKeyDown={onTvKey}
                onBlur={() => setTvTouched(true)}
                placeholder="http://portal.example.com/c/"
                spellCheck={false}
                autoComplete="off"
          {...PM_IGNORE}
                disabled={tvChecking}
                autoFocus
              />
              <input
                className="onb-input"
                type="text"
                value={tvForm.mac}
                onChange={(e) => setTv("mac")(e.target.value)}
                onKeyDown={onTvKey}
                onBlur={() => setTvTouched(true)}
                placeholder="00:1A:79:12:34:56"
                spellCheck={false}
                autoComplete="off"
          {...PM_IGNORE}
                disabled={tvChecking}
              />
            </div>
          )}
        </div>
        {showTvHint && (
          <p className="onb-hint" role="alert">
            {TV_HINTS[tvKind]}
          </p>
        )}
        {tvMsg && (
          <p
            className={"onb-hint" + (tvMsg.ok ? " onb-hint--ok" : "")}
            role={tvMsg.ok ? "status" : "alert"}
          >
            {tvMsg.text}
          </p>
        )}
        <div className="onb-row" style={idx(4)}>
          <Button variant="default" size="lg"
            type="button"
            className="onb-btn"
            disabled={(!tvEmpty && !tvComplete) || tvChecking}
            onClick={continueTv}
          >
            {tvChecking ? "Connecting…" : "Continue"}
          </Button>
          <Button variant="ghost"
            type="button"
            className="onb-ghost"
            disabled={tvChecking}
            onClick={ghostTv}
          >
            {tvFailed ? "Add Anyway" : "I’ll Do This Later"}
          </Button>
        </div>
      </>
    ) : step === STEP.follow ? (
      <>
        <h1 className="onb-title" style={idx(0)}>
          Follow What You Watch
        </h1>
        <p className="onb-sub" style={idx(1)}>
          Trakt and MyAnimeList keep track of what you watch here, and bring
          back what you watched elsewhere.
        </p>
        {/* Settings' own rows (TraktSection, MalSection), not copies: the
            same sign-in flow, so what works there works here. A service this
            build has no key for is not offered. */}
        <div className="onb-accounts" style={idx(2)}>
          {follow?.trakt && <TraktSection />}
          {follow?.mal && <MalSection />}
        </div>
        <Button variant="default" size="lg"
          type="button"
          className="onb-btn"
          style={idx(3)}
          onClick={advance}
        >
          Continue
        </Button>
      </>
    ) : step === STEP.look ? (
      <>
        <h1 className="onb-title" style={idx(0)}>
          Accent and Clock
        </h1>
        {/* The accent picker is back (v0.9.97). It left in v0.9.58 because
            the Themes panel held the only picker, and a colour chosen here
            would have had no way back. Settings has had its own since
            v0.9.79, so this is the same component, not a copy.
            One grid for both rows so the labels share a column. */}
        <div className="onb-prefs" style={idx(1)}>
          {!(themed && !themed.accent) && (
            <>
              <span className="onb-chips__label">Accent</span>
              <AccentPicker
                portalContainer={root}
                store={themed ? themeAccentStore(themed.key, themedLight) : undefined}
                theme={themed && themedHex ? { name: themed.label, hex: themedHex } : undefined}
              />
            </>
          )}
          <span className="onb-chips__label">Clock</span>
          <div className="onb-chips">
            <Segmented label="Clock format" options={CLOCK_TABS} value={clock} onChange={pickClock} />
          </div>
        </div>
        <Button variant="default" size="lg"
          type="button"
          className="onb-btn"
          style={idx(2)}
          onClick={advance}
        >
          Continue
        </Button>
      </>
    ) : step === STEP.start ? (
      <>
        <h1 className="onb-title" style={idx(0)}>
          Where should we start?
        </h1>
        <div className="onb-chips" style={idx(1)}>
          <Segmented
            label="Start on"
            options={startupOpts}
            value={shownStartup(startup, startupOpts)}
            onChange={pickStartup}
          />
        </div>
        <Button variant="default" size="lg"
          type="button"
          className="onb-btn"
          style={idx(2)}
          onClick={advance}
        >
          Continue
        </Button>
      </>
    ) : step === STEP.tour ? (
      <>
        <h1 className="onb-title" style={idx(0)}>
          A Few Things to Find
        </h1>
        <ul className="onb-tour" style={idx(1)}>
          {TOUR.map((t) => (
            <li key={t.name}>
              <span className="onb-tour__name">{t.name}</span>
              <span className="onb-tour__line">{t.line}</span>
            </li>
          ))}
        </ul>
        <Button variant="default" size="lg"
          type="button"
          className="onb-btn"
          style={idx(2)}
          onClick={advance}
        >
          Continue
        </Button>
      </>
    ) : step === STEP.keys ? (
      <>
        <div className="onb-keys" style={idx(0)} aria-hidden>
          <span className={"onb-key" + (keysDown ? " is-down" : "")}>Ctrl</span>
          <span className={"onb-key" + (keysDown ? " is-down" : "")}>K</span>
          {keysFlash > 0 && <span key={keysFlash} className="onb-keys__glow" />}
        </div>
        <h1 className="onb-title" style={idx(1)}>
          Get Anywhere with Ctrl+K
        </h1>
        <p className="onb-sub" style={idx(2)}>
          Type what you want and press Enter.
        </p>
        <ul className="onb-ex" style={idx(3)} aria-hidden>
          {KEYS_EXAMPLES.map((x) => (
            <li key={x.query} className="onb-ex__row">
              <span className="onb-ex__query">{x.query}</span>
              <span className="onb-ex__arrow">&rarr;</span>
              <span className="onb-ex__result">{x.result}</span>
              <span className="onb-ex__kind">{x.kind}</span>
            </li>
          ))}
        </ul>
        <p className="onb-sr">For example, type a channel&rsquo;s name, a film or a setting.</p>
        <Button variant="default" size="lg"
          type="button"
          className="onb-btn"
          style={idx(4)}
          onClick={advance}
        >
          Continue
        </Button>
      </>
    ) : (
      <>
        <h1 className="onb-title" style={idx(0)}>
          Done
        </h1>
        {/* A nav map stood here until v0.9.98: a "Live TV" and a "Stream"
            pill, drawn from the 0.9.0 header. The header became one flat
            capsule in v0.9.1 and the map went on drawing the old one, as
            pills that looked like buttons and did nothing. The real nav is
            on screen a few seconds later, so nothing replaces it. */}
        <p className="onb-sub" style={idx(1)}>
          The rest is in Settings.
        </p>
        <Button variant="default" size="lg"
          type="button"
          className="onb-btn"
          style={idx(2)}
          onClick={finish}
        >
          Enter BlammyTV
        </Button>
      </>
    );

  return (
    <div
      ref={setRoot}
      className={
        "onb" +
        (finale ? " is-finale" : "") +
        (leaving ? " is-leaving" : "")
      }
      style={vars}
    >
      {/* THE one-piece boot scene: the steps backdrop is frame zero of
       * the boot timeline; the finale just plays it forward. Persistent
       * from first render to the app reveal — nothing ever mounts. */}
      <BootScene ref={bootRef} onTick={cursorTick} />
      {/* Steps-only garnish; fades during the landing, unmounts at the
       * sweep (both at opacity 0 by then — removal reveals nothing). */}
      {!swept && (
        <>
          <div className="onb-dither" />
          <div ref={cursorRef} className="onb-cursor-glow" aria-hidden />
        </>
      )}
      {!finale && (
        <div
          key={step}
          className={
            "onb-stage " +
            (phase === "in" ? "is-in" : "is-out") +
            (settled && phase === "in" ? " is-settled" : "")
          }
        >
          {content}
        </div>
      )}
      {!finale && step > 0 && (
        <Button variant="ghost" size="sm" type="button" className="onb-back" onClick={retreat}>
          &larr; Back
        </Button>
      )}
      {!finale && step < LAST_STEP && (
        <Button variant="ghost" size="sm" type="button" className="onb-skip" onClick={finish}>
          Skip Setup
        </Button>
      )}
    </div>
  );
}
