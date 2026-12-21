// Headless verify: the Stalker source path end-to-end against the fake
// portal (scripts/fake-stalker.mjs). Browser mode can't send Cookie (a
// forbidden fetch header), so run the fixture with LAX=1 — the Bearer-token
// flow (handshake → authorized itv calls) is still enforced end-to-end;
// full MAG header assembly is covered by src/data/stalker.test.ts, whose
// mock captures headers. Seeding a Stalker playlist in localStorage
// exercises the real probe → handshake → genres → channels → EPG pipeline
// through loadLive.
//
// Run:
//   LAX=1 node scripts/fake-stalker.mjs           # :8083
//   pnpm --filter @blammytv/app build
//   pnpm --filter @blammytv/app preview           # :4173
//   PW_FROM=<dir-with-node_modules>/x.js node scripts/verify-stalker.mjs

import { createRequire } from "node:module";
import http from "node:http";
const req = createRequire(process.env.PW_FROM ?? import.meta.url);
const { chromium } = req("playwright-core");

const URL = "http://localhost:4173/";
const results = [];
const check = (name, ok, extra = "") => {
  results.push([name, ok]);
  console.log(`${ok ? "✓" : "✗"} ${name}${extra ? ` — ${extra}` : ""}`);
};

const PLAYLIST = {
  v: 1,
  data: [
    {
      kind: "stalker",
      id: "s1",
      name: "Test Portal",
      enabled: true,
      portal: "http://localhost:8083",
      mac: "00:1A:79:AA:BB:CC",
    },
  ],
};

const browser = await chromium.launch({
  executablePath: "/opt/pw-browsers/chromium",
});
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.addInitScript((pl) => {
  localStorage.setItem("btv:onboarded", "1"); localStorage.setItem("blammytv.whatsNewSeen", JSON.stringify({ v: 1, data: "999.0" }));
  localStorage.setItem("blammytv.playlists", JSON.stringify(pl));
}, PLAYLIST);
await page.goto(URL);
// Wait for the portal's channels to land (the probe tries load.php first,
// so this also proves endpoint discovery).
await page
  .waitForFunction(
    () => document.body.innerText.includes("Fake Sports HD"),
    null,
    { timeout: 30_000 },
  )
  .catch(() => {});
const text = await page.evaluate(() => document.body.innerText);

check(
  "Stalker channels render (News + Sports genres)",
  text.includes("Fake News One") &&
    text.includes("Fake News Two") &&
    text.includes("Fake Weather Now") &&
    text.includes("Fake Sports HD"),
);
check(
  "the adult genre is dropped by default",
  !text.includes("Late Night Feature") && !text.includes("XXX Adult"),
);
check(
  "the censored channel in an innocent genre is dropped",
  !text.includes("Sneaky Flagged Stream"),
);
// The fixture titles each channel's airing programme "Now Showing <id>".
// This used to accept any element with "guide" or "cell" in its class,
// which the empty guide's own frame satisfied: a portal answering
// get_epg_info with nothing still passed (the services audit's mutation).
const epg = await page
  .waitForFunction(() => /Now Showing \d+/.test(document.body.innerText), null, { timeout: 15_000 })
  .then(() => true, () => false);
check("EPG listings from get_epg_info render", epg);

// LV8: Settings' Unhide list. The portal's genre "2" is Sports, and hiding it
// stores "2". The list used to read "2"; it names the folder the portal named.
{
  const hiddenCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const hiddenPage = await hiddenCtx.newPage();
  await hiddenPage.addInitScript((pl) => {
    localStorage.setItem("btv:onboarded", "1"); localStorage.setItem("blammytv.whatsNewSeen", JSON.stringify({ v: 1, data: "999.0" }));
    localStorage.setItem("blammytv.playlists", JSON.stringify(pl));
  }, { v: 1, data: [{ ...PLAYLIST.data[0], hiddenCategories: ["2"] }] });
  await hiddenPage.goto(URL);
  const loaded = await hiddenPage
    .waitForFunction(() => document.body.innerText.includes("Fake News One"), null, { timeout: 30_000 })
    .then(() => true, () => false);
  const guideText = loaded ? await hiddenPage.evaluate(() => document.body.innerText) : "";
  check(
    "a hidden genre's channels are out of the guide (so the Unhide list below has one to name)",
    loaded && !guideText.includes("Fake Sports HD"),
  );
  await hiddenPage.locator(".header__right button").last().click();
  await hiddenPage.locator(".settings").waitFor();
  await hiddenPage.getByRole("tab", { name: "Sources", exact: true }).click();
  await hiddenPage.getByRole("button", { name: "Edit Test Portal folders" }).click();
  const rows = await hiddenPage
    .locator(".source-row__name")
    .first()
    .waitFor({ timeout: 8000 })
    .then(() => hiddenPage.locator(".source-row__name").allTextContents(), () => []);
  check(
    "Settings' Unhide list names the hidden Stalker folder, not the portal's id for it",
    rows.length === 1 && rows[0] === "Sports",
    JSON.stringify(rows),
  );
  await hiddenCtx.close();
}

