// Minimal libmpv binding loaded at runtime from libmpv-2.dll (the same DLL the
// Electron addon used). Runtime loading avoids build-time linking against mpv.
//
// Two instances: the in-app PLAYER (rendered into a `--wid` child window,
// see inv.rs) and the POPOUT PiP (mpv's own floating window).

use crate::about;
use crate::mpvcache;
use crate::mpvopen;
use crate::mpvprefs;
use crate::mpvsubs;
use crate::mpvvulkan;
use libloading::Library;
use std::ffi::CString;
use std::os::raw::{c_char, c_int, c_void};
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};

type Handle = *mut c_void;

type FnCreate = unsafe extern "C" fn() -> Handle;
type FnSetOptionString = unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> c_int;
type FnInitialize = unsafe extern "C" fn(Handle) -> c_int;
type FnCommand = unsafe extern "C" fn(Handle, *const *const c_char) -> c_int;
type FnCommandAsync = unsafe extern "C" fn(Handle, u64, *const *const c_char) -> c_int;
type FnSetPropertyString = unsafe extern "C" fn(Handle, *const c_char, *const c_char) -> c_int;
type FnGetPropertyString = unsafe extern "C" fn(Handle, *const c_char) -> *mut c_char;
type FnFree = unsafe extern "C" fn(*mut c_void);
type FnWaitEvent = unsafe extern "C" fn(Handle, f64) -> *mut MpvEvent;
type FnTerminateDestroy = unsafe extern "C" fn(Handle);

// Just the leading field we need (matches `struct mpv_event`).
#[repr(C)]
struct MpvEvent {
    event_id: c_int,
    _error: c_int,
    _reply_userdata: u64,
    _data: *mut c_void,
}
/// What `wait_event` returns when its time ran out with nothing to say.
const MPV_EVENT_NONE: c_int = 0;
const MPV_EVENT_SHUTDOWN: c_int = 1;
/// The file is open and its tracks are known (mpv's client.h).
const MPV_EVENT_FILE_LOADED: c_int = 8;

// Move an mpv handle into the event-watcher thread (guarded by the POPOUT mutex).
struct SendHandle(Handle);
unsafe impl Send for SendHandle {}

struct Lib {
    create: FnCreate,
    set_option_string: FnSetOptionString,
    initialize: FnInitialize,
    command: FnCommand,
    /// Only `send_async` needs it (the buffer recording, Jellyfin's
    /// subtitles), so a libmpv without it still plays.
    command_async: Option<FnCommandAsync>,
    set_property_string: FnSetPropertyString,
    get_property_string: FnGetPropertyString,
    free: FnFree,
    wait_event: FnWaitEvent,
    terminate_destroy: FnTerminateDestroy,
}
// The function pointers are plain C functions; access is serialized via the
// player Mutex.
unsafe impl Send for Lib {}
unsafe impl Sync for Lib {}

static LIB: OnceLock<Lib> = OnceLock::new();

/// Locate libmpv-2.dll: next to the exe, a bundled `resources/` dir, then the
/// OS search path (covers dev — on PATH or beside the dev exe — and the
/// packaged installer, wherever the bundler drops the resource).
fn load_libmpv() -> Result<Library, String> {
    let mut tried: Vec<String> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            for p in [dir.join("libmpv-2.dll"), dir.join("resources/libmpv-2.dll")] {
                match unsafe { Library::new(&p) } {
                    Ok(lib) => return Ok(lib),
                    Err(e) => tried.push(format!("{}: {e}", p.display())),
                }
            }
        }
    }
    unsafe { Library::new("libmpv-2.dll") }
        .map_err(|e| format!("load libmpv-2.dll: {e} (also tried: {})", tried.join("; ")))
}

/// Give libmpv's import of `vulkan-1.dll` something to resolve to. libmpv
/// cannot be loaded without it, and a Windows machine with no Vulkan loader
/// (some VMs, a basic display driver) has none, so the player never started.
///
/// Windows' own loader, found by the normal search, is kept and nothing else
/// is done: a driver's always wins. Only when there is none is ours, shipped
/// in `vulkan/` (scripts/fetch-vulkan.mjs), loaded by its FULL path, because
/// the subfolder is not on any search. Loaded under its own name, libmpv's
/// import then finds it already there. Either is kept for the process, as
/// libmpv is. If nothing loads (an empty placeholder), that is not an error
/// here: load_libmpv fails next with its own message, which names libmpv.
///
/// Once per process: lib() runs again after a failed load, and a second
/// success would be a second reference for nothing. What was chosen is in the
/// log, for a user's report, and in `VULKAN` for Settings → App → About. The
/// order is mpvvulkan.rs's, where it is tested.
fn keep_vulkan_loader() {
    static ONCE: std::sync::Once = std::sync::Once::new();
    ONCE.call_once(|| {
        if !cfg!(windows) {
            return;
        }
        let exe_dir = std::env::current_exe()
            .ok()
            .and_then(|exe| exe.parent().map(|dir| dir.to_path_buf()));
        // Which place ours was in, in words. The path is under the user's
        // profile, and the log is a file they send (mpvvulkan::place). There
        // is only a bundled loader to ask about where there is an exe folder.
        let place = |path: &std::path::Path| {
            exe_dir
                .as_deref()
                .map_or("with the app", |dir| mpvvulkan::place(dir, path))
        };
        let found = mpvvulkan::first_loaded(exe_dir.as_deref(), |from| {
            let loaded = match from {
                mpvvulkan::Loader::System => unsafe { Library::new(mpvvulkan::DLL) },
                mpvvulkan::Loader::Bundled(path) => unsafe { Library::new(path) },
            };
            match loaded {
                Ok(library) => Some(library),
                Err(e) => {
                    if let mpvvulkan::Loader::Bundled(path) = from {
                        log::warn!("[vulkan] {}: {e}", place(path));
                    }
                    None
                }
            }
        });
        match found {
            Some((from, library)) => {
                std::mem::forget(library);
                let _ = VULKAN.set(from.label());
                match &from {
                    mpvvulkan::Loader::System => log::info!("[vulkan] Windows' own loader"),
                    mpvvulkan::Loader::Bundled(path) => {
                        log::info!("[vulkan] none on this PC, using ours: {}", place(path))
                    }
                }
            }
            None => {
                let _ = VULKAN.set(mpvvulkan::NONE_FOUND);
                log::warn!("[vulkan] no loader found; libmpv will say if it needed one")
            }
        }
    });
}

/// Which loader `keep_vulkan_loader` settled on, as About words it. Set once,
/// inside its Once; unset until libmpv has been asked for (and on a platform
/// that does not look). Never a path.
static VULKAN: OnceLock<&'static str> = OnceLock::new();

/// What About says of the Vulkan loader: Windows' own, BlammyTV's, none found,
/// or that libmpv has not been loaded so nothing has been chosen yet.
pub fn vulkan_loader() -> &'static str {
    VULKAN.get().copied().unwrap_or(mpvvulkan::NOT_LOADED_YET)
}

fn lib() -> Result<&'static Lib, String> {
    if let Some(l) = LIB.get() {
        return Ok(l);
    }
    keep_vulkan_loader();
    unsafe {
        let library: &'static Library = Box::leak(Box::new(load_libmpv()?));
        let sym = |name: &[u8]| -> Result<*const c_void, String> {
            library
                .get::<*const c_void>(name)
                .map(|s| *s)
                .map_err(|e| format!("missing symbol {}: {e}", String::from_utf8_lossy(name)))
        };
        let l = Lib {
            create: std::mem::transmute::<_, FnCreate>(sym(b"mpv_create\0")?),
            set_option_string: std::mem::transmute::<_, FnSetOptionString>(
                sym(b"mpv_set_option_string\0")?,
            ),
            initialize: std::mem::transmute::<_, FnInitialize>(sym(b"mpv_initialize\0")?),
            command: std::mem::transmute::<_, FnCommand>(sym(b"mpv_command\0")?),
            command_async: library
                .get::<FnCommandAsync>(b"mpv_command_async\0")
                .ok()
                .map(|s| *s),
            set_property_string: std::mem::transmute::<_, FnSetPropertyString>(
                sym(b"mpv_set_property_string\0")?,
            ),
            get_property_string: std::mem::transmute::<_, FnGetPropertyString>(
                sym(b"mpv_get_property_string\0")?,
            ),
            free: std::mem::transmute::<_, FnFree>(sym(b"mpv_free\0")?),
            wait_event: std::mem::transmute::<_, FnWaitEvent>(sym(b"mpv_wait_event\0")?),
            terminate_destroy: std::mem::transmute::<_, FnTerminateDestroy>(
                sym(b"mpv_terminate_destroy\0")?,
            ),
        };
        let _ = LIB.set(l);
        Ok(LIB.get().unwrap())
    }
}

struct Player(Handle);
// Single instance, guarded by the Mutex below.
unsafe impl Send for Player {}

static PLAYER: Mutex<Option<Player>> = Mutex::new(None);
/// The `wid` the live PLAYER was initialized against. `wid` is an INIT-ONLY
/// mpv option, so the instance renders into that window for its whole life
/// and ensure_player has nothing to do with the argument on the reuse path.
/// Recording it turns "asked to play into a different window" from a silent
/// render-into-a-dead-window into an error — the coupling between
/// inv::CHILD and PLAYER is otherwise asserted nowhere and split across two
/// files.
static PLAYER_WID: AtomicIsize = AtomicIsize::new(0);
// The popout PiP runs as its OWN mpv instance, separate from the in-app
// PLAYER — so tearing down the in-app player (inv::close/stop) can't kill it.
static POPOUT: Mutex<Option<Player>> = Mutex::new(None);

/// The load the in-app player was last asked for: when, and which address.
/// Stamped where `loadfile` is issued (`play_wid`, `reload_live`) and put away
/// by `unload`, so it is None whenever nothing is loaded. mpv_status sends how
/// long ago (`since_load_ms`), which is how the frontend tells an idle that
/// follows a load from the stale idle of the file before it, and
/// `mpv_open_error` asks the address what it says. The pop-out is not here:
/// it has its own instance and nothing reads it.
///
/// Lock order: PLAYER, then LOADED. Nothing takes them the other way round.
static LOADED: Mutex<Option<mpvopen::Loaded>> = Mutex::new(None);

