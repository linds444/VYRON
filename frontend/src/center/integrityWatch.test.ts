// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { maxAlerts, parseAlerts } from "./IntegrityWatch";

describe("integrity alert storage", () => {
  const at = "2026-02-01T00:00:00.000Z";
  it("restores bounded summaries without file names, paths, or hashes", () => {
    const records = Array.from({ length: 35 }, () => ({
      at,
      state: "changed",
      path: "/private",
      digest: "secret",
    }));
    const parsed = parseAlerts(JSON.stringify(records));
    expect(parsed).toHaveLength(maxAlerts);
    expect(parsed[0]).toEqual({ at, state: "changed" });
  });
  it("rejects invalid and non-alert states", () => {
    expect(parseAlerts("{")).toEqual([]);
    expect(parseAlerts(JSON.stringify([
      { at, state: "unchanged" },
      { at: "unknown", state: "changed" },
      { at, state: "unavailable" },
    ]))).toEqual([{ at, state: "unavailable" }]);
  });
});
