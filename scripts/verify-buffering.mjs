// E2E: the buffering pulse goes away when playback comes back, across a
// change of stream.
//
// Adam (1.2.18): "sometimes when the show/movie is buffering, itll start
// playing again but the buffering icon in the middle of the screen doesn't go
// away". Not reproduced here: a stream changing mid-stall was the first
// suspect and clears fine (the theater re-reads the flag on a new stream).
// So the poll (useDirectOverlay) now takes the pulse down when mpv's clock is
// moving, whatever keeps its paused-for-cache up, and logs each edge.
//
// This runs the real app under the IPC stub the other player harnesses use,
// with mpv_status reporting `buffering` from window.__buf, opens a channel in
// the theater, makes it buffer, switches channel while it is buffering and
// then lets the new one play.
//
//   node scripts/fake-panel.mjs   # :8081
//   (vite on :4173)
//   PW_FROM=<dir-with-node_modules>/x.js node scripts/verify-buffering.mjs
import { createRequire } from "node:module";
const req = createRequire(process.env.PW_FROM ?? import.meta.url);
const { chromium } = req("playwright-core");

const URL = process.env.APP_URL ?? "http://localhost:4173/";
let fail = 0;
const check = (n, ok, d = "") => {
  if (!ok) fail++;
  console.log(`${ok ? "PASS" : "FAIL"} ${n}${d ? `: ${d}` : ""}`);
};

const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.route((u) => !["localhost", "127.0.0.1"].includes(u.hostname), (r) => r.abort());
await page.addInitScript(() => {
  window.__buf = false;
  window.__pos = 10;
  window.__adv = false;
  // A playing picture: the position moves half a second every half second.
  setInterval(() => {
    if (window.__adv) window.__pos += 0.5;
  }, 500);
  let cb = 0;
  window.__TAURI_INTERNALS__ = {
    transformCallback: (f) => {
      const id = ++cb;
      window["_" + id] = f;
      return id;
    },
    convertFileSrc: (p) => p,
    metadata: {
      currentWindow: { label: "main" },
      currentWebview: { label: "main", windowLabel: "main" },
    },
    invoke: (cmd, args) => {
      if (cmd === "http_get") return fetch(args.url).then((r) => r.arrayBuffer());
      if (cmd === "mpv_status")
        return Promise.resolve(
          JSON.stringify({
            pos: window.__pos, dur: 0, presenting: true, ended: false,
            buffering: window.__buf, seekable: true,
            cacheDur: 0, dvrStart: 0, dvrEnd: 0,
            audio: [], subs: [], chapters: [],
          }),
        );
      return Promise.resolve(undefined);
    },
  };
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
  localStorage.setItem("btv:onboarded", "1");
  localStorage.setItem("blammytv.whatsNewSeen", JSON.stringify({ v: 1, data: "999.0" }));
  sessionStorage.setItem("btv:welcome-played", "1");
  localStorage.setItem(
    "blammytv.playlists",
    JSON.stringify({
      v: 1,
      data: [{ kind: "xtream", id: "t", name: "Test", enabled: true, server: "http://localhost:8081", username: "u", password: "p" }],
    }),
  );
  localStorage.setItem("blammytv.startupTab", JSON.stringify({ v: 1, data: "live" }));
});
await page.goto(URL, { waitUntil: "domcontentloaded" });
await page.locator(".guide__channel").first().waitFor({ timeout: 30_000 });
await page.locator(".guide__channel button").first().click();
await page.locator(".mini-overlay").waitFor({ timeout: 10_000 });
await page.locator(".mini-overlay").click({ position: { x: 200, y: 140 } });
await page.locator(".theater-overlay").waitFor({ timeout: 10_000 });

const pulse = () => page.locator(".theater-overlay ~ .buffering, .buffering").count();
const waitPulse = (n) => page.waitForFunction((n) => document.querySelectorAll(".buffering").length === n, n, { timeout: 5000 }).then(() => true, () => false);

check("a playing stream shows no buffering pulse", await waitPulse(0), String(await pulse()));
await page.evaluate(() => (window.__buf = true));
check("a stall shows the pulse", await waitPulse(1), String(await pulse()));
await page.evaluate(() => (window.__buf = false));
check("and it goes when the same stream plays again", await waitPulse(0), String(await pulse()));

// The reported case: the stream changes while it is buffering.
await page.evaluate(() => (window.__buf = true));
await waitPulse(1);
const before = await page.locator(".theater-title, .theater-overlay h1, .theater-overlay [class*='title']").first().innerText().catch(() => "");
await page.keyboard.press("PageDown");
await page.waitForTimeout(1200);
const after = await page.locator(".theater-title, .theater-overlay h1, .theater-overlay [class*='title']").first().innerText().catch(() => "");
await page.evaluate(() => (window.__buf = false));
check("the channel changed while it was buffering", before !== "" && after !== "" && before !== after, `${before} -> ${after}`);
check("and the new stream playing clears the pulse", await waitPulse(0), String(await pulse()));

// Whatever keeps mpv's flag up: a clock that moves takes the pulse down.
await page.evaluate(() => (window.__buf = true));
check("a stall on the new stream shows the pulse", await waitPulse(1), String(await pulse()));
await page.evaluate(() => (window.__adv = true));
check("and a moving clock takes it down although mpv still says buffering", await waitPulse(0), String(await pulse()));
await page.evaluate(() => (window.__adv = false));
check("a clock that stops brings it back while mpv says buffering", await waitPulse(1), String(await pulse()));

check("no page errors", errors.length === 0, errors[0]?.slice(0, 160));
await browser.close();
console.log(fail ? `\n${fail} FAILED` : "\nall passed");
process.exit(fail ? 1 : 0);
