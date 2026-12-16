// @vitest-environment jsdom
import { expect, it } from "vitest";
import { diff } from "./Integrity";
it("distinguishes missing, added and modified paths", () => {
  expect(
    diff(
      { old: "a", keep: "a", edit: "x" },
      { keep: "a", edit: "y", copy: "a" },
    ),
  ).toEqual({ added: ["copy"], removed: ["old"], changed: ["edit"], total: 3 });
});
