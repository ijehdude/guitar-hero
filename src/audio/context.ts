/** The one AudioContext, opened on the first touch as browsers require. */
let ctx: AudioContext | null = null;
let out: GainNode | null = null;

export function audio(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext({ latencyHint: "interactive" });
    out = ctx.createGain();
    // A last safety net against clipping when effects pile on top of a loud master.
    const limit = ctx.createDynamicsCompressor();
    limit.threshold.value = -2; limit.knee.value = 2; limit.ratio.value = 12; limit.attack.value = 0.002; limit.release.value = 0.08;
    out.connect(limit).connect(ctx.destination);
  }
  return ctx;
}

export function master(): GainNode { audio(); return out!; }

export function setVolume(v: number): void {
  if (!ctx) return;
  out!.gain.setTargetAtTime(v * v, ctx.currentTime, 0.02);
}

/** Call from a user gesture. Safe to call often. */
export async function unlock(): Promise<void> {
  const c = audio();
  // On iPhone this keeps the music playing with the ring switch on silent.
  const session = (navigator as { audioSession?: { type: string } }).audioSession;
  if (session && session.type !== "playback") try { session.type = "playback"; } catch { /* older Safari */ }
  if (c.state !== "running") await c.resume().catch(() => {});
}