fn note_loaded(url: &str, agent: Option<&str>) {
    *LOADED.lock().unwrap() = Some(
        mpvopen::Loaded::new(url, std::time::Instant::now()).with_agent(agent.map(str::to_string)),
    );
}

fn note_unloaded() {
    *LOADED.lock().unwrap() = None;
}

/// Milliseconds since the in-app player was last asked for a file, or None
/// when nothing is loaded.
pub fn since_load_ms() -> Option<u64> {
    LOADED
        .lock()
        .unwrap()
        .as_ref()
        .map(|l| l.since_ms(std::time::Instant::now()))
}

/// The address the in-app player was last asked for. It is a credential:
/// nothing may print it or send it to the page.
pub fn loaded_url() -> Option<String> {
    LOADED.lock().unwrap().as_ref().map(|l| l.url().to_string())
}

/// The User-Agent that address was opened with, if it had one of its own. What
/// the open probe asks with, and what `reload_live` loads it with again. Not a
/// secret the way the address is, but it is the playlist's, and nothing prints
/// it or sends it to the page either.
pub fn loaded_agent() -> Option<String> {
    LOADED
        .lock()
        .unwrap()
        .as_ref()
        .and_then(|l| l.agent().map(str::to_string))
}

/// What the in-app player's `user-agent` was when mpv started, read once the
/// player exists (`ensure_player`). The one persistent mpv has one option for
/// every file, so a playlist's own agent is set before its files and the start
/// value put back before the next that has none (`apply_user_agent`).
static UA_STARTED: OnceLock<Option<String>> = OnceLock::new();
/// Whether a file's own agent is what the player's `user-agent` is now. False
/// until one is set, so an app where no playlist has an agent never writes the
/// property at all.
static UA_CHANGED: AtomicBool = AtomicBool::new(false);

/// Set the in-app player's `user-agent` for the file about to load: the
/// playlist's own, or what mpv started with if the last file had one and this
/// does not. Called right before every `loadfile` (`play_wid`) and again for a
/// reload of the same file (`reload_live`), as `reset_per_file` is: a property
/// set immediately before the load is the agent of that load, and nothing
/// carries over. The order and the rule are mpvagent.rs's.
fn apply_user_agent(wanted: Option<&str>) {
    let started = UA_STARTED.get().and_then(|s| s.as_deref());
    let changed = UA_CHANGED.load(Ordering::Relaxed);
    if let Some(v) = crate::mpvagent::before_load(wanted, started, changed) {
        set_prop("user-agent", &v);
        UA_CHANGED.store(
            wanted.is_some_and(|w| !w.trim().is_empty()),
            Ordering::Relaxed,
        );
    }
}

/// Whether the player's `http-header-fields` is a Jellyfin stream's now. False
/// until one is set, so an app that never plays a Jellyfin file never writes
/// the option at all.
static HDR_CHANGED: AtomicBool = AtomicBool::new(false);

/// The header line the server of `url` needs it opened with, if it is a
/// Jellyfin stream the page has had checked (`jf_prepare_stream`) and that
/// server turned out to want the token. Nothing for any other file.
fn header_for(url: &str) -> Option<String> {
    crate::jf_client_started()?.auth_header_for(url)
}

/// Set the in-app player's `http-header-fields` for the file about to load:
/// the Jellyfin header it needs, or empty again if the last file had one and
/// this does not, so the token is never on another file's requests. Called
/// right before every `loadfile`, with `apply_user_agent`. The rule is
/// mpvheader.rs's.
fn apply_http_header(url: &str) {
    let wanted = header_for(url);
    let changed = HDR_CHANGED.load(Ordering::Relaxed);
    if let Some(v) = crate::mpvheader::before_load(wanted.as_deref(), changed) {
        set_prop("http-header-fields", &v);
        HDR_CHANGED.store(!v.is_empty(), Ordering::Relaxed);
    }
}

/// Which load the Jellyfin subtitles being added belong to. Bumped by every
/// `play_wid` before its `loadfile` and by `unload`, so a thread still waiting
/// to add a file's subtitles, or one about to, can tell another file has come
/// and adds nothing to it. Checked under the PLAYER lock, which `loadfile` is
/// also issued under, so a subtitle is never added across a load.
static SUB_GEN: AtomicU64 = AtomicU64::new(0);

/// The `sub-add` commands for `url`, as C strings: the subtitles the page
/// listed for this Jellyfin stream (jf.rs `subtitles_for`), or none for any
/// other file. Built before any lock is taken, and a line that cannot be made
/// into C strings is left out.
fn subtitle_commands(url: &str) -> Vec<Vec<CString>> {
    let Some(j) = crate::jf_client_started() else {
        return Vec::new();
    };
    j.subtitles_for(url)
        .iter()
        .filter_map(|line| {
            mpvsubs::args(line)
                .into_iter()
                .map(|a| CString::new(a).ok())
                .collect::<Option<Vec<_>>>()
        })
        .collect()
}

/// The pop-out's `guard_cache`, on its own handle and from its own thread: the
/// disk cache is still within its limits (true), or it has just been taken
/// back to memory (false). Only called for a handle that started on disk.
unsafe fn popout_cache_ok(l: &Lib, h: Handle) -> bool {
    let name = CString::new("demuxer-cache-state").unwrap();
    let ptr = (l.get_property_string)(h, name.as_ptr());
    if ptr.is_null() {
        return true;
    }
    let state = std::ffi::CStr::from_ptr(ptr).to_string_lossy().into_owned();
    (l.free)(ptr as *mut c_void);
    let (Some(bytes), Some(dir)) = (mpvcache::file_bytes(&state), cache_dir()) else {
        return true;
    };
    if mpvcache::keep_disk(free_bytes(dir), bytes) {
        return true;
    }
    let (k, v) = (CString::new("cache-on-disk").unwrap(), CString::new("no").unwrap());
    (l.set_property_string)(h, k.as_ptr(), v.as_ptr());
    log::info!("[mpv] pop-out rewind cache left the disk at {} MiB", bytes >> 20);
    false
}

/// Run one prepared command on `h`. Whether mpv took it.
unsafe fn run_command(l: &Lib, h: Handle, words: &[CString]) -> bool {
    let mut args: Vec<*const c_char> = words.iter().map(|w| w.as_ptr()).collect();
    args.push(std::ptr::null());
    (l.command)(h, args.as_ptr()) >= 0
}

/// Send one prepared command to the in-app player without waiting for it.
/// Whether mpv took it; its answer is an event nobody reads. Those pile up,
/// and at 1000 unread mpv refuses every async command, so they are emptied
/// first. Call with PLAYER held: mpv allows one thread in `wait_event`.
unsafe fn send_async(l: &Lib, h: Handle, id: u64, words: &[CString]) -> bool {
    let Some(command_async) = l.command_async else {
        return false;
    };
    while !matches!(
        (*(l.wait_event)(h, 0.0)).event_id,
        MPV_EVENT_NONE | MPV_EVENT_SHUTDOWN
    ) {}
    let mut args: Vec<*const c_char> = words.iter().map(|w| w.as_ptr()).collect();
    args.push(std::ptr::null());
    command_async(h, id, args.as_ptr()) >= 0
}

/// Add the in-app player's Jellyfin subtitles once the file has loaded, on a
/// thread of their own. `sub-add` waits for the file to download, up to a
/// minute, so it is sent async: waiting here would hold the PLAYER lock, and
/// with it every poll and button of the player. It looks at
/// the player every `POLL_MS` (the rule is mpvsubs.rs `next_step`) and adds
/// them to the file they belong to, or to nothing. Each command is checked
/// against `SUB_GEN` under the PLAYER lock. A failure to add one is logged by
/// its index and position only, never the address.
fn add_subtitles_when_loaded(gen: u64, url: String, commands: Vec<Vec<CString>>) {
    let t0 = std::time::Instant::now();
    loop {
        let tracks = read_prop("track-list/count").and_then(|c| c.parse::<u32>().ok());
        match mpvsubs::next_step(
            read_prop("path").as_deref(),
            &url,
            tracks,
            t0.elapsed().as_millis() as u64,
            SUB_GEN.load(Ordering::SeqCst) != gen,
        ) {
            mpvsubs::Step::Stop => {
                // Still this load's: the file never showed up as loaded under
                // its own address in the time given, so there was nothing to
                // add them to. Said once, without the address.
                if SUB_GEN.load(Ordering::SeqCst) == gen {
                    log::warn!(
                        "[jellyfin] {} external subtitles not added: the file never reported as loaded",
                        commands.len()
                    );
                }
                return;
            }
            mpvsubs::Step::Wait => std::thread::sleep(std::time::Duration::from_millis(mpvsubs::POLL_MS)),
            mpvsubs::Step::Add => break,
        }
    }
    let mut added = 0;
    for (n, words) in commands.iter().enumerate() {
        let g = PLAYER.lock().unwrap();
        if SUB_GEN.load(Ordering::SeqCst) != gen {
            return;
        }
        let (Some(p), Some(l)) = (g.as_ref(), LIB.get()) else {
            return;
        };
        if unsafe { send_async(l, p.0, 0, words) } {
            added += 1;
        } else {
            log::warn!("[jellyfin] subtitle {} of {} was not added", n + 1, commands.len());
        }
    }
    log::info!("[jellyfin] {added} of {} external subtitles asked for", commands.len());
}

/// What Settings → Playback has asked of mpv that holds for every file:
/// Audio Channels and Subtitle Size. Held here, not just sent to the players
/// that exist, because the in-app player is created on first play and each
/// pop-out is a new instance: both read it as they are made (ensure_player,
/// play_popout), and `set_prefs` reaches the ones already running. Only
/// values `mpvprefs` has checked get in. The defaults are mpv's own, so a
/// frontend that never calls `mpv_prefs` leaves mpv as it was.
///
/// Lock order: PLAYER, then PREFS (ensure_player holds PLAYER while it reads
/// this). `set_prefs` therefore lets go of PREFS before it touches a player.
#[derive(Clone, Copy, PartialEq)]
struct Prefs {
    audio: &'static str,
    sub_scale: f64,
}
static PREFS: Mutex<Prefs> = Mutex::new(Prefs {
    audio: mpvprefs::DEFAULT_AUDIO,
    sub_scale: mpvprefs::DEFAULT_SUB_SCALE,
});

