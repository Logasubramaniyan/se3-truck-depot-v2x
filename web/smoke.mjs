import { chromium } from "playwright-core";
import { preview } from "vite";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (key) =>
  JSON.parse(fs.readFileSync("public/data/" + key + ".json", "utf8"));
const meta = read("manifest");
for (const season of ["winter", "summer"]) {
  const w = meta[season];
  for (const a of [
    w.times,
    w.price,
    w.solar,
    w.high,
    ...w.mpc.map((m) => m.grid),
  ])
    assert.equal(a.length, 672);
  for (const grid of [600, 1000, 1600])
    for (const out of [0, 1]) {
      const b = read([season, grid, out].join("-"));
      assert.equal(Object.keys(b).length, 18);
      for (const [key, r] of Object.entries(b)) {
        assert.equal(key.split("-")[1], r.mode);
        for (const field of [
          "grid",
          "sell",
          "pv",
          "charge",
          "supply",
          "bc",
          "bd",
          "be",
          "shed",
          "bid",
          "soc",
        ]) {
          assert.equal(r[field].length, 672);
          assert(r[field].every(Number.isFinite));
        }
        for (const k of [
          "peak",
          "high",
          "ready",
          "cost",
          "discharge",
          "revenue",
          "lost",
          "truckOut",
        ])
          assert(Number.isFinite(r[k]));
        assert.equal(r.states.length, 10);
        assert(r.states.every((s) => /^[DPCV]{672}$/.test(s)));
        assert(
          Math.abs(Object.values(r.costs).reduce((a, b) => a + b) - r.cost) <
            0.001,
        );
        assert(
          r.grid.every(
            (g, t) =>
              Math.abs(
                g -
                  r.sell[t] +
                  r.pv[t] +
                  r.supply[t] +
                  r.bd[t] +
                  r.shed[t] -
                  r.charge[t] -
                  r.bc[t] -
                  75,
              ) < 0.005,
          ),
        );
      }
    }
}
console.log("216 dispatches valid");
const server = process.env.SITE
  ? null
  : await preview({
      preview: { host: "127.0.0.1", port: 4183, strictPort: true },
    });
const url = process.env.SITE || "http://127.0.0.1:4183";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const errors = [];
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : 980 },
    });
    page.setDefaultTimeout(30000);
    page.on("response", (r) => {
      if (r.status() >= 400) console.error(r.status(), r.url());
    });
    page.on("requestfailed", (r) => console.error(r.url(), r.failure()));
    page.on("pageerror", (err) => {
      errors.push(err.message);
      console.error(err.message);
    });
    for (const [i, path] of [
      "/",
      "/dispatch",
      "/economics",
      "/resilience",
      "/methodology",
      "/hub",
    ].entries()) {
      await page.goto(url + path, { waitUntil: "domcontentloaded" });
      await page
        .locator(i === 4 ? ".katex" : "canvas")
        .first()
        .waitFor()
        .catch(async (err) => {
          console.error((await page.locator("body").innerText()).slice(0, 250));
          throw err;
        });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(300);
      assert.equal(
        await page.locator("[aria-current]").getAttribute("href"),
        path,
      );
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      if (overflow > 1) errors.push([width, path, overflow]);
      if (!process.env.SITE)
        await page.screenshot({
          path:
            "../docs/" +
            (i === 0 ? "overview" : path.slice(1)) +
            "-" +
            width +
            ".png",
          fullPage: true,
        });
      console.log(width, path, "overflow", overflow);
      if (i === 0) {
        await page.locator(".controls select").nth(0).selectOption("summer");
        await page.locator(".controls select").nth(1).selectOption("600");
        await page.locator(".controls select").nth(2).selectOption("1");
        await page.locator(".controls select").nth(3).selectOption("0.4");
        await page.getByRole("switch").click();
        await page.locator(".card").nth(2).click();
        for (const ext of ["CSV", "JSON"]) {
          const download = page.waitForEvent("download");
          await page.getByRole("button", { name: ext, exact: true }).click();
          const file = await download;
          const raw = fs.readFileSync(await file.path(), "utf8");
          if (ext === "CSV") assert.equal(raw.split("\n").length, 673);
          else {
            const d = JSON.parse(raw);
            assert.equal(d.run.mode, "V2G");
            assert.equal(d.grid, 600);
            assert(d.bess && d.out && d.season === "summer");
          }
        }
      }
      if (i === 1) {
        await page.getByLabel("Time range").selectOption("2");
        await page.getByRole("switch").click();
        await page.locator("canvas").first().hover();
        await page.waitForTimeout(300);
        assert.equal((await page.locator("canvas").count()) >= 3, true);
      }
      if (i === 2) {
        await page.locator(".econ select").selectOption("Ellevio-like");
        await page.locator("input").first().press("ArrowRight");
        await page.getByText("Reset").click();
      }
      if (i === 5) {
        for (const season of ["winter", "summer"]) {
          await page.getByLabel("Study week").selectOption(season);
          for (const name of [
            "Feeder",
            "Sharing",
            "Flexibility",
            "Forecasts",
            "Battery",
          ]) {
            await page.getByRole("button", { name, exact: true }).click();
            if (name === "Feeder")
              for (const target of ["Cost only", "33%", "67%", "Minimum peak"])
                await page
                  .getByRole("button", { name: target, exact: true })
                  .click();
            if (name === "Flexibility")
              for (const duration of ["15", "20", "30", "60", "120", "240"])
                await page.getByLabel("Call duration").selectOption(duration);
            await page.locator(".hub canvas").waitFor();
            assert((await page.locator(".hub tbody tr").count()) >= 3);
            assert(
              !/NaN|undefined/.test(await page.locator(".hub").innerText()),
            );
            assert(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth + 1,
              ),
            );
          }
        }
        const dl = page.waitForEvent("download");
        await page.getByText("Download both weeks").click();
        const studies = JSON.parse(
          fs.readFileSync(await (await dl).path(), "utf8"),
        );
        for (const s of Object.values(studies)) {
          assert.equal(s.trials.length, 18);
          assert.equal(s.grid.external.length, 672);
          assert.equal(Object.keys(s.events).length, 6);
          for (const m of Object.values(s.events))
            for (const calls of Object.values(m))
              assert.equal(calls.length, 24);
        }
      }
      if (i === 4) {
        assert.equal(await page.locator(".katex").count(), 6);
        await page.locator("summary").click();
      }
    }
    await page.locator("nav a").first().click();
    await page
      .locator(".card")
      .first()
      .waitFor()
      .catch(async (err) => {
        console.error((await page.locator("body").innerText()).slice(0, 250));
        throw err;
      });
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server?.close();
}
