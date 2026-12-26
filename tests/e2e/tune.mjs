/** A short stretch of real music as a WAV file, played by the game's own band. Every stretch makes a file of the same size. */
import { renderSong } from "../../src/songs/band.ts";
import { ORIGINALS } from "../../src/songs/originals.ts";

const made = {};
export const music = (from = 8) => (made[from] ??= make(from));
export const silence = async () => { const b = Buffer.from(await music()); return b.fill(0, 44); };
async function make(from) {
  const sr = 44100, { guitar, band } = renderSong(ORIGINALS.find((s) => s.id === "signal-fires"), sr, { from, bars: 12 });
  const n = guitar[0].length, b = Buffer.alloc(44 + n * 4);
  b.write("RIFF", 0); b.writeUInt32LE(36 + n * 4, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round((guitar[c][i] + band[c][i]) * 32767))), 44 + i * 4 + c * 2);
  return b;
}
