// Poll only the visible surface, never overlap a previous request, and cancel
// in-flight work when the webview is hidden, navigated away, or torn down.
export function pollWhileVisible(
  task: (signal: AbortSignal) => Promise<unknown>,
  intervalMs: number,
  page: Document = document,
): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let job: AbortController | undefined;

  function pause() {
    clearTimeout(timer);
    timer = undefined;
    job?.abort();
  }

  function tick() {
    if (stopped || page.hidden || job) return;
    clearTimeout(timer);
    timer = undefined;
    const current = new AbortController();
    job = current;
    void Promise.resolve()
      .then(() => {
        if (!current.signal.aborted) return task(current.signal);
      })
      .catch(() => undefined)
      .finally(() => {
        job = undefined;
        if (!stopped && !page.hidden) {
          if (current.signal.aborted) tick();
          else timer = setTimeout(tick, intervalMs);
        }
      });
  }

  function visibilityChanged() {
    if (page.hidden) pause();
    else tick();
  }

  page.addEventListener("visibilitychange", visibilityChanged);
  tick();
  return () => {
    stopped = true;
    page.removeEventListener("visibilitychange", visibilityChanged);
    pause();
  };
}
