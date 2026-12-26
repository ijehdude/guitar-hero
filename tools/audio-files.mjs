/** Listing and streaming a folder of music, safely. Shared by the dev server and the library host. */
import fs from "node:fs";
import path from "node:path";

const TYPES = { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".ogg": "audio/ogg", ".opus": "audio/ogg", ".wav": "audio/wav", ".flac": "audio/flac" };
const typeOf = (name) => TYPES[path.extname(name).toLowerCase()];

/** Links count too, if they lead to a file: not everybody wants two copies of their music. */
const isFile = (dir, f) => { if (!f.isSymbolicLink()) return f.isFile(); try { return fs.statSync(path.join(dir, f.name)).isFile(); } catch { return false; } };

export function listAudio(dir) {
  try { return fs.readdirSync(dir, { withFileTypes: true }).filter((f) => !f.name.startsWith(".") && typeOf(f.name) && isFile(dir, f)).map((f) => f.name).sort(); }
  catch { return []; }
}

/**
 * Sends one file, or the part of it that was asked for. `encoded` is the name as it stood in the URL.
 * Only names that are in the listing can match, so no path can reach outside the folder.
 */
export function sendAudio(req, res, dir, encoded) {
  let name;
  try { name = decodeURIComponent(encoded); } catch { return end(res, 400, "bad name"); }
  // The same accented letter can be stored in two ways, so compare the settled form.
  const file = listAudio(dir).find((f) => f === name) ?? listAudio(dir).find((f) => f.normalize("NFC") === name.normalize("NFC"));
  if (!file) return end(res, 404, "not found");

  const at = path.join(dir, file);
  let size;
  try { size = fs.statSync(at).size; } catch { return end(res, 404, "not found"); }
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Content-Type", typeOf(file));
  let start = 0, stop = size - 1;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = Number(m[1]); if (m[2]) stop = Math.min(stop, Number(m[2])); }
    else start = Math.max(0, size - Number(m[2])); // the last so many bytes
    if (start > stop) { res.setHeader("Content-Range", `bytes */${size}`); return end(res, 416, ""); }
    res.statusCode = 206;
    res.setHeader("Content-Range", `bytes ${start}-${stop}/${size}`);
  }
  res.setHeader("Content-Length", size ? stop - start + 1 : 0);
  if (req.method === "HEAD" || !size) return res.end();
  const s = fs.createReadStream(at, { start, end: stop });
  s.on("error", () => res.destroy());
  res.on("close", () => s.destroy());
  s.pipe(res);
}

function end(res, code, text) { res.statusCode = code; res.end(text); }
