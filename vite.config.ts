import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import { listAudio, sendAudio } from "./tools/audio-files.mjs";

/**
 * Your own music from ./private_audio, on your own machine, while `npm run dev` is running.
 * `apply: "serve"` keeps it out of every build, so nothing in that folder can reach the public site.
 */
function privateAudio(): Plugin {
  const dir = path.resolve(import.meta.dirname, "private_audio");
  return {
    name: "fretstorm-private-audio",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__private_audio_manifest", (_req, res) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ files: listAudio(dir) }));
      });
      server.middlewares.use("/__private_audio/", (req, res) => sendAudio(req, res, dir, (req.url ?? "").split("?")[0].replace(/^\//, "")));
    },
  };
}

/** Tells the offline helper which files make up this version. */
function offlineList(): Plugin {
  let out = "";
  return {
    name: "fretstorm-offline-list",
    apply: "build",
    configResolved(c) { out = path.resolve(c.root, c.build.outDir); },
    writeBundle() {
      const sw = path.join(out, "sw.js"), files = [...fs.readdirSync(path.join(out, "assets")).map((f) => `assets/${f}`), ...fs.readdirSync(path.resolve(import.meta.dirname, "public")).filter((f) => f !== "sw.js" && !f.startsWith("."))].sort();
      const text = fs.readFileSync(sw, "utf8"), filled = text.replace("const FILES = [];", `const FILES = ${JSON.stringify(files)};`);
      if (filled === text) throw new Error("sw.js has no list of files to fill in");
      fs.writeFileSync(sw, filled);
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [privateAudio(), offlineList()],
  worker: { format: "es" },
  build: { target: "es2022", chunkSizeWarningLimit: 800 },
});
