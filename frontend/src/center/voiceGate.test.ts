import { expect, it } from "vitest";
import { voiceGate } from "./voiceGate";
const quiet = Uint8Array.of(128, 128),
  loud = Uint8Array.of(110, 146);
it("discards silence and isolated sounds", () => {
  const sample = voiceGate(0);
  expect(sample(loud, 100)).toBe("listen");
  expect(sample(quiet, 2000)).toBe("listen");
  expect(sample(quiet, 30000)).toBe("discard");
});
it("waits for a full second of silence", () => {
  const sample = voiceGate(0);
  for (const t of [65, 130, 195]) sample(loud, t);
  expect(sample(quiet, 1194)).toBe("listen");
  expect(sample(quiet, 1195)).toBe("submit");
});
