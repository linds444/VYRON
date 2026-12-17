// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { pollWhileVisible } from "./visiblePolling";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("cancels an active refresh, does not poll hidden, and refreshes on return", async () => {
  vi.useFakeTimers();
  let hidden = false;
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  const signals: AbortSignal[] = [];
  let resolve!: () => void;
  const task = vi.fn((signal: AbortSignal) => {
    signals.push(signal);
    return new Promise<void>((done) => { resolve = done; });
  });
  const stop = pollWhileVisible(task, 5000);
  try {
    await vi.advanceTimersByTimeAsync(0);
    expect(task).toHaveBeenCalledTimes(1);
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(signals[0].aborted).toBe(true);
    resolve();
    await vi.advanceTimersByTimeAsync(30000);
    expect(task).toHaveBeenCalledTimes(1);
    hidden = false;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(0);
    expect(task).toHaveBeenCalledTimes(2);
    stop();
    expect(signals[1].aborted).toBe(true);
    resolve();
    await vi.advanceTimersByTimeAsync(30000);
    expect(task).toHaveBeenCalledTimes(2);
  } finally {
    stop();
  }
});

it("does not overlap a slow refresh", async () => {
  vi.useFakeTimers();
  vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  const task = vi.fn(() => new Promise<void>((done) => setTimeout(done, 20000)));
  const stop = pollWhileVisible(task, 5000);
  try {
    await vi.advanceTimersByTimeAsync(24999);
    expect(task).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(2);
  } finally {
    stop();
  }
});