// A link that fails: the channel says so and stops, and the next click on the
// same channel asks again. `playing` used to stay on with nothing to show and
// the same id, so the second click did nothing until another channel was
// tuned. The IPC boundary is stubbed (verify-guide-extra's pattern) because
// the link is only exchanged when isTauri() is true; http_get goes to Node.
{
  let creates = 0;
  let failing = true;
  const nativeGet = (url, headers) =>
    new Promise((resolve, reject) => {
      if (url.includes("action=create_link")) {
        creates++;
        // withSession tries a failed call once more on a fresh session, so a
        // failing click is two requests.
        if (failing) return reject(new Error("HTTP 500"));
      }
      const r = http.get(url, { headers: headers ?? {} }, (res) => {
        if ((res.statusCode ?? 0) < 200 || (res.statusCode ?? 0) >= 300) {
          res.resume();
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve(Buffer.concat(chunks).toString("base64")));
      });
      r.on("error", reject);
    });
  const linkCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
  const lp = await linkCtx.newPage();
  await lp.exposeFunction("__nativeGet", nativeGet);
  await lp.addInitScript(
    (pl) => {
      window.__opens = [];
      let cb = 0;
      window.__TAURI_INTERNALS__ = {
        transformCallback: (f) => {
          const id = ++cb;
          window["_" + id] = f;
          return id;
        },
        convertFileSrc: (p) => p,
        metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
        invoke: (cmd, args) => {
          if (cmd === "http_get") {
            return window
              .__nativeGet(args.url, args.headers ?? null)
              .then((b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer)
              .catch((e) => Promise.reject(String(e?.message ?? e).replace(/^Error: /, "")));
          }
          if (cmd === "inv_open") {
            window.__opens.push(args);
            window.__loadedAt = Date.now();
            return Promise.resolve();
          }
          if (cmd === "inv_stop") window.__loadedAt = null;
          if (cmd === "mpv_status") {
            const since = window.__loadedAt == null ? null : Date.now() - window.__loadedAt;
            const up = since !== null && since >= 100;
            return Promise.resolve(
              JSON.stringify({
                pos: up ? 5 : null, dur: null, presenting: up, ended: false, buffering: false,
                seekable: true, cacheDur: 0, dvrStart: null, dvrEnd: null, audio: [], subs: [],
                chapters: [], sinceLoadMs: since,
              }),
            );
          }
          if (cmd === "frontend_status") return Promise.resolve({ serving: "", pending: "" });
          if (cmd === "frontend_check") return Promise.resolve("");
          return Promise.resolve(undefined);
        },
      };
      window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: () => {} };
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      sessionStorage.setItem("btv:welcome-played", "1");
      localStorage.setItem("btv:onboarded", "1"); localStorage.setItem("blammytv.whatsNewSeen", JSON.stringify({ v: 1, data: "999.0" }));
      localStorage.setItem("blammytv.playlists", JSON.stringify(pl));
      localStorage.setItem("blammytv.startupTab", JSON.stringify({ v: 1, data: "live" }));
    },
    PLAYLIST,
  );
  await lp.goto(URL);
  const row = lp.locator(".guide__channel button", { hasText: "Fake News One" });
  await row.first().waitFor({ timeout: 30_000 }).catch(() => {});
  await row.first().click();
  const toast = lp.locator(".live-toast__msg");
  const said = await toast.waitFor({ timeout: 10_000 }).then(() => toast.textContent(), () => "");
  check("a channel whose link fails says it couldn't open", /Couldn.t open this channel/.test(said ?? ""), JSON.stringify(said));
  check("  and nothing was opened", (await lp.evaluate(() => window.__opens.length)) === 0);
  const before = creates;
  failing = false;
  await row.first().click();
  const reopened = await lp
    .waitForFunction(() => window.__opens.length > 0, null, { timeout: 10_000 })
    .then(() => true, () => false);
  check("clicking the same channel again asks the portal again, and it opens", reopened && creates > before, `${before} -> ${creates}`);
  await linkCtx.close();
}

await browser.close();
const fails = results.filter(([, ok]) => !ok);
console.log(
  `\n${results.length - fails.length}/${results.length} checks passed`,
);
process.exit(fails.length ? 1 : 0);
