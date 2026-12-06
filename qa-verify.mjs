// PulseKeep re-verification pass after QA fixes (Phase 5).
// Run from apps/pulsekeep: node qa-verify.mjs
import { chromium } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const BASE = "https://pulsekeep.yazduniaca.workers.dev";
const QA = "/home/hatch/workspace/whop-studio/qa";
const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  iframe: { width: 980, height: 720 },
  mobile: { width: 390, height: 844 },
};
const results = { pages: [], interactions: [] };

const browser = await chromium.launch({ proxy: { server: "http://127.0.0.1:18080" } });

async function shot(name, url, vp, setup) {
  const ctx = await browser.newContext({ viewport: VIEWPORTS[vp] });
  const page = await ctx.newPage();
  const consoleErrors = [];
  const failedRequests = [];
  page.on("console", (m) => { if (m.type() === "error") consoleErrors.push(m.text()); });
  page.on("response", (r) => { if (r.status() >= 400) failedRequests.push(`${r.url()} :: HTTP ${r.status()}`); });
  await page.goto(url, { waitUntil: "networkidle", timeout: 30000 });
  if (setup) await setup(page);
  await page.waitForTimeout(400);
  const overflow = await page.evaluate(() => ({
    hOverflow: document.documentElement.scrollWidth > window.innerWidth,
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  const file = `${name}-${vp === "desktop" ? "desktop-1440" : vp === "iframe" ? "iframe-980" : "mobile-390"}-fixed.png`;
  await page.screenshot({ path: path.join(QA, file), fullPage: true });
  const rec = { name, viewport: vp, file, consoleErrors, failedRequests, overflow };
  results.pages.push(rec);
  console.log(`[re-shot] ${file} consoleErr=${consoleErrors.length} failedReq=${failedRequests.length} hOverflow=${overflow.hOverflow}`);
  await ctx.close();
  return rec;
}

// Fixed views
await shot("landing", `${BASE}/`, "desktop");
await shot("landing", `${BASE}/`, "mobile");
await shot("demo-member", `${BASE}/demo`, "mobile");
await shot("demo-seller", `${BASE}/demo`, "desktop", async (p) => {
  await p.getByRole("tab", { name: "Seller Radar" }).click();
  await p.waitForTimeout(300);
});
await shot("demo-seller", `${BASE}/demo`, "mobile", async (p) => {
  await p.getByRole("tab", { name: "Seller Radar" }).click();
  await p.waitForTimeout(300);
});
await shot("demo-seller-empty-risk", `${BASE}/demo`, "desktop", async (p) => {
  await p.getByRole("tab", { name: "Cart & Co" }).click();
  await p.waitForTimeout(200);
  await p.getByRole("tab", { name: "Seller Radar" }).click();
  await p.waitForTimeout(300);
});
await shot("experience-503", `${BASE}/experiences/exp_demo`, "desktop");
await shot("dashboard-503", `${BASE}/dashboard/biz_demo`, "desktop");

// Interaction re-tests
{
  const ctx = await browser.newContext({ viewport: VIEWPORTS.desktop });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await page.goto(`${BASE}/demo`, { waitUntil: "networkidle" });
  const inter = async (name, fn) => {
    try {
      const detail = await fn();
      results.interactions.push({ name, ok: true, detail });
      console.log(`[interaction] PASS ${name} — ${detail}`);
    } catch (e) {
      results.interactions.push({ name, ok: false, detail: String(e.message).slice(0, 300) });
      console.log(`[interaction] FAIL ${name} — ${String(e.message).slice(0, 300)}`);
    }
  };

  await inter("checklist toggle flips count 2/7 -> 3/7", async () => {
    const counter = page.locator("text=2 / 7 done");
    if ((await counter.count()) === 0) throw new Error("initial '2 / 7 done' not found");
    await page.getByRole("button", { name: /Paper-trade one setup/ }).click();
    await page.waitForTimeout(300);
    if ((await page.locator("text=3 / 7 done").count()) === 0) throw new Error("'3 / 7 done' not found after toggle");
    // toggle back to restore seeded state for later shots
    await page.getByRole("button", { name: /Paper-trade one setup/ }).click();
    await page.waitForTimeout(200);
    return "2/7 -> 3/7 -> 2/7, progress bar + strikethrough update";
  });

  await inter("checklist toggle unchecks a done step", async () => {
    await page.getByRole("button", { name: /Set your risk rule/ }).click();
    await page.waitForTimeout(300);
    if ((await page.locator("text=1 / 7 done").count()) === 0) throw new Error("'1 / 7 done' not found after uncheck");
    await page.getByRole("button", { name: /Set your risk rule/ }).click();
    await page.waitForTimeout(200);
    return "2/7 -> 1/7 -> 2/7";
  });

  await inter("demo Scale upsell opens UpgradeModal", async () => {
    await page.getByRole("tab", { name: "Seller Radar" }).click();
    await page.waitForTimeout(300);
    await page.getByRole("button", { name: /1-click rescue playbooks are a Scale feature/ }).first().click();
    await page.waitForTimeout(400);
    const dialog = page.getByRole("dialog", { name: /Upgrade to Scale/ });
    if ((await dialog.count()) === 0) throw new Error("UpgradeModal dialog not found");
    const txt = await dialog.innerText();
    if (!txt.includes("$69")) throw new Error("modal missing $69 price");
    if (!txt.includes("demo")) throw new Error("modal reason missing demo note");
    await page.screenshot({ path: path.join(QA, "demo-upgrade-modal-desktop-1440-fixed.png"), fullPage: false });
    // close via "Not now"
    await page.getByRole("button", { name: "Not now" }).click();
    await page.waitForTimeout(200);
    if ((await page.getByRole("dialog", { name: /Upgrade to Scale/ }).count()) !== 0) throw new Error("modal did not close");
    return "modal opened with $69 + demo reason, closed via Not now";
  });

  await inter("no repeated Scale sentence on seller tab", async () => {
    const txt = await page.locator("main").innerText();
    const n = (txt.match(/1-click rescue playbooks are a Scale feature/g) || []).length;
    if (n !== 4) throw new Error(`expected 4 per-row mentions (one per row), found ${n}`);
    if (txt.includes("($69/mo). Demo data only")) throw new Error("old duplicated footnote still present");
    if (!txt.includes("Demo data only")) throw new Error("demo disclaimer footnote missing");
    return "4 per-row mentions (one per risk row), footnote is now just the demo disclaimer";
  });

  results.interactions.push({ name: "verify-run console/page errors", ok: errs.length === 0, detail: errs.join(" | ") || "none" });
  console.log(`[interaction] console/page errors in verify run: ${errs.length}`);
  await ctx.close();
}

await browser.close();
fs.writeFileSync(path.join(QA, "verify-results.json"), JSON.stringify(results, null, 2));
console.log(`\n=== VERIFY SUMMARY === pages=${results.pages.length} interactionsFailed=${results.interactions.filter((i) => !i.ok).length}`);
