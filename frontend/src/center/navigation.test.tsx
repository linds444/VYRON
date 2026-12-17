// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MemoryRouter, useLocation } from "react-router";
import { CommandPalette } from "../components/CommandPalette";
import { modules } from "./Shell";
import { useAppStore } from "../lib/store";

it("offers every module once and opens a keyboard match even without models", async () => {
  expect(new Set(modules.map(([p]) => p)).size).toBe(15);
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
    type("code");
    key("Enter");
    expect(document.querySelector("output")!.textContent).toBe("/code");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});

it("finds a conversation by body text without rendering the private match", async () => {
  const { ConversationList } =
    await import("../components/Sidebar/ConversationList");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const previous = useAppStore.getState().conversations;
  try {
    useAppStore.setState({
      conversations: [
        {
          id: "abc",
          title: "Design notes",
          model: "local",
          createdAt: 1,
          updatedAt: 2,
          messages: [
            {
              role: "user",
              id: "message",
              content: "Private teal example",
              timestamp: 1,
            },
          ],
        },
      ],
    });
    await act(async () =>
      root.render(
        <MemoryRouter>
          <ConversationList searchQuery="TEAL" />
        </MemoryRouter>,
      ),
    );
    const html = container.innerHTML;
    expect(html).toContain("Design notes");
    expect(html).not.toContain("Private teal example");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    useAppStore.setState({ conversations: previous });
  }
});
