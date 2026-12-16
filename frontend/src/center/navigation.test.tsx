// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router";
import { CommandPalette } from "../components/CommandPalette";
import { modules } from "./Shell";
import { useAppStore } from "../lib/store";

it("offers every module once and opens a keyboard match even without models", async () => {
  expect(new Set(modules.map(([p]) => p)).size).toBe(14);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(
    document.body.appendChild(document.createElement("div")),
  );
  function Current() {
    return <output>{useLocation().pathname}</output>;
  }
  try {
    await act(async () =>
      root.render(
        <MemoryRouter>
          <Current />
          <CommandPalette />
        </MemoryRouter>,
      ),
    );
    const field = document.querySelector("input")!;
    function type(text: string) {
      act(() => {
        Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          "value",
        )!.set!.call(field, text);
        field.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    function key(key: string) {
      act(() => {
        field.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true }),
        );
      });
    }
    type("unmatched");
    key("ArrowDown");
    key("Enter");
    expect(document.querySelector("output")!.textContent).toBe("/");
    type("memory");
    key("ArrowUp");
    key("Enter");
    expect(document.querySelector("output")!.textContent).toBe("/memory");
    expect(useAppStore.getState().commandPaletteOpen).toBe(false);
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
