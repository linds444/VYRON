// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { operation, Operator, OperatorStatus, run, stopNative } from "./Operator";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => {}) }));

let root: Root;
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  root = createRoot(document.body.appendChild(document.createElement("div")));
  vi.mocked(invoke).mockImplementation(async (command) =>
    command === "operator_blocks" ? [] : { output: "Native verification", elapsed_ms: 2 },
  );
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  operation.setState(operation.getInitialState(), true);
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

it("requires a fresh assisted request per fixed TextEdit action", async () => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("MacIntel");
  await act(async () => root.render(<MemoryRouter><Operator /></MemoryRouter>));
  const calls = () => vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "run_operator");
  function button(name: string) {
    return [...document.querySelectorAll("button")].find((item) => item.textContent === name)!;
  }
  const type = button("Insert fixed sample in a new TextEdit document");
  const scroll = button("Scroll TextEdit down");
  expect(type.disabled).toBe(true);
  expect(scroll.disabled).toBe(true);
  await act(() => type.click());
  expect(calls()).toHaveLength(0);
  act(() => operation.setState({ assisted: true }));
  await act(async () => type.click());
  expect(calls()).toEqual([["run_operator", { action: "editor.type.sample", assisted: true }]]);
  await act(async () => scroll.click());
  expect(calls()[1]).toEqual(["run_operator", { action: "editor.scroll.next", assisted: true }]);
});

it("does not render or dispatch TextEdit actions on Windows", async () => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
  operation.setState({ assisted: true });
  await act(async () => root.render(<MemoryRouter><Operator /></MemoryRouter>));
  expect(document.body.textContent).toContain("Insert fixed sample in a blank Notepad document");
  expect(document.body.textContent).not.toContain("Scroll TextEdit down");
  await run("editor.scroll.next");
  expect(invoke).not.toHaveBeenCalledWith("run_operator", expect.anything());
});

it("requests independent native approval for each Windows editor action", async () => {
  vi.spyOn(navigator, "platform", "get").mockReturnValue("Win32");
  await act(async () => root.render(<MemoryRouter><Operator /></MemoryRouter>));
  const calls = () => vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "run_operator");
  const type = [...document.querySelectorAll("button")].find((b) => b.textContent === "Insert fixed sample in a blank Notepad document")!;
  const scroll = [...document.querySelectorAll("button")].find((b) => b.textContent === "Scroll Notepad down")!;
  expect(type.disabled).toBe(true);
  expect(scroll.disabled).toBe(true);
  await act(() => type.click());
  expect(calls()).toHaveLength(0);
  act(() => operation.setState({ assisted: true }));
  await act(async () => type.click());
  await act(async () => scroll.click());
  expect(calls()).toEqual([
    ["run_operator", { action: "notepad.type.sample", assisted: true }],
    ["run_operator", { action: "notepad.scroll.next", assisted: true }],
  ]);
});

it("reports native approval and leaves manual takeover directly focusable", async () => {
  let settle!: (value: unknown) => void;
  vi.mocked(invoke).mockImplementation((command) =>
    command === "run_operator" ? new Promise((resolve) => { settle = resolve; }) : Promise.resolve(),
  );
  await act(async () => root.render(<OperatorStatus stop={stopNative} />));
  expect(listen).toHaveBeenCalledWith("vyron-stop", stopNative);
  let job!: ReturnType<typeof run>;
  act(() => { job = run("accessibility.inspect"); });
  const overlay = document.querySelector("aside[aria-label='Live operation']")!;
  expect(overlay.querySelector("[role='status']")?.textContent).toContain("Awaiting approval");
  const stop = overlay.querySelector("button")!;
  expect(stop.textContent).toBe("Stop and take over");
  stop.focus();
  expect(document.activeElement).toBe(stop);
  act(() => stop.click());
  expect(overlay.querySelector("[role='status']")?.textContent).toContain("already issued actions");
  await act(async () => {
    settle({ output: "Late result", elapsed_ms: 2 });
    await job;
  });
  expect(operation.getState().result).toBeUndefined();
  expect(document.querySelector(".ops")).toBeNull();
});
