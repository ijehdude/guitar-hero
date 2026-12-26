import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn, type ChildProcess } from "node:child_process";

const PORT = 18000 + (process.pid % 2000), TOKEN = "test-token", APP = "https://app.example";
let host: ChildProcess, dir = "", log = "";

/** Sends the path exactly as written, which fetch would tidy up first. */
const raw = (p: string, opts: { method?: string; headers?: Record<string, string> } = {}) => new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((ok, no) => {
  const r = http.request({ port: PORT, path: p, method: opts.method ?? "GET", headers: opts.headers }, (res) => { const b: Buffer[] = []; res.on("data", (c: Buffer) => b.push(c)); res.on("end", () => ok({ status: res.statusCode!, headers: res.headers, body: Buffer.concat(b) })); });
  r.on("error", no);
  r.end();
});
const t = `token=${TOKEN}`;

before(async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "fretstorm-host-"));
  dir = path.join(root, "music");
  fs.mkdirSync(dir);
  fs.mkdirSync(path.join(root, "music-private"));
  fs.writeFileSync(path.join(root, "secret.mp3"), "outside");
  fs.writeFileSync(path.join(root, "music-private", "x.mp3"), "outside");
  fs.writeFileSync(path.join(dir, ".host.json"), JSON.stringify({ token: TOKEN }));
  fs.writeFileSync(path.join(dir, "A & B - Café #1.mp3"), "0123456789");
  fs.writeFileSync(path.join(dir, "Tone.flac"), "flac");
  fs.writeFileSync(path.join(dir, "notes.txt"), "private");
  fs.writeFileSync(path.join(root, "elsewhere.mp3"), "linked");
  fs.symlinkSync(path.join(root, "elsewhere.mp3"), path.join(dir, "Linked - Song.mp3"));
  fs.symlinkSync(path.join(root, "gone.mp3"), path.join(dir, "Dead - Link.mp3"));
  fs.symlinkSync(path.join(root, "music-private"), path.join(dir, "Folder.mp3"));
  host = spawn(process.execPath, [path.resolve(import.meta.dirname, "../../tools/library-host.mjs")], { env: { ...process.env, MUSIC_DIR: dir, HOST_PORT: String(PORT), NO_TUNNEL: "1", APP_URL: APP, PUBLIC_URL: "https://perm.example" }, stdio: ["ignore", "pipe", "pipe"] });
  host.stdout!.on("data", (d) => { log += d; });
  host.stderr!.on("data", (d) => { log += d; });
  for (let i = 0; i < 100; i++) { try { await raw("/health"); return; } catch { await new Promise((r) => setTimeout(r, 40)); } }
  throw new Error(`host did not start: ${log}`);
});
after(() => { host.kill(); fs.rmSync(path.dirname(dir), { recursive: true, force: true }); });

test("nothing without the token", async () => {
  for (const p of ["/manifest", "/health", "/audio/Tone.flac", `/manifest?token=${TOKEN}x`, "/manifest?token="]) assert.equal((await raw(p)).status, 403, p);
  assert.equal((await raw("/manifest", { headers: { Authorization: `Bearer ${TOKEN}` } })).status, 200);
});

test("lists music and only music", async () => {
  const r = await raw(`/manifest?${t}`);
  assert.deepEqual(JSON.parse(r.body.toString()), { files: ["A & B - Café #1.mp3", "Linked - Song.mp3", "Tone.flac"] }, "links that lead to a file count, others do not");
  assert.equal((await raw(`/audio/${encodeURIComponent("Linked - Song.mp3")}?${t}`)).body.toString(), "linked");
  assert.equal(r.headers["access-control-allow-origin"], APP);
});

test("streams whole files and parts of them", async () => {
  const url = `/audio/${encodeURIComponent("A & B - Café #1.mp3")}?${t}`;
  const whole = await raw(url);
  assert.equal(whole.body.toString(), "0123456789");
  assert.equal(whole.headers["content-type"], "audio/mpeg");
  for (const [range, body, want] of [["bytes=2-4", "234", "bytes 2-4/10"], ["bytes=7-", "789", "bytes 7-9/10"], ["bytes=-3", "789", "bytes 7-9/10"], ["bytes=8-99", "89", "bytes 8-9/10"]]) {
    const r = await raw(url, { headers: { Range: range } });
    assert.equal(r.status, 206, range);
    assert.equal(r.body.toString(), body, range);
    assert.equal(r.headers["content-range"], want);
  }
  assert.equal((await raw(url, { headers: { Range: "bytes=50-60" } })).status, 416);
  const head = await raw(url, { method: "HEAD" });
  assert.equal(head.headers["content-length"], "10");
  assert.equal(head.body.length, 0);
});