// ---------------------------------------------------------------------------
// Status-poll instrumentation (plan 011).
//
// mpv_status runs every 500ms as a SYNC command, which on Windows means it
// executes inside WebView2's callback — on the UI thread. Each property read
// below takes the PLAYER mutex and does an FFI round trip plus two heap
// allocations, and track_list/chapter_list issue one per FIELD per entry. The
// open question this answers with numbers instead of arithmetic: what does
// one poll actually cost, and how much of it is the static track/chapter data
// being re-read twice a second for a file whose tracks cannot change?
//
// Cost of the instrument itself: one relaxed atomic per property read and
// three Instant::elapsed per poll. It stays compiled in — the report is only
// built when asked for, and a counter that is only true in a special build is
// a counter you cannot ask a user to run.

/// Every get_property call, from anywhere. The poll's own segment timings say
/// how long; this says how many.
static PROP_READS: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Copy, Default)]
pub struct StatusPerf {
    pub calls: u64,
    pub props: u64,
    pub scalars_us: u64,
    pub tracks_us: u64,
    pub chapters_us: u64,
    pub total_us: u64,
    pub max_us: u64,
    /// Polls that took longer than one 60Hz frame. A sync command that
    /// overruns a frame on the UI thread is a dropped frame's worth of jank.
    pub over_16ms: u64,
}

static PERF: Mutex<StatusPerf> = Mutex::new(StatusPerf {
    calls: 0,
    props: 0,
    scalars_us: 0,
    tracks_us: 0,
    chapters_us: 0,
    total_us: 0,
    max_us: 0,
    over_16ms: 0,
});

/// Fold one mpv_status call into the accumulator.
pub fn perf_record(scalars_us: u64, tracks_us: u64, chapters_us: u64, total_us: u64) {
    let Ok(mut p) = PERF.lock() else { return };
    p.calls += 1;
    p.scalars_us += scalars_us;
    p.tracks_us += tracks_us;
    p.chapters_us += chapters_us;
    p.total_us += total_us;
    p.max_us = p.max_us.max(total_us);
    if total_us > 16_000 {
        p.over_16ms += 1;
    }
    p.props = PROP_READS.load(Ordering::Relaxed);
}

/// Read the accumulator; `reset` zeroes it so a report covers a known window.
pub fn perf_snapshot(reset: bool) -> StatusPerf {
    let Ok(mut p) = PERF.lock() else {
        return StatusPerf::default();
    };
    let out = *p;
    if reset {
        *p = StatusPerf::default();
        PROP_READS.store(0, Ordering::Relaxed);
    }
    out
}

/// What the in-app player was doing when Pop out was clicked.
///
/// Captured on the main thread BEFORE `inv::close()`, because after that
/// there is nothing left to ask. The popout is a second, independent mpv
/// instance, so anything not carried across here is libmpv's default: the
/// PiP opened at 100% unmuted no matter what the player it replaced was
/// doing. `both()` does push volume and mute to the popout, but only while
/// one is already open, and every host tears the chrome down as part of
/// popping out — so the only pusher there is never ran.
#[derive(Default)]
pub struct Handoff {
    /// VOD position, or None for live.
    pub start: Option<f64>,
    /// mpv's own strings, passed straight back as options.
    pub volume: Option<String>,
    pub mute: Option<String>,
    /// The subtitle track on screen, or "no". Same URL, same track ids, so
    /// the PiP shows what the player showed: a live channel opens with
    /// subtitles off (reset_per_file), and popping it out must not bring
    /// mpv's own pick back.
    pub sid: Option<String>,
    /// The audio track on screen (audit NA2), the way `sid` is: a Japanese
    /// track picked in the player came back as mpv's own pick in the PiP.
    /// Only a real track id (see `track_id`).
    pub aid: Option<String>,
    /// The playback speed, mpv's own string (audit NA2): 1.5x came back at
    /// 1x. Only a sane multiplier (see `speed_factor`).
    pub speed: Option<String>,
}

/// An `aid` worth carrying: a track id, digits. `aid` also reads "no" (no
/// track chosen) and "auto", and handing the PiP "no" because a read raced
/// the tracks would open it silent. Anything else is left to mpv's own pick.
/// An id is only good for the same URL, which is what a pop out opens (the
/// same reasoning as `sid`).
fn track_id(v: Option<String>) -> Option<String> {
    v.filter(|a| !a.is_empty() && a.bytes().all(|b| b.is_ascii_digit()))
}

/// A `speed` worth carrying: a number mpv accepts (0.01 to 100), not NaN or
/// a word. Anything else leaves the PiP at 1x.
fn speed_factor(v: Option<String>) -> Option<String> {
    v.filter(|s| s.parse::<f64>().is_ok_and(|n| (0.01..=100.0).contains(&n)))
}

impl Handoff {
    /// `live` is the app's own meta, not a guess from mpv. None = the caller
    /// did not say (an older frontend), which falls back to the heuristic.
    pub fn capture(live: Option<bool>) -> Self {
        // WHO SAYS IT IS LIVE. `start` was once set from time-pos alone,
        // under a comment claiming the value would be 0 for live; nothing
        // made that true, so a channel watched for ten minutes handed mpv
        // `start=600` and the PiP opened black or ten minutes behind.
        //
        // The first fix used `duration` as the live/VOD test, on the belief
        // that a live feed has none. Measured on a real IPTV channel, that is
        // false: the provider reports `duration = 24.745` on live, which is
        // really the length of the buffered window (`cache-end` read 24.726
        // in the same breath). So the caller states it now, and the duration
        // heuristic survives only as the fallback for a frontend too old to.
        let vod = match live {
            Some(l) => !l,
            None => {
                get_property("duration")
                    .and_then(|s| s.parse::<f64>().ok())
                    .unwrap_or(0.0)
                    > 0.0
            }
        };
        Self {
            start: if vod {
                get_property("time-pos").and_then(|s| s.parse::<f64>().ok())
            } else {
                None
            },
            volume: get_property("volume"),
            mute: get_property("mute"),
            sid: get_property("sid"),
            aid: track_id(get_property("aid")),
            speed: speed_factor(get_property("speed")),
        }
    }
}


