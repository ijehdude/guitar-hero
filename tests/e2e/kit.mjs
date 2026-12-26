/** Shared by the browser tests: a page that fails on any error, and robots that play with real input events. */
import assert from "node:assert/strict";
import { chromium } from "playwright";

export const BASE = process.env.BASE_URL ?? "http://localhost:4180/";
const ARGS = ["--headless=new", "--ignore-gpu-blocklist", "--enable-gpu", "--autoplay-policy=no-user-gesture-required", ...(process.platform === "darwin" ? ["--use-angle=metal"] : [])];

export async function open({ w = 1280, h = 800, touch = false, hash = "", keep = {} } = {}) {
  const browser = await chromium.launch({ channel: "chromium", args: ARGS });
  const context = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1, ...keep });
  const page = await context.newPage();
  const problems = [], expected = [];
  page.on("pageerror", (e) => problems.push(`page error: ${e.message}`));
  page.on("console", (m) => { if (m.type() === "error" && !expected.some((x) => x.test(m.text() + m.location().url))) problems.push(`console: ${m.text()} ${m.location().url}`); });
  page.setDefaultTimeout(30000);
  await page.goto(`${BASE}?test${hash}`);
  await page.waitForSelector(".tile");
  return {
    browser, context, page, touch, expected,
    /** Errors that are part of the test, such as a server that is meant to be gone. */
    expect: (re) => expected.push(re),
    async close() { await browser.close(); assert.deepEqual(problems, []); },
  };
}

const act = (t, l) => (t.touch ? l.tap() : l.click());
export const press = (t, name) => act(t, t.page.getByRole("button", { name }).first());
export const game = (page, f, arg) => page.evaluate(([src, a]) => new Function("g", "a", `return (${src})(g, a)`)(window.__fretstorm, a), [f.toString(), arg]);

export async function openSong(t, title, difficulty) {
  await act(t, t.page.getByRole("button", { name: title }).first());
  await t.page.waitForSelector(".sheet .go");
  if (difficulty) await t.page.getByRole("radio", { name: difficulty }).check({ force: true });
}
export async function ready(t) { await t.page.waitForFunction(() => document.querySelector(".go") && !document.querySelector(".go.busy"), null, { timeout: 90000 }); } // the band needs every core, and may not have them
export async function onStage(t) { await t.page.waitForFunction(() => window.__fretstorm.show && !document.querySelector(".curtain")); }

/** Plays the chart from `from` with the events a person's keyboard or thumbs would send. */
export async function perform(t, from, { strum = false, skip = 0 } = {}) {
  await t.page.evaluate(([start, strumming, skipEvery, thumbs]) => {
    const s = window.__fretstorm.show, notes = s.gig.chart.notes, stage = document.querySelector(".stage"), codes = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG"];
    if (start !== null) s.seek(start);
    const key = (type, code) => window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
    const touch = (type, lane) => { const b = stage.getBoundingClientRect(); stage.dispatchEvent(new PointerEvent(type, { pointerId: 50 + lane, pointerType: "touch", clientX: b.left + s.lanes[lane] * b.width, clientY: b.top + b.height * 0.82, bubbles: true, cancelable: true })); };
    const down = (l) => (thumbs ? touch("pointerdown", l) : key("keydown", codes[l])), up = (l) => (thumbs ? touch("pointerup", l) : key("keyup", codes[l]));
    let i = notes.findIndex((n) => n.t >= (start ?? s.info.t) + 0.05), ends = [];
    const lift = (t) => { ends = ends.filter((e) => { if (e.at > t) return true; up(e.lane); return false; }); };
    const step = () => {
      if (window.__fretstorm.show !== s || s.info.over) { ends.forEach((e) => up(e.lane)); return; }
      const t = s.info.t;
      if (!s.info.paused) {
        lift(t);
        while (i < notes.length && notes[i].t <= t + 0.012) {
          const n = notes[i++];
          if (skipEvery && i % skipEvery === 0) continue;
          lift(Infinity);
          for (let l = 0; l < 5; l++) if (n.frets >> l & 1) { down(l); ends.push({ lane: l, at: n.t + Math.max(0.05, n.len + 0.03) }); }
          if (strumming && s.judge.state[i - 1] === 0) { key("keydown", "ArrowDown"); key("keyup", "ArrowDown"); }
        }
      }
      setTimeout(step, 3);
    };
    step();
  }, [from, strum, skip, t.touch]);
}

export async function noSideScroll(page, where) {
  const w = await page.evaluate(() => [document.scrollingElement.scrollWidth, innerWidth]);
  assert.ok(w[0] <= w[1], `${where}: page is ${w[0]} wide in a ${w[1]} window`);
}
/** Everything you can press must have a name and be big enough to press. */
export async function pressable(page, where) {
  const bad = await page.evaluate(() => [...document.querySelectorAll("button, input, a[href]")].filter((e) => e.offsetParent && !e.closest("[inert], .sr") && !e.classList.contains("sr")).flatMap((e) => {
    const name = e.getAttribute("aria-label") || e.textContent.trim() || e.labels?.[0]?.textContent.trim() || e.placeholder, b = (e.labels?.[0] ?? e).getBoundingClientRect(), out = [];
    if (!name) out.push(`no name: ${e.outerHTML.slice(0, 90)}`);
    if (b.width < 40 || b.height < 34) out.push(`${Math.round(b.width)}x${Math.round(b.height)}: ${name}`);
    return out;
  }));
  assert.deepEqual(bad, [], where);
}
export { assert };
