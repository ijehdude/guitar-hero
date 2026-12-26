/**
 * Streams the music in ./private_audio from this computer to your own phone.
 *
 *   npm run host         start it, and show the pairing code
 *   npm run host:pair    show the pairing code of the host that is already running
 *
 * The app itself is a public page. The music never is: it goes from here to the phone and
 * is not uploaded anywhere. Every request must carry a secret token, which lives in
 * private_audio/.host.json and travels to the phone behind the # of the pairing link, a part
 * of the address that browsers never send to a server.
 *
 * Reaching the phone: with PUBLIC_URL (or "publicUrl" in .host.json) set to a permanent
 * address, you pair once for good. Otherwise, if `cloudflared` is installed, a temporary HTTPS
 * tunnel is opened. NO_TUNNEL=1 skips that. HOST_PORT, APP_URL and ALLOW_ORIGIN can be set too.
 */
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { listAudio, sendAudio } from "./audio-files.mjs";

const DIR = path.resolve(process.env.MUSIC_DIR || path.join(import.meta.dirname, "..", "private_audio"));
const PORT = Number(process.env.HOST_PORT || 8788);
const APP_URL = (process.env.APP_URL || "https://guitar-hero-fawn.vercel.app").replace(/\/+$/, "");
const ORIGINS = (process.env.ALLOW_ORIGIN || new URL(APP_URL).origin).split(",").map((s) => s.trim()).filter(Boolean);
const CONFIG = path.join(DIR, ".host.json");

/** This file holds the key to every paired phone, so a damaged one is never quietly replaced with a new one. */
function readConfig() {
  let text;
  try { text = fs.readFileSync(CONFIG, "utf8"); } catch (e) { if (e.code === "ENOENT") return {}; throw e; }
  try { return JSON.parse(text) || {}; } catch { throw new Error("the file is damaged. Repair it, or delete it and pair your phones again"); }
}
/** Written beside the old one and swapped in whole, so a full disk cannot leave half a file. */
function saveConfig(patch) {
  const next = `${CONFIG}.new`;
  try { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(next, JSON.stringify({ ...readConfig(), ...patch }, null, 2), { mode: 0o600 }); fs.renameSync(next, CONFIG); return true; }
  catch (e) { console.log(`Could not write ${CONFIG}: ${e.message}`); try { fs.rmSync(next, { force: true }); } catch { /* it can stay */ } return false; }
}

let config;
try { config = readConfig(); } catch (e) { console.log(`Could not read ${CONFIG}: ${e.message}`); process.exit(1); }
const PUBLIC_URL = (process.env.PUBLIC_URL || config.publicUrl || "").replace(/\/+$/, "");

if (process.argv[2] === "pair") {
  const base = PUBLIC_URL || config.lastUrl;
  if (!config.token || !base) { console.log("Nothing to pair with yet. Start the host first: npm run host"); process.exit(1); }
  await showPairing(base);
  process.exit(0);
}

let token = config.token;
if (!token) { token = crypto.randomBytes(24).toString("base64url"); saveConfig({ token }); }

// --- requests ----------------------------------------------------------------

const digest = (s) => crypto.createHash("sha256").update(s).digest();
const secret = digest(token);
const allowed = (given) => crypto.timingSafeEqual(digest(given), secret);

function json(res, value) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(value));
}
function refuse(res, code, text) { res.statusCode = code; res.end(text); }

function handle(req, res) {
  const origin = req.headers.origin;
  res.setHeader("Access-Control-Allow-Origin", origin && ORIGINS.includes(origin) ? origin : ORIGINS[0]);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Range, Authorization");
  res.setHeader("Access-Control-Expose-Headers", "Content-Range, Accept-Ranges, Content-Length, Content-Type");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "GET" && req.method !== "HEAD") return refuse(res, 405, "only GET");

  let url;
  try { url = new URL(req.url ?? "/", "http://localhost"); } catch { return refuse(res, 400, "bad address"); }
  const given = url.searchParams.get("token") || (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!given || !allowed(given)) return refuse(res, 403, "forbidden");

  if (url.pathname === "/health") return json(res, { ok: true, count: listAudio(DIR).length });
  if (url.pathname === "/manifest") return json(res, { files: listAudio(DIR) });
  if (url.pathname.startsWith("/audio/")) return sendAudio(req, res, DIR, url.pathname.slice("/audio/".length));
  refuse(res, 404, "not found");
}

const server = http.createServer((req, res) => {
  // One odd request must never take the music away from everybody else.
  try { handle(req, res); } catch (e) { console.log("request failed:", e.message); if (!res.headersSent) refuse(res, 500, "failed"); else res.destroy(); }
});
server.on("clientError", (_e, socket) => socket.destroy());
server.on("error", (e) => {
  console.log(e.code === "EADDRINUSE" ? `Port ${PORT} is taken, so the host is probably already running. npm run host:pair shows its code.` : e.message);
  process.exit(1);
});

server.listen(PORT, () => {
  console.log(`Fretstorm host: ${listAudio(DIR).length} songs from ${DIR}, on port ${PORT}`);
  if (PUBLIC_URL) { console.log(`Permanent address ${PUBLIC_URL}. Your tunnel must forward it to port ${PORT}.`); reachable(PUBLIC_URL); }
  else if (process.env.NO_TUNNEL) console.log("No tunnel, as asked.");
  else tunnel();
});

// --- pairing -----------------------------------------------------------------

function lanAddress() {
  for (const i of Object.values(os.networkInterfaces()).flat()) if (i && i.family === "IPv4" && !i.internal) return i.address;
  return "localhost";
}

function reachable(base) {
  if (config.lastUrl !== base) saveConfig({ lastUrl: base });
  // The link is a key. Show it to a person at a terminal, but do not leave it lying in a log file.
  if (process.stdout.isTTY) void showPairing(base);
  else console.log("To pair a phone, run: npm run host:pair");
}

async function showPairing(base) {
  const link = `${APP_URL}/#connect=${encodeURIComponent(base)}~${encodeURIComponent(config.token ?? token)}`;
  console.log("\nScan this with your phone's camera, or open the link on it.\n");
  try { (await import("qrcode-terminal")).default.generate(link, { small: true }); } catch { /* the link alone will do */ }
  console.log(`\n${link}\n\nKeep it to yourself: whoever has this link can play your music.\n`);
}

function tunnel() {
  const cf = spawn("cloudflared", ["tunnel", "--url", `http://localhost:${PORT}`], { stdio: ["ignore", "pipe", "pipe"] });
  let found = false, missing = false;
  const look = (chunk) => { const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(String(chunk)); if (m && !found) { found = true; reachable(m[0]); } };
  cf.stdout.on("data", look);
  cf.stderr.on("data", look);
  cf.on("error", () => {
    missing = true;
    console.log("cloudflared is not installed, so there is no secure address to give your phone.");
    console.log("Install it with: brew install cloudflared");
    console.log(`(Phones will not load music over plain http://${lanAddress()}:${PORT} from the secure site.)`);
  });
  cf.on("exit", (code) => {
    if (missing) return;
    console.log(found ? `The tunnel closed (${code}). Stopping, so it can be restarted.` : `The tunnel could not be opened (${code}). Is this computer online? Stopping, so it can be tried again.`);
    process.exit(1);
  });
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { cf.kill(); process.exit(0); });
}