/// Play in mpv's own floating window (PiP): on-top, separate instance. Its
/// size and corner are Settings → Playback's (`mpvprefs`); a frontend that
/// sends neither gets half the screen, centred, as it always did. The
/// playlist's own User-Agent, if it has one, is an option of this instance,
/// which is made for the one stream and dies with it: nothing to put back.
pub fn play_popout(
    url: &str,
    hand: Handoff,
    size: Option<&str>,
    corner: Option<&str>,
    user_agent: Option<&str>,
    // Whether this is a live stream, per the app's own meta (popout_open's
    // flag). A live one gets the same disk cache as in the window.
    live: Option<bool>,
) -> Result<(), String> {
    let l = lib()?;
    // Before mpv exists (plan 016 N4, F7): a URL with a null byte used to
    // fail here after mpv_create and mpv_initialize, and the early return
    // leaked an initialized instance, window and threads included.
    let curl = CString::new(url).map_err(|_| "url has a null byte")?;
    // A Jellyfin file's external subtitles, added by the watcher below when
    // the file has loaded (it is the one thread that may command this handle
    // from there on).
    let subs = subtitle_commands(url);
    stop_popout();
    unsafe {
        let h = (l.create)();
        if h.is_null() {
            return Err("mpv_create failed".into());
        }
        let set = |k: &str, v: &str| {
            let (ck, cv) = (CString::new(k).unwrap(), CString::new(v).unwrap());
            (l.set_option_string)(h, ck.as_ptr(), cv.as_ptr());
        };
        // "immediate": the PiP window appears BEFORE the stream opens —
        // debrid URLs can take seconds to probe, and "yes" kept the window
        // invisible until first frame (read as a 5-10s dead click).
        set("force-window", "immediate");
        // Float above the app at a sensible size, else it opens behind BlammyTV.
        set("ontop", "yes");
        // `autofit` sizes it without changing the picture's shape. `geometry`
        // here is a position alone: mpv works the size out first and then
        // puts the window there, against the monitor's work area, so a corner
        // sits above the taskbar. No corner is no geometry, which centres it.
        set("autofit", mpvprefs::popout_autofit(size));
        if let Some(g) = mpvprefs::popout_geometry(corner) {
            set("geometry", g);
        }
        // Borderless — a clean PiP, no Windows title bar (still drag/resizable).
        set("border", "no");
        set("hwdec", "auto-safe");
        if let Some(ua) = user_agent {
            set("user-agent", ua);
        }
        // A Jellyfin stream that needs the token gets it as a header of this
        // instance, which is made for the one stream and dies with it.
        if let Some(h) = header_for(url).filter(|h| crate::mpvheader::clean(h)) {
            set("http-header-fields", &h);
        }
        // Audio Channels and Subtitle Size, as the main player has them
        // (ensure_player). Left at Automatic, 5.1 reaches a surround device.
        let prefs = *PREFS.lock().unwrap();
        set("audio-channels", prefs.audio);
        set("sub-scale", &prefs.sub_scale.to_string());
        set("title", "BlammyTV — Popout");
        // On by default: a dead link would be handed, login and all, to a
        // yt-dlp the PC has, which asks the provider again.
        set("ytdl", "no");
        // A live stream is cached on disk here too, so a pause in the
        // pop-out can last hours. It is its own instance, so nothing from the
        // window's player carries over: all of it is said here. A film keeps
        // libmpv's own, as it always did. Under 2GB free, the same as the
        // window: memory.
        let disk_dir = cache_dir()
            .filter(|d| live == Some(true) && mpvcache::keep_disk(free_bytes(d), 0))
            .and_then(|d| d.to_str());
        let disk = disk_dir.is_some();
        if let Some(dir) = disk_dir {
            set("demuxer-cache-dir", dir);
            for (k, v) in mpvcache::options(true) {
                set(k, &v);
            }
        }
        set("osc", "yes");
        // KEYS, not just the OSC bar. `osc` is a Lua script, so if it does
        // not load there is no control of any kind on this window — and
        // libmpv defaults BOTH of these to no, so mpv's own keybinds were
        // dead here even though its bar was asked for. With them, 9 and 0
        // move the volume, m mutes, space pauses, arrows seek, f goes
        // fullscreen: the popout stops being a window you can only watch.
        set("input-default-bindings", "yes");
        set("input-vo-keyboard", "yes");
        set("terminal", "no");
        // The in-app player's audio state. Without these the PiP is a fresh
        // instance at libmpv's defaults, so muting a channel and popping it
        // out gave you the channel back at full volume.
        if let Some(v) = &hand.volume {
            set("volume", v);
        }
        if let Some(m) = &hand.mute {
            set("mute", m);
        }
        if let Some(s) = &hand.sid {
            set("sid", s);
        }
        if let Some(a) = &hand.aid {
            set("aid", a);
        }
        if let Some(s) = &hand.speed {
            set("speed", s);
        }
        // Resume where the in-app player was. VOD only — see Handoff::capture.
        if let Some(s) = hand.start.filter(|s| *s > 0.0) {
            set("start", &s.to_string());
        }
        if (l.initialize)(h) < 0 {
            (l.terminate_destroy)(h);
            return Err("mpv_initialize failed".into());
        }
        let load = CString::new("loadfile").unwrap();
        let args = [load.as_ptr(), curl.as_ptr(), std::ptr::null()];
        if (l.command)(h, args.as_ptr()) < 0 {
            (l.terminate_destroy)(h);
            return Err("loadfile failed".into());
        }
        *POPOUT.lock().unwrap() = Some(Player(h));
        // A change from Settings that came in while this instance was opening
        // found no pop-out to reach, because `set_prefs` looks in POPOUT and
        // it is filled just now. Give it what it missed. The handle is still
        // ours to use: only the watcher below destroys it.
        let now = *PREFS.lock().unwrap();
        let put = |k: &str, v: &str| {
            let (ck, cv) = (CString::new(k).unwrap(), CString::new(v).unwrap());
            (l.set_property_string)(h, ck.as_ptr(), cv.as_ptr());
        };
        if now.audio != prefs.audio {
            put("audio-channels", now.audio);
        }
        if now.sub_scale != prefs.sub_scale {
            put("sub-scale", &now.sub_scale.to_string());
        }

        // Watch the popout's events: when its window is closed (✕ / taskbar / q),
        // mpv emits SHUTDOWN — we must terminate it, else it hangs in-process and
        // a force-close takes the whole app down.
        let sh = SendHandle(h);
        std::thread::spawn(move || {
            let sh = sh; // capture the whole (Send) wrapper, not the raw ptr field
            let h = sh.0;
            let l = match LIB.get() {
                Some(l) => l,
                None => return,
            };
            let mut subs = Some(subs);
            let mut on_disk = disk;
            loop {
                // A wait with an end, only to look at the disk cache now and
                // then (the pop-out has no page polling it). A close still
                // wakes it at once: `quit` queues SHUTDOWN.
                let ev = (l.wait_event)(h, if on_disk { 10.0 } else { -1.0 });
                if ev.is_null() {
                    continue;
                }
                match (*ev).event_id {
                    MPV_EVENT_SHUTDOWN => break,
                    MPV_EVENT_NONE => {
                        if on_disk && !popout_cache_ok(l, h) {
                            on_disk = false;
                        }
                    }
                    // The file is open: add its Jellyfin subtitles, once.
                    // Here, on the handle's only event thread, so it cannot
                    // be commanded after it is destroyed below.
                    MPV_EVENT_FILE_LOADED => {
                        if let Some(commands) = subs.take().filter(|c| !c.is_empty()) {
                            let added = commands.iter().filter(|w| run_command(l, h, w)).count();
                            log::info!("[jellyfin] pop-out: {added} of {} external subtitles added", commands.len());
                        }
                    }
                    _ => {}
                }
            }
            // This thread is the handle's SOLE destroyer: terminate_destroy
            // concurrent with wait_event on the same handle is forbidden by
            // libmpv, so stop_popout() sends `quit` and lets us tear down
            // after SHUTDOWN. POPOUT ownership only decides whether the
            // close was user-driven (✕/taskbar/q → emit, so React reclaims)
            // or programmatic (already taken → stay silent; the button
            // drives the reclaim itself).
            let mut g = POPOUT.lock().unwrap();
            let ours = g.as_ref().map(|p| p.0 as usize) == Some(h as usize);
            if ours {
                g.take();
            }
            drop(g);
            let pos = if ours {
                // Best-effort final position BEFORE destroy — post-SHUTDOWN
                // reads are contract-legal; a quitting core may return
                // nothing, and 0.0 tells the frontend "no reading".
                let name = CString::new("time-pos").unwrap();
                let ptr = (l.get_property_string)(h, name.as_ptr());
                if ptr.is_null() {
                    0.0
                } else {
                    let s = std::ffi::CStr::from_ptr(ptr)
                        .to_string_lossy()
                        .into_owned();
                    (l.free)(ptr as *mut c_void);
                    s.parse::<f64>().unwrap_or(0.0)
                }
            } else {
                0.0
            };
            (l.terminate_destroy)(h);
            if ours {
                crate::emit_ui_pos("popout-closed", pos);
            }
        });
    }
    Ok(())
}

pub fn stop_popout() {
    // Programmatic close (Bring It Back / a new play while popped): take
    // the handle out of POPOUT so the watcher stays silent, then ask mpv
    // to QUIT — the watcher, the sole wait_event-er, performs the destroy
    // on SHUTDOWN. Destroying here raced its blocked wait_event on the
    // same handle (forbidden by libmpv) on every Bring It Back.
    //
    // THE GUARD IS HELD ACROSS THE QUIT, and that is the whole point of the
    // binding. Taking the handle out and releasing the lock first left a
    // window where the watcher — which can reach SHUTDOWN on its own, from
    // a ✕ or a `q` — locked POPOUT, saw None, decided the close was not
    // ours, and ran terminate_destroy on the very handle being commanded
    // here. Microseconds wide, but play_wid calls this on EVERY in-app
    // tune, so closing the PiP and clicking a channel together is enough.
    //
    // Holding it makes the watcher block until `quit` has returned. No
    // deadlock: quit only queues the shutdown, it does not wait for the
    // watcher, and the watcher takes this same lock only after wait_event
    // has already returned.
    let mut g = POPOUT.lock().unwrap();
    let taken = g.take();
    if let (Some(p), Some(l)) = (taken, LIB.get()) {
        unsafe {
            let cmd = CString::new("quit").unwrap();
            let args = [cmd.as_ptr(), std::ptr::null()];
            (l.command)(p.0, args.as_ptr());
        }
    }
    drop(g);
}

