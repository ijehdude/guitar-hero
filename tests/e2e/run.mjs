/**
 * Runs the browser tests against the finished build, a few at a time, each in its own process.
 *   npm run test:e2e              all of them
 *   npm run test:e2e -- touch     only those whose name contains "touch"
 *   BASE_URL=https://… node tests/e2e/run.mjs keys    against a deployed copy
 */
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { preview } from "vite";

const here = import.meta.dirname, AT_ONCE = Number(process.env.AT_ONCE ?? 4), LIMIT = Number(process.env.LIMIT ?? 480); // seconds for one file
if (process.argv[2] === "--one") {
  const { default: run } = await import(path.join(here, process.argv[3]));
  try { await run(); process.exit(0); } catch (e) { console.error(e.stack ?? e); process.exit(1); }
}
/** The longest go first, so that nothing long is left running alone at the end. */
const LONG = ["touch", "keys", "guitar", "lesson", "practice", "offline"];
const rank = (f) => { const i = LONG.findIndex((l) => f.startsWith(l)); return i < 0 ? LONG.length : i; };
const want = process.argv.slice(2), files = fs.readdirSync(here).filter((f) => f.endsWith(".test.mjs") && (!want.length || want.some((w) => f.includes(w)))).sort((a, b) => rank(a) - rank(b));
const server = process.env.BASE_URL ? null : await preview({ root: path.join(here, "../.."), preview: { port: 4180, strictPort: true }, logLevel: "error" });
let failed = 0;
const one = (f) => new Promise((done) => {
  const t0 = Date.now(), p = spawn(process.execPath, [import.meta.filename, "--one", f], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", (d) => { out += d; }); p.stderr.on("data", (d) => { out += d; });
  let late = false;
  const timer = setTimeout(() => { late = true; out = `took longer than ${LIMIT} s\n${out}`; p.kill("SIGTERM"); setTimeout(() => p.kill("SIGKILL"), 10000).unref(); }, LIMIT * 1000); // the first lets it close its browser
  p.on("exit", (code) => { clearTimeout(timer); const bad = late || code !== 0; if (bad) failed++; console.log(`${bad ? "✗" : "✓"} ${f.replace(".test.mjs", "")} ${((Date.now() - t0) / 1000).toFixed(1)}s${bad ? "\n" + out.split("\n").slice(0, 14).join("\n") : ""}`); done(); });
});
await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let f = files.shift(); f; f = files.shift()) await one(f); }));
await server?.close();
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
