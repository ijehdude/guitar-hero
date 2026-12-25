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

export default defineConfig({
  base: "./",
  plugins: [privateAudio()],
  worker: { format: "es" },
  build: { target: "es2022", chunkSizeWarningLimit: 800 },
});