/// Render into an existing child window (`--wid`) instead of mpv's own —
/// the in-app player: native video in a child HWND at the bottom of the
/// z-order (inv.rs), under the transparent UI webview.
///
/// Create the in-app player ONCE, bound to `wid`, and keep it for the life of
/// the process (plan 012 phase 1).
///
/// `wid` is an INIT-ONLY option: a handle renders into the window it was
/// initialized against and cannot be repointed. That is why the child window
/// became permanent too (inv.rs) — the two lifetimes are married.
///
/// Before this, every tune destroyed the instance and built a new one, which
/// cost a full `terminate_destroy` (blocking until the demuxer and network
/// threads unwound) plus create plus initialize, synchronously, on the UI
/// thread, before `loadfile` was even queued. Stremio's shell — same stack,
/// WebView2 + mpv + Rust — creates its handle once and issues `loadfile` per
/// video; see plans/012-player-events.md.
///
/// A no-op once the player exists, so it is cheap to call on every play.
fn ensure_player(wid: isize) -> Result<(), String> {
    // lib() does not touch PLAYER, but resolve it before locking anyway so
    // the guard is held across as little as possible.
    let l = lib()?;
    let mut g = PLAYER.lock().unwrap();
    if g.is_some() {
        let bound = PLAYER_WID.load(Ordering::Relaxed);
        if bound != wid {
            return Err(format!(
                "player is bound to window {bound}, cannot re-target to {wid}"
            ));
        }
        return Ok(());
    }
    let t0 = std::time::Instant::now();
    unsafe {
        let h = (l.create)();
        if h.is_null() {
            return Err("mpv_create failed".into());
        }
        let set = |k: &str, v: &str| {
            let (ck, cv) = (CString::new(k).unwrap(), CString::new(v).unwrap());
            (l.set_option_string)(h, ck.as_ptr(), cv.as_ptr());
        };
        set("wid", &wid.to_string());
        set("hwdec", "auto-safe");
        // Audio Channels and Subtitle Size, as Settings has them (set_prefs).
        // Unchanged, these are mpv's own defaults.
        let prefs = *PREFS.lock().unwrap();
        set("audio-channels", prefs.audio);
        set("sub-scale", &prefs.sub_scale.to_string());
        // NOTE: the theater/fullscreen brightness difference is NOT mpv — its
        // output is byte-identical SDR (R8G8B8A8_UNORM, sRGB) in both states
        // (verified via diagnostics). It's a Windows presentation quirk (DWM
        // composition windowed vs independent-flip/overlay fullscreen). The real
        // fix is rendering mpv into a DComp composition swapchain (render API).
        //
        // `audio-channels` is Settings' Audio Channels, set above, and
        // Automatic is mpv's default, auto-safe: it opens the device at the
        // layout Windows has it set to. 5.1 or 7.1 for speakers or Windows
        // Sonic, so a 5.1 source plays as 5.1; stereo for headphones, which
        // mpv downmixes to. This used to force "stereo", with no reason
        // recorded, and every surround source was downmixed for everyone
        // (v0.11.21); Stereo is the way back for a receiver that misbehaves.
        // The stats overlay's Channels row shows what reached the device.
        //
        // The app's name in Windows' sound settings. mpv hands its window
        // title to its audio session (AOCONTROL_UPDATE_STREAM_TITLE), and the
        // default title is the stream's name plus " - mpv": Adam's read
        // "107885.ts - mpv", and multi-view's sound (mvaudio_out.rs, the same
        // process) sat under it. The window is embedded (wid), so the title
        // shows nowhere else. "Player" keeps it apart from the other
        // "BlammyTV" entry Windows lists.
        set("title", "BlammyTV Player");
        set("ytdl", "no"); // see play_popout
        set("terminal", "no");
        // THE BACK BUFFER, which is what makes a short back-seek instant or
        // a fresh HTTP range request against the user's debrid account.
        //
        // libmpv's defaults are 150MiB forward / 50MiB back, and those are
        // sizes, not durations, so what they buy collapses as the bitrate
        // rises. At a 4K remux's ~60 Mbit/s (7.5 MB/s) the default back
        // buffer is about SIX SECONDS: pressing Back 10s re-downloads. A
        // 5 Mbit/s WEB-DL gets about 84s from the same 50MiB and never
        // noticed. That is the whole "why does Stremio feel instant" gap on
        // big files, and it is structural there rather than clever: Stremio
        // plays off a local file its own server already wrote to disk.
        //
        // 512/256 puts a 4K remux at roughly 68s forward and 34s back, and
        // a 1080p WEB-DL comfortably past ten minutes either way.
        //
        // THE RAM COST IS 768MiB, AND ON LIVE THAT IS THE RESTING STATE, not
        // a worst case. `demuxer-donate-buffer` defaults to yes, and
        // `prune_old_packets` lets the back buffer grow into whatever the
        // forward buffer is not using: `max_avail = max_bytes_bw + (max_bytes
        // - fw_bytes)`. At the live edge `fw_bytes` is near zero by
        // definition, because the provider only has "now" — so the back
        // buffer is allowed all 512MiB of the forward allowance on top of its
        // own 256MiB. Under the stock 150/50 the same expression gave 200MiB.
        // A live channel left running reaches 768MiB on its own with no user
        // action, and nothing ever shrinks it because live never ends.
        // Measured at ~1GB RSS on a real machine and accepted; recorded here
        // so the next person changing these numbers knows what they mean. NOT set with data from a real 4K stream behind it, so it is
        // deliberately a pair of numbers rather than a scheme — both are
        // runtime-updatable, so `mpvSet("demuxer-max-back-bytes", …)` can
        // A/B them on a live stream with no rebuild, and `playerDiag()`
        // reads demuxer-cache-time back.
        //
        // `cache-on-disk=yes` is the true Stremio equivalent and makes the
        // cache effectively unbounded, but it writes every byte streamed to
        // a temp file, so a 60GB remux costs 60GB of disk. It was turned
        // down for that reason, and still is for VOD. LIVE takes it (plan
        // 029, phase 1): a channel's disk cache is bounded by mpvcache.rs,
        // and is what lets a pause or a rewind last for hours. These are the
        // in-memory numbers; `reset_per_file` sets the four options for each
        // file, so a live channel's do not carry over to a film. The folder
        // is the app's own, emptied once (`cache_dir`).
        for (k, v) in mpvcache::options(false) {
            set(k, &v);
        }
        if let Some(dir) = cache_dir().and_then(|d| d.to_str()) {
            set("demuxer-cache-dir", dir);
        }
        // Explicit, not load-bearing: libmpv already defaults idle=yes, so
        // this documents the requirement rather than creating it. The
        // requirement is real — without idle, a `stop` or a file reaching its
        // end shuts the core down and the next loadfile has nothing to load
        // into, which would make the persistent instance a one-shot player.
        set("idle", "yes");
        // KEEP THE VO ALIVE BETWEEN FILES, painting black.
        //
        // This is what replaces the old "destroy the window and make a fresh
        // SS_BLACKRECT STATIC" trick. With a persistent window, the moment
        // between unloading one stream and the next one's first frame has to
        // be filled by SOMETHING: the top-level window is transparent and the
        // frontend holds a clip hole open while tuning, so an unpainted child
        // is a hole straight through to the desktop — which is exactly what a
        // channel switch flashed. mpv's own idle window is black, so letting
        // it keep the VO is both the fix and the idiomatic answer.
        set("force-window", "yes");
        if (l.initialize)(h) < 0 {
            (l.terminate_destroy)(h);
            return Err("mpv_initialize failed".into());
        }
        *g = Some(Player(h));
        PLAYER_WID.store(wid, Ordering::Relaxed);
    }
    // DROP THE GUARD before reading a property: get_property takes the same
    // PLAYER lock, so asking while still holding it deadlocks.
    drop(g);
    // What mpv sends as its User-Agent before anyone has said, to put back
    // after a playlist's own (`apply_user_agent`). Read before the first file
    // loads, so nothing has changed it.
    let _ = UA_STARTED.set(get_property("user-agent"));
    // Which libmpv did the loader actually find? Once per PROCESS now. It
    // used to print from inv::open, whose "once per open" was true only
    // while every open built a new instance — after v0.8.168 that fired on
    // every channel switch to report a value that can no longer change.
    if let Some(v) = get_property("mpv-version") {
        log::info!("[mpv] {v}");
    }
    // Once per process now, not once per tune.
    log::info!("[mpv-timing] create+init {}ms (once)", t0.elapsed().as_millis());
    Ok(())
}

/// Where a live channel's disk cache goes: a folder of our own under the app's
/// local data folder, made and emptied of crash leftovers the first time it is
/// asked for (before any player exists, so nothing in it is in use). None when
/// the app's folders cannot be found or the folder cannot be made, which is a
/// live channel on the in-memory cache, as before.
fn cache_dir() -> Option<&'static std::path::Path> {
    static DIR: OnceLock<Option<std::path::PathBuf>> = OnceLock::new();
    DIR.get_or_init(|| {
        use tauri::Manager;
        let base = crate::APP.get()?.path().app_local_data_dir().ok()?;
        let dir = mpvcache::dir_under(&base);
        // mpv is handed the path as text.
        dir.to_str()?;
        // Counts only: the path has the user's name in it, and the log is a
        // file a person sends.
        match mpvcache::prepare(&dir) {
            Ok(0) => {}
            Ok(n) => log::info!("[mpv] removed {n} rewind cache file(s) left by the last run"),
            Err(e) => {
                log::warn!("[mpv] no rewind cache folder ({}); live stays in memory", e.kind());
                return None;
            }
        }
        Some(dir)
    })
    .as_deref()
}

/// Free bytes on the volume `dir` is on, for this user (quotas count). None
/// when Windows will not say.
#[cfg(windows)]
fn free_bytes(dir: &std::path::Path) -> Option<u64> {
    use std::os::windows::ffi::OsStrExt;
    use windows::core::PCWSTR;
    use windows::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let wide: Vec<u16> = dir.as_os_str().encode_wide().chain(Some(0)).collect();
    let mut free = 0u64;
    unsafe { GetDiskFreeSpaceExW(PCWSTR(wide.as_ptr()), Some(&mut free), None, None) }.ok()?;
    Some(free)
}

/// Not Windows: the app does not run there, and "unknown" is the safe answer.
#[cfg(not(windows))]
fn free_bytes(_dir: &std::path::Path) -> Option<u64> {
    None
}

/// Whether the in-app player's file is on the disk cache right now. Set when
/// the options go out for a file, cleared when `guard_cache` takes it back to
/// memory, so the guard is a no-op for every file that never had one.
static ON_DISK: AtomicBool = AtomicBool::new(false);

/// Send the cache options for the file about to load, on or off disk. `live`
/// is the app's own word (None, a frontend that did not say, is not live).
/// Reads the free space now: a file that starts with under 2GB free never goes
/// on disk. Used by `reset_per_file` and `reload_live`.
fn apply_cache(live: bool) {
    let disk = live && cache_dir().is_some_and(|d| mpvcache::keep_disk(free_bytes(d), 0));
    for (k, v) in mpvcache::options(disk) {
        set_prop(k, &v);
    }
    ON_DISK.store(disk, Ordering::Relaxed);
}

/// Take a live file off the disk cache once it has grown to the cap or the
/// disk is nearly full. mpv cannot be told a size limit (its cache file is
/// append-only), so this is the only brake: `cache-on-disk=no` at runtime
/// stops the file growing and the rest of the stream is kept in memory, with
/// the window intact and shrinking to the memory limit as it is pruned. Called
/// from the status poll with the `demuxer-cache-state` it already read.
pub fn guard_cache(state: Option<&str>) {
    if !ON_DISK.load(Ordering::Relaxed) {
        return;
    }
    // Not for a few seconds after a load: until the old file has gone, the
    // state is its, and its size is not this file's.
    if !since_load_ms().is_some_and(|ms| ms >= 3000) {
        return;
    }
    let (Some(bytes), Some(dir)) = (state.and_then(mpvcache::file_bytes), cache_dir()) else {
        return;
    };
    if mpvcache::keep_disk(free_bytes(dir), bytes) {
        return;
    }
    ON_DISK.store(false, Ordering::Relaxed);
    set_prop("cache-on-disk", "no");
    log::info!("[mpv] rewind cache left the disk at {} MiB", bytes >> 20);
}