test("cannot be talked into anything else", async () => {
  for (const p of ["../secret.mp3", "..%2Fsecret.mp3", "%2e%2e%2fsecret.mp3", "..%2Fmusic-private%2Fx.mp3", ".host.json", "notes.txt", "%00.mp3", encodeURIComponent(path.join(path.dirname(dir), "secret.mp3"))]) {
    const r = await raw(`/audio/${p}?${t}`);
    assert.ok(r.status === 404 || r.status === 400, `${p}: ${r.status}`);
    assert.ok(!r.body.toString().includes("outside") && !r.body.toString().includes(TOKEN));
  }
  assert.equal((await raw(`/manifest?${t}`, { method: "POST" })).status, 405);
});

test("survives broken requests", async () => {
  for (const p of [`/audio/%E0%A4%A?${t}`, `//?${t}`, `/%?${t}`, "/audio/"]) assert.ok((await raw(p)).status >= 400, p);
  assert.equal((await raw(`/health?${t}`)).status, 200, "still running");
});

test("answers the browser's preflight", async () => {
  const r = await raw("/manifest", { method: "OPTIONS", headers: { Origin: APP, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "range" } });
  assert.equal(r.status, 204);
  assert.match(String(r.headers["access-control-allow-headers"]), /range/i);
});

test("keeps the token out of the log", () => {
  assert.match(log, /host:pair/);
  assert.ok(!log.includes(TOKEN), "the log must not hold the key");
});

/** Runs a second host on its own folder until it stops, or for a moment. */
async function brief(files: Record<string, string>, spoil = (_dir: string) => {}, env: Record<string, string> = {}) {
  const own = fs.mkdtempSync(path.join(os.tmpdir(), "fretstorm-host-")), config = path.join(own, ".host.json");
  for (const [f, text] of Object.entries(files)) fs.writeFileSync(path.join(own, f), text);
  spoil(own);
  const p = spawn(process.execPath, [path.resolve(import.meta.dirname, "../../tools/library-host.mjs")], { env: { ...process.env, MUSIC_DIR: own, HOST_PORT: String(PORT + 2000), NO_TUNNEL: "", APP_URL: APP, PUBLIC_URL: "https://new.example", ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let said = "";
  const code = await new Promise<number | "running" | "silent" | null>((ok) => {
    p.on("close", ok);
    setTimeout(() => ok("silent"), 8000).unref();
    for (const out of [p.stdout!, p.stderr!]) out.on("data", (d) => { said += d; if (said.includes("host:pair")) ok("running"); });
  });
  p.kill();
  const left = fs.readFileSync(config, "utf8"), others = fs.readdirSync(own);
  fs.rmSync(own, { recursive: true, force: true });
  return { code, said, left, others };
}

test("a damaged config is left for its owner to repair, not replaced with a new key", async () => {
  const r = await brief({ ".host.json": '{"token":"abc' });
  assert.equal(r.code, 1);
  assert.match(r.said, /damaged/);
  assert.equal(r.left, '{"token":"abc');
  assert.ok(!r.said.includes("abc"));
});

test("the config is changed in one step, or not at all", async () => {
  const good = await brief({ ".host.json": JSON.stringify({ token: "abc", mine: 1 }) });
  assert.equal(good.code, "running");
  assert.deepEqual(JSON.parse(good.left), { token: "abc", mine: 1, lastUrl: "https://new.example" });
  assert.deepEqual(good.others, [".host.json"]);
  const bad = await brief({ ".host.json": JSON.stringify({ token: "abc" }) }, (d) => fs.mkdirSync(path.join(d, ".host.json.new", "x"), { recursive: true })); // nowhere to write
  assert.equal(bad.code, "running", "the music still plays");
  assert.deepEqual(JSON.parse(bad.left), { token: "abc" });
});

test("a tunnel that will not open stops the host, so that it is started again", async () => {
  const tools = fs.mkdtempSync(path.join(os.tmpdir(), "fretstorm-tools-")), tool = path.join(tools, "cloudflared");
  const config = { ".host.json": JSON.stringify({ token: "abc", lastUrl: "https://old.example" }) }, env = { PUBLIC_URL: "", PATH: tools };
  try {
    fs.writeFileSync(tool, "#!/bin/sh\necho 'no connection' >&2\nexit 1\n", { mode: 0o755 });
    const offline = await brief(config, undefined, env);
    assert.equal(offline.code, 1);
    assert.match(offline.said, /could not be opened \(1\)/);
    fs.writeFileSync(tool, "#!/bin/sh\necho 'https://some-words.trycloudflare.com'\nexec /bin/sleep 20\n", { mode: 0o755 });
    const online = await brief(config, undefined, env);
    assert.equal(online.code, "running");
    assert.equal(JSON.parse(online.left).lastUrl, "https://some-words.trycloudflare.com");
  } finally { fs.rmSync(tools, { recursive: true, force: true }); }
});
