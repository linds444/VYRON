// @vitest-environment jsdom
import { it, expect } from "vitest";
import { bindStream, stopStreaming } from "./chatSession";
import { useAppStore } from "../lib/store";
it("cancels beyond the route lifetime and releases completed streams", () => {
  const old = new AbortController();
  bindStream(old, "first")();
  const current = new AbortController();
  const release = bindStream(current, "first");
  stopStreaming();
  expect(old.signal.aborted).toBe(false);
  expect(current.signal.aborted).toBe(true);
  release();
  const pending = new AbortController();
  const finish = bindStream(pending, "first");
  useAppStore.getState().setSelectedModel("other");
  expect(pending.signal.aborted).toBe(true);
  finish();
});