/// Per-FILE state, reset on every load.
///
/// A fresh instance used to reset these for free, and the frontend leans on
/// it — TheaterOverlay: "a fresh mpv instance per stream means the real rate
/// resets to 1 on every switch". With one persistent instance nothing resets
/// itself, so a 1.5x VOD would hand 1.5x to the next live channel, and the
/// previous file's track choice would leak into a file that has different
/// tracks. Reproduce the old defaults explicitly; the frontend re-applies
/// remembered preferences afterwards, exactly as it did before.
fn reset_per_file(start: Option<f64>, live: Option<bool>) {
    // SHADERS TOO. glsl-shaders/glsl-shader-opts are set at runtime by
    // mpv_frost/mpv_blur for the Settings glass and are neither init options
    // nor cleared by anything else — a fresh instance per stream used to drop
    // them for free, so a persistent one carries the last frost chain into
    // the next stream. Restoring the old default here is the whole job of
    // this function.
    set_prop("glsl-shaders", "");
    set_prop("glsl-shader-opts", "");
    // PAUSE FIRST, and never remove it. mpv reports core-idle="yes" while
    // paused, and mpv_status reads core-idle to decide whether the first
    // frame has landed — so an instance that is still paused from the last
    // file can never report `presenting`, the clip hole stays shut, loading
    // never clears, and the tune watchdog declares a perfectly healthy
    // stream dead. On VOD it then burns the auto-failover stepping through
    // every remaining source, which is exactly what "no VOD loads, it just
    // buffers until the error" looked like. TheaterOverlay's togglePlay
    // carries the same warning for the same reason.
    //
    // A fresh instance per stream reset this for free. Nothing does now.
    set_prop("pause", "no");
    set_prop("speed", "1");
    set_prop("aid", "auto");
    // SUBTITLES OFF ON LIVE (Adam, v0.10.77). mpv's `auto` takes a track the
    // stream flags as default, and IPTV channels carry DVB subtitles and
    // captions flagged that way, so channels opened with text on the
    // picture. Off before the file opens, rather than turned off after the
    // first poll, so nothing flashes up. The subtitle menu still turns them
    // on; the next channel starts off again. VOD keeps `auto`, and its
    // remembered language is applied on top (TheaterOverlay).
    set_prop("sid", if live == Some(true) { "no" } else { "auto" });
    // RESUME POINT, applied by mpv as it opens the file rather than as a
    // seek after it opened.
    //
    // The frontend used to do this itself: wait for the first presented
    // frame, then seek. Which meant mpv reached the network, filled the
    // cache from byte zero, decoded, presented 0:00 — and only then got an
    // exact seek to 45:00 that threw all of it away and issued a fresh
    // range request. You watched the opening scene, then a stall, then your
    // resume point. The popout has always done it right (see Handoff), the
    // in-app player just never got the same treatment.
    //
    // Set as a PROPERTY, not as a `loadfile` per-file option, on purpose:
    // mpv 0.38 inserted an insertion-index argument into loadfile and broke
    // every existing use of its options argument, so the command form needs
    // to know which libmpv it is talking to. scripts/deps.json pins the
    // build now, but a re-pin can cross a version like that, and "probably
    // new enough" is not a thing to build a resume feature on.
    //
    // Stated on EVERY load, never left to a separate clear: this runs
    // immediately before each loadfile, so `none` (mpv's own REL_TIME_NONE,
    // verified in m_option.c's parse_rel_time) is what a stream with no
    // resume point explicitly gets. Nothing can leak into the next file.
    // FILTERED, matching play_popout. A negative value is not rejected by
    // mpv, it is REINTERPRETED: a leading `-` parses as a relative time and
    // resolves to that many seconds before the END of the file, so `start=-30`
    // silently plays the last thirty seconds. The frontend happens to send
    // null for anything <= 0 today, but the guard belongs in the layer that
    // owns the invariant, not in the one that can be hot-swapped under it.
    set_prop(
        "start",
        &start
            .filter(|s| *s > 0.0 && s.is_finite())
            .map_or_else(|| "none".to_string(), |s| s.to_string()),
    );
    // THE CACHE, per kind of file. A live channel goes on the disk cache, so a
    // pause or a rewind can last hours; a film keeps the in-memory one. Set
    // before every load for the same reason as everything above: the last
    // file's must not carry to this one. (The outgoing file is still open for
    // a moment, so a film's demuxer may make its cache file just before it is
    // closed again. mpv deletes it with the file.)
    apply_cache(live == Some(true));
}

/// Start `url` in the in-app player, creating the player on first use.
pub fn play_wid(
    url: &str,
    wid: isize,
    start: Option<f64>,
    live: Option<bool>,
    user_agent: Option<&str>,
) -> Result<(), String> {
    let t0 = std::time::Instant::now();
    ensure_player(wid)?;
    // One provider connection at a time is the app-wide invariant, and it was
    // enforced per-CALLER before: popout_open tears the in-app player down,
    // play_popout defends against a stale popout, and StreamScreen calls
    // popout_stop — while LiveScreen has no popped state at all. So the
    // reverse edge was missing: pop out a live channel (whose stated purpose
    // is browsing the EPG), click any channel in the guide — the intended
    // next action — and both instances ran. Double audio, two connections,
    // and an outright failed tune on a max_connections=1 line. Enforcing it
    // HERE keeps it structural. Safe against deadlock: PLAYER and POPOUT are
    // independent mutexes and stop_popout drops POPOUT's before the quit.
    stop_popout();
    let t_ready = t0.elapsed();
    // A recording of the old file's buffer ends with it (rec.rs).
    crate::rec::player_changed();
    // This load supersedes whatever subtitles were still waiting to be added
    // to the file before it.
    let gen = SUB_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    reset_per_file(start, live);
    // The playlist's own User-Agent for this file, or mpv's own again.
    apply_user_agent(user_agent);
    // The Jellyfin token header for this file, or none.
    apply_http_header(url);
    // `loadfile <url> replace` — replace is the default, stated for the
    // reader. This is the same call reload_live() has always made, which is
    // why the load path itself is proven rather than new.
    {
        let g = PLAYER.lock().unwrap();
        let (Some(p), Some(l)) = (g.as_ref(), LIB.get()) else {
            return Err("no player".into());
        };
        unsafe {
            let load = CString::new("loadfile").unwrap();
            let curl = CString::new(url).map_err(|_| "url has a null byte")?;
            let mode = CString::new("replace").unwrap();
            let args = [
                load.as_ptr(),
                curl.as_ptr(),
                mode.as_ptr(),
                std::ptr::null(),
            ];
            if (l.command)(p.0, args.as_ptr()) < 0 {
                note_unloaded();
                return Err("loadfile failed".into());
            }
            note_loaded(url, user_agent);
        }
    }
    // A Jellyfin file's external subtitles, once it has loaded.
    let subs = subtitle_commands(url);
    if !subs.is_empty() {
        let url = url.to_string();
        std::thread::spawn(move || add_subtitles_when_loaded(gen, url, subs));
    }
    // `queued` is loadfile RETURNING, not the stream being open: mpv opens it
    // on its own thread, so anything after this is probe and network and
    // shows up as the delay to first frame, not here. Teardown is gone from
    // this line on purpose — there isn't one any more.
    log::info!(
        "[mpv-timing] ready {}ms  queued {}ms",
        t_ready.as_millis(),
        t0.elapsed().as_millis(),
    );
    Ok(())
}

/// Current playback position of the popout window (seconds), or 0.0 if none.
/// Reads under the POPOUT lock so it's safe against stop_popout().
pub fn popout_pos() -> f64 {
    let g = POPOUT.lock().unwrap();
    if let (Some(p), Some(l)) = (g.as_ref(), LIB.get()) {
        unsafe {
            let name = CString::new("time-pos").unwrap();
            let ptr = (l.get_property_string)(p.0, name.as_ptr());
            if !ptr.is_null() {
                let s = std::ffi::CStr::from_ptr(ptr).to_string_lossy().into_owned();
                (l.free)(ptr as *mut c_void);
                return s.parse::<f64>().unwrap_or(0.0);
            }
        }
    }
    0.0
}

pub fn set_pause(paused: bool) {
    let mut g = PLAYER.lock().unwrap();
    if let (Some(p), Some(l)) = (g.as_mut(), LIB.get()) {
        unsafe {
            let (k, v) = (
                CString::new("pause").unwrap(),
                CString::new(if paused { "yes" } else { "no" }).unwrap(),
            );
            (l.set_property_string)(p.0, k.as_ptr(), v.as_ptr());
        }
    }
}

pub fn set_mute(muted: bool) {
    both("mute", if muted { "yes" } else { "no" });
}

/// Set a property on whichever player is actually playing.
///
/// Volume and mute reached PLAYER only, so while popped out they did
/// NOTHING: the PiP is a second mpv handle in POPOUT, and the inline one
/// is stopped. To the user it is one volume control, so it has to reach one
/// of two handles without knowing which.
///
/// The two locks are taken in SEPARATE statements, not together in one
/// expression, so neither is held while the other is acquired. Each is held
/// across a property set, which is a fast call into libmpv, and never
/// across a destroy — that is the pattern that races the watcher.
fn both(name: &str, value: &str) {
    let (Ok(k), Ok(v)) = (CString::new(name), CString::new(value)) else {
        return;
    };
    let Some(l) = LIB.get() else { return };
    if let Some(p) = PLAYER.lock().unwrap().as_ref() {
        unsafe { (l.set_property_string)(p.0, k.as_ptr(), v.as_ptr()) };
    }
    if let Some(p) = POPOUT.lock().unwrap().as_ref() {
        unsafe { (l.set_property_string)(p.0, k.as_ptr(), v.as_ptr()) };
    }
}

/// Volume on mpv's 0..100 scale (can exceed 100, but the UI sends 0..100).
pub fn set_volume(vol: i64) {
    both("volume", &vol.to_string());
}

/// Relative seek in seconds (negative = back).
///
/// `relative+exact`, not bare `relative`. mpv's default for a relative seek
/// is KEYFRAMES (`--hr-seek=default` means exact for absolute, keyframes for
/// relative), so "Back 10s" landed on whatever keyframe was nearest — 0s or
/// 25s away on a long-GOP file. The UI does not have the option of being
/// vague about it: it bumps its own clock by exactly the delta and the poll
/// then drags the number somewhere else, which is the visible twitch after
/// every arrow press. A button that says 10 should move 10.
///
/// The cost is a decode from the previous keyframe, which is why the arrow
/// keys coalesce held repeats into one call instead of firing per repeat —
/// exact seeks are cheap individually and not 31 times a second.
/// `--hr-seek-framedrop` defaults to yes and is what keeps them cheap.
pub fn seek(delta: f64) {
    let g = PLAYER.lock().unwrap();
    if let (Some(p), Some(l)) = (g.as_ref(), LIB.get()) {
        unsafe {
            let cmd = CString::new("seek").unwrap();
            let d = CString::new(format!("{delta}")).unwrap();
            let rel = CString::new("relative+exact").unwrap();
            let args = [cmd.as_ptr(), d.as_ptr(), rel.as_ptr(), std::ptr::null()];
            (l.command)(p.0, args.as_ptr());
        }
    }
}

