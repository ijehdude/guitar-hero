/** One job, one worker: resolves with its result, and stops the worker if the player changes their mind. */
export function run<T>(worker: Worker, job: unknown, move: Transferable[] = [], progress?: (p: number) => void, signal?: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const end = () => { signal?.removeEventListener("abort", stop); worker.terminate(); };
    const stop = () => { end(); reject(new DOMException("Cancelled", "AbortError")); };
    if (signal?.aborted) { stop(); return; }
    signal?.addEventListener("abort", stop);
    worker.onmessage = (e: MessageEvent<{ progress?: number; done?: T }>) => {
      if (e.data.done !== undefined) { end(); resolve(e.data.done); }
      else if (e.data.progress !== undefined) progress?.(e.data.progress);
    };
    worker.onerror = (e) => { end(); reject(new Error(e.message || "A background task failed.")); };
    worker.postMessage(job, move);
  });
}