/// Absolute seek to a position in seconds — the VOD scrubber's verb
/// (mpv_seek_abs command, live since v0.2.47).
pub fn seek_abs(pos: f64) {
    let g = PLAYER.lock().unwrap();
    if let (Some(p), Some(l)) = (g.as_ref(), LIB.get()) {
        unsafe {
            let cmd = CString::new("seek").unwrap();
            let d = CString::new(format!("{pos}")).unwrap();
            let abs = CString::new("absolute").unwrap();
            let args = [cmd.as_ptr(), d.as_ptr(), abs.as_ptr(), std::ptr::null()];
            (l.command)(p.0, args.as_ptr());
        }
    }
}

/// "Go to live" for a live stream: reload the current URL on the composition
/// PLAYER. Since plan 029 phase 1 this is the fallback, not the way: with the
/// disk cache reading goes on while paused, so the buffer reaches the edge and
/// the page seeks to it (`mpv_seek_abs`) unless reading stalled. A stalled
/// reader has no data between the buffer's end and now, so we re-`loadfile` the
/// same path, which restarts at the newest segment, and this is also the
/// watchdog's self-heal. Player-level options (wid, d3d11-flip,
/// volume) persist across loadfile, so only the video rebuffers — the overlay
/// stays put. Reversible: drop this and the goLive bridge/handler to restore
/// the old (non-functional) forward-seek behavior.
pub fn reload_live() {
    // The reload drops the buffer a recording of it was reading (rec.rs).
    crate::rec::player_changed();
    // UNPAUSE FIRST. This is the tune watchdog's silent recovery as well as
    // the user's go-live button, and mpv reports core-idle="yes" while
    // paused — so reloading a paused player can never reach `presenting`,
    // the watchdog's own recovery can never clear `loading`, and it retries
    // until it declares a live stream dead. Reachable by pausing, then
    // having the stream die under you. Deliberately NOT a full
    // reset_per_file: this reloads the SAME file, so the user's audio and
    // subtitle choices must survive it.
    set_prop("pause", "no");
    // The reload opens a new file, so a new cache file: back on disk if the
    // guard had taken the last one off (and still under the limits).
    apply_cache(true);
    // Not mpv's `path`: that is gone once the stream has ended or failed to
    // open, which is when Retry and the watchdog call this.
    let Some(url) = loaded_url() else { return };
    // The same file with the agent it was opened with: its playlist's, or none.
    // The property is still what `play_wid` set, so this changes nothing today;
    // it is said here so a reload can never go out as another playlist's.
    let agent = loaded_agent();
    apply_user_agent(agent.as_deref());
    apply_http_header(&url);
    let g = PLAYER.lock().unwrap();
    if let (Some(p), Some(l)) = (g.as_ref(), LIB.get()) {
        unsafe {
            let cmd = CString::new("loadfile").unwrap();
            let curl = match CString::new(url.as_str()) {
                Ok(c) => c,
                Err(_) => return,
            };
            let args = [cmd.as_ptr(), curl.as_ptr(), std::ptr::null()];
            if (l.command)(p.0, args.as_ptr()) >= 0 {
                note_loaded(&url, agent.as_deref());
            }
        }
    }
}

/// Unload whatever is playing, keeping the instance alive for the next load.
///
/// **THE PROVIDER CONNECTION MUST BE RELEASED HERE.** This is the single
/// point the app's one-connection-at-a-time invariant now rests on, and it is
/// not a stylistic rule: a `max_connections=1` line outright fails to tune
/// when a second stream is open (see play_wid). While the instance was
/// destroyed per switch, the connection went with it and nothing had to be
/// deliberate. Now it does.
///
/// mpv's `stop` unloads the file, which tears down that file's demuxer and
/// stream layer, and the socket closes with it. VERIFIED on a real provider
/// (v0.8.172): after stopping, the sidebar's n/m badge drops to 0. If that
/// ever stops being true, the fix is contained to THIS function — swap the
/// `stop` command for `shutdown()` and take the teardown cost back on
/// switches only. Nothing else in the app needs to know.
pub fn unload() {
    // Stopping the file ends a recording of its buffer (rec.rs).
    crate::rec::player_changed();
    let g = PLAYER.lock().unwrap();
    SUB_GEN.fetch_add(1, Ordering::SeqCst);
    if let (Some(p), Some(l)) = (g.as_ref(), LIB.get()) {
        unsafe {
            let cmd = CString::new("stop").unwrap();
            let args = [cmd.as_ptr(), std::ptr::null()];
            (l.command)(p.0, args.as_ptr());
        }
        // Nothing is loaded now. This is what keeps the NEXT file's first
        // polls honest: mpv sits idle from here until its `loadfile` lands,
        // and a stamp left over from the file before would read that idle as
        // one that followed a load.
        note_unloaded();
    }
}

/// The id `dump_cache_start`'s command is given. Its answer comes as an event
/// on this handle, and nothing reads this player's events, so it is never
/// seen; the number is only there for the call.
const DUMP_ID: u64 = 0x5245_4300;

/// Record the in-app player's cache into `path`, from where it is playing now
/// and on for as long as the file plays: mpv's `dump-cache <time-pos> no <file>`
/// (input.rst: "If <end> is `no`, then continuous dumping is enabled. Then,
/// after dumping the existing parts of the cache, anything read from network is
/// appended to the cache as well"). The output format is the file's extension
/// (`.ts`), and mpv warns that it "will only work if the output format is the
/// same as the input format" (options.rst, `--stream-record`, whose writer this
/// shares): a transport stream into `.ts` is that case.
///
/// THE ASYNC API, because the command "will not finish until playback is
/// stopped, an error happens, another dump-cache command is run" (input.rst),
/// and `mpv_command` would wait that long holding the PLAYER lock, which every
/// poll of the player takes. `mpv_command_async` "never blocks the caller".
/// The price is that mpv's answer is an event, so a dump mpv refuses is not
/// heard of here: the file just stays empty, which rec.rs calls Failed.
///
/// Its own verb. `mpv_set` still refuses anything named record or dump.
pub fn dump_cache_start(path: &str) -> Result<(), String> {
    // Read first: get_property takes the PLAYER lock, taken again below.
    let pos = read_prop("time-pos")
        .and_then(|p| p.parse::<f64>().ok())
        .filter(|p| p.is_finite() && *p >= 0.0)
        .ok_or("nothing is playing yet")?;
    let words = ["dump-cache", &pos.to_string(), "no", path]
        .into_iter()
        .map(CString::new)
        .collect::<Result<Vec<_>, _>>()
        .map_err(|_| "the file's name has a null byte")?;
    let g = PLAYER.lock().unwrap();
    let (Some(p), Some(l)) = (g.as_ref(), LIB.get()) else {
        return Err("no player".into());
    };
    if !unsafe { send_async(l, p.0, DUMP_ID, &words) } {
        return Err("the player would not record".into());
    }
    Ok(())
}

/// End an ongoing dump: `dump-cache` with an empty filename (input.rst: "If
/// `<filename>` is an empty string, an ongoing `dump-cache` is stopped"). The
/// two times are not looked at then. Does nothing with no player.
pub fn dump_cache_stop() {
    let words = ["dump-cache", "0", "0", ""].map(|w| CString::new(w).expect("no null byte"));
    let g = PLAYER.lock().unwrap();
    if let (Some(p), Some(l)) = (g.as_ref(), LIB.get()) {
        unsafe { run_command(l, p.0, &words) };
    }
}

/// Tear the instance down for good. Process exit, not stream switching —
/// switching uses `unload`.
///
/// Taken in its own statement so the guard DROPS before the destroy. In an
/// `if let` scrutinee the temporary lives to the end of the block, so the
/// mutex was held across terminate_destroy, which blocks until the core,
/// demuxer and network threads unwind — hundreds of ms on a live stream.
/// stop_popout already does it this way; the two disagreed.
///
/// Reached only through `inv::destroy`, which is not wired to an exit hook
/// yet — see its comment. It is also the documented fallback if `unload`
/// turns out not to release the provider connection.
#[allow(dead_code)]
pub fn shutdown() {
    let taken = PLAYER.lock().unwrap().take();
    if let (Some(p), Some(l)) = (taken, LIB.get()) {
        unsafe { (l.terminate_destroy)(p.0) };
    }
}

/// One entry from mpv's `track-list` (audio / sub / video).
pub struct TrackInfo {
    pub id: i64,
    pub kind: String,
    pub title: String,
    pub lang: String,
    pub selected: bool,
}

/// Read the current track list via mpv's `track-list/...` string sub-properties.
pub fn track_list() -> Vec<TrackInfo> {
    let count = get_property("track-list/count")
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(0);
    // Clamped like chapter_list, and for the same reason it gives: a
    // broken mux can report absurdity, and this issues FIVE property reads
    // per entry on the UI thread every 500ms while the overlay polls.
    let count = count.min(128);
    (0..count)
        .map(|i| TrackInfo {
            id: get_property(&format!("track-list/{i}/id"))
                .and_then(|s| s.parse().ok())
                .unwrap_or(0),
            kind: get_property(&format!("track-list/{i}/type")).unwrap_or_default(),
            title: get_property(&format!("track-list/{i}/title")).unwrap_or_default(),
            lang: get_property(&format!("track-list/{i}/lang")).unwrap_or_default(),
            selected: get_property(&format!("track-list/{i}/selected")).as_deref()
                == Some("yes"),
        })
        .collect()
}

pub struct ChapterInfo {
    pub title: String,
    pub start: f64,
}

/// The file's chapter markers (the Skip Intro data source: scene files
/// often name them "Intro"/"OP"/"Recap"). Same per-index sub-property
/// pattern as track_list; bounded in case a broken mux reports absurdity.
pub fn chapter_list() -> Vec<ChapterInfo> {
    let count = get_property("chapter-list/count")
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(0);
    (0..count.min(128))
        .map(|i| ChapterInfo {
            title: get_property(&format!("chapter-list/{i}/title")).unwrap_or_default(),
            start: get_property(&format!("chapter-list/{i}/time"))
                .and_then(|s| s.parse().ok())
                .unwrap_or(0.0),
        })
        .collect()
}

/// Set a string property on the player (no-op if there's no player).
/// `set_prop` for the diagnostic command. Same function, exported, so the
/// A/B path cannot drift from the one the app itself uses.
pub fn set_prop_pub(name: &str, value: &str) {
    set_prop(name, value);
}

/// `get_property` for the diagnostic command, for the same reason.
pub fn get_prop_pub(name: &str) -> Option<String> {
    get_property(name)
}

fn set_prop(name: &str, value: &str) {
    // BUILT BEFORE THE LOCK, and not unwrapped. `value` reaches here from
    // the frontend (mpv_track's id), so an interior NUL panics — and a sync
    // command runs inside WebView2's extern "system" callback, where an
    // unwind across the FFI boundary aborts the process rather than failing
    // the call. Doing it before the lock also means a bad value cannot
    // poison the mutex and take every later mpv command with it.
    let (Ok(k), Ok(v)) = (CString::new(name), CString::new(value)) else {
        return;
    };
    let g = PLAYER.lock().unwrap();
    if let (Some(p), Some(l)) = (g.as_ref(), LIB.get()) {
        unsafe {
            (l.set_property_string)(p.0, k.as_ptr(), v.as_ptr());
        }
    }
}

/// Select an audio ("audio") or subtitle ("sub") track. `id` is a track id, or
/// "no" (off) / "auto".
pub fn set_track(kind: &str, id: &str) {
    let prop = match kind {
        "audio" => "aid",
        "sub" => "sid",
        _ => return,
    };
    set_prop(prop, id);
}

/// Playback speed multiplier (1.0 = normal) — the VOD speed menu
/// (mpv_set_speed command).
pub fn set_speed(speed: f64) {
    set_prop("speed", &speed.to_string());
}

/// Settings → Playback's Audio Channels and Subtitle Size (`mpv_prefs`): hold
/// them for the players still to be made, and give them to the ones running.
/// Both arguments are what `mpvprefs` has already checked, and `None` leaves
/// that one as it was.
///
/// Only a value that CHANGED reaches a running player. The frontend sends both
/// on every change, and `audio-channels` reinitialises the audio output (a
/// short gap in the sound), so a new subtitle size must not do that.
pub fn set_prefs(audio: Option<&'static str>, sub_scale: Option<f64>) {
    // PREFS is let go of before any player is touched; see its lock order.
    let (old, new) = {
        let mut g = PREFS.lock().unwrap();
        let old = *g;
        if let Some(a) = audio {
            g.audio = a;
        }
        if let Some(s) = sub_scale {
            g.sub_scale = s;
        }
        (old, *g)
    };
    if new.audio != old.audio {
        both("audio-channels", new.audio);
    }
    if new.sub_scale != old.sub_scale {
        both("sub-scale", &new.sub_scale.to_string());
    }
}

/// The in-app player's subtitle delay in seconds, to a tenth. 0 when there is
/// no player or no file.
fn current_sub_delay() -> f64 {
    get_property("sub-delay")
        .and_then(|s| s.parse::<f64>().ok())
        .map_or(0.0, mpvprefs::tenth)
}

/// Move the subtitles by `delta` seconds and say what the delay is now (the
/// z and x keys, mpv's own, which the pop-out has natively). Written to
/// `file-local-options/sub-delay`, so mpv puts it back when the file stops and
/// the next one starts in sync: a delay is a fact about one file's subtitles.
/// A `delta` that is not a number or is over a step (mpvprefs) moves nothing,
/// and neither does a write with no file playing, which mpv refuses; either
/// way the answer is the delay as it stands, read back from mpv.
pub fn sub_delay(delta: f64) -> f64 {
    let now = current_sub_delay();
    let Some(next) = mpvprefs::sub_delay_next(now, delta) else {
        return now;
    };
    set_prop("file-local-options/sub-delay", &next.to_string());
    current_sub_delay()
}

/// Put the delay back to 0, wherever it had got to. Its own verb and not
/// `sub_delay` of minus the delay, because a step is bounded and a delay is
/// not.
pub fn sub_delay_reset() -> f64 {
    set_prop("file-local-options/sub-delay", "0");
    current_sub_delay()
}

/// Set the GPU post-process shader chain (absolute path to a .glsl user
/// shader, or empty to clear). Runtime-safe: the vo reconfigures mid-play.
/// Used by the inverted player's region frost (lib.rs `mpv_frost`), and by
/// the dormant whole-picture `mpv_blur` beside it.
pub fn set_glsl_shaders(path: &str) {
    set_prop("glsl-shaders", path);
}

/// Set shader tunables (`glsl-shader-opts`, "name=value,..."): updates
/// //!PARAM uniforms in the loaded chain WITHOUT reloading it — the cheap
/// per-frame-safe path for the moving frost rect (gpu-next required for
/// PARAM; Adam runs mpv 0.41-dev, where it's the default vo).
pub fn set_shader_opts(opts: &str) {
    set_prop("glsl-shader-opts", opts);
}

/// Read an mpv property as a string (via the player mutex, so it's safe against
/// stop()/terminate). Returns None if no player or the property is empty/unset.
pub fn get_property(name: &str) -> Option<String> {
    PROP_READS.fetch_add(1, Ordering::Relaxed);
    read_prop(name)
}

/// `get_property` without the status poll's instrumentation count: for reads
/// that are not the poll's.
fn read_prop(name: &str) -> Option<String> {
    let g = PLAYER.lock().unwrap();
    let (p, l) = (g.as_ref()?, LIB.get()?);
    unsafe {
        let cname = CString::new(name).ok()?;
        let ptr = (l.get_property_string)(p.0, cname.as_ptr());
        if ptr.is_null() {
            return None;
        }
        let s = std::ffi::CStr::from_ptr(ptr).to_string_lossy().into_owned();
        (l.free)(ptr as *mut c_void);
        if s.is_empty() {
            None
        } else {
            Some(s)
        }
    }
}

/// mpv's own version and the FFmpeg inside it, for Settings → App → About:
/// `(mpv, ffmpeg)`, each cut down to a version by `about::version_text`, and
/// None for one that mpv would not say.
///
/// From the in-app player when it exists, which has both. When it does not
/// (nothing has played yet this run) from a throwaway handle that is created,
/// initialized with no window and nothing loaded, read and destroyed at once.
/// NEVER by making the persistent player: `ensure_player` binds a `wid` for
/// the life of the process, and About has no window to give it.
///
/// Kept after the first answer, because neither changes while the app runs:
/// opening the App page again asks nothing of mpv. A run that got neither is
/// not kept, so the next open tries again.
pub fn versions() -> (Option<String>, Option<String>) {
    static KEPT: OnceLock<(Option<String>, Option<String>)> = OnceLock::new();
    if let Some(v) = KEPT.get() {
        return v.clone();
    }
    let mut raw = (get_property("mpv-version"), get_property("ffmpeg-version"));
    if raw.0.is_none() && raw.1.is_none() {
        raw = read_without_player();
    }
    let got = (
        raw.0.as_deref().and_then(about::version_text),
        raw.1.as_deref().and_then(about::version_text),
    );
    if got.0.is_some() || got.1.is_some() {
        let _ = KEPT.set(got.clone());
    }
    got
}

/// `versions`' raw strings from a handle of its own. No `wid` and no window:
/// `vo` and `ao` are null so that nothing can open a picture or a sound device
/// even if something asked, and `load-scripts` is off so that no Lua starts for
/// a handle that lives for a few milliseconds. Nothing is loaded into it.
/// Destroyed before this returns, which with nothing playing does not wait on
/// a demuxer or a network thread.
fn read_without_player() -> (Option<String>, Option<String>) {
    let Ok(l) = lib() else {
        return (None, None);
    };
    unsafe {
        let h = (l.create)();
        if h.is_null() {
            return (None, None);
        }
        let set = |k: &str, v: &str| {
            let (ck, cv) = (CString::new(k).unwrap(), CString::new(v).unwrap());
            (l.set_option_string)(h, ck.as_ptr(), cv.as_ptr());
        };
        set("vo", "null");
        set("ao", "null");
        set("load-scripts", "no");
        if (l.initialize)(h) < 0 {
            (l.terminate_destroy)(h);
            return (None, None);
        }
        let read = |name: &str| -> Option<String> {
            let cname = CString::new(name).ok()?;
            let ptr = (l.get_property_string)(h, cname.as_ptr());
            if ptr.is_null() {
                return None;
            }
            let s = std::ffi::CStr::from_ptr(ptr).to_string_lossy().into_owned();
            (l.free)(ptr as *mut c_void);
            Some(s)
        };
        let got = (read("mpv-version"), read("ffmpeg-version"));
        (l.terminate_destroy)(h);
        got
    }
}

#[cfg(test)]
mod tests {
    use super::{speed_factor, track_id};

    fn some(s: &str) -> Option<String> {
        Some(s.to_string())
    }

    /// Audit NA2: the PiP gets the audio track the player had, and only a
    /// real one. "no" would open it silent.
    #[test]
    fn only_a_real_track_id_is_carried_to_the_popout() {
        assert_eq!(track_id(some("2")), some("2"));
        assert_eq!(track_id(some("14")), some("14"));
        for no in ["no", "auto", "", "-1", "1.5", "2 ", "a1", "\u{0663}"] {
            assert_eq!(track_id(some(no)), None, "carried {no:?}");
        }
        assert_eq!(track_id(None), None);
    }

    #[test]
    fn only_a_sane_speed_is_carried_to_the_popout() {
        assert_eq!(speed_factor(some("1.500000")), some("1.500000"));
        assert_eq!(speed_factor(some("1.000000")), some("1.000000"));
        assert_eq!(speed_factor(some("0.5")), some("0.5"));
        assert_eq!(speed_factor(some("100")), some("100"));
        for no in ["0", "-1", "0.001", "101", "NaN", "inf", "fast", ""] {
            assert_eq!(speed_factor(some(no)), None, "carried {no:?}");
        }
        assert_eq!(speed_factor(None), None);
    }
}
