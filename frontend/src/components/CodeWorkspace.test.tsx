// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CodeWorkspace from "./CodeWorkspace";
import { DEFAULT_FILE } from "./codeWorkspaceModel";
import { runWorkbenchCompiler } from "./codeWorkspaceWorkerClient";

vi.mock("../lib/api", () => ({
  getBase: () => "http://127.0.0.1:8000",
  authHeaders: (value: unknown) => value,
}));
vi.mock("./codeWorkspaceWorkerClient", () => ({ runWorkbenchCompiler: vi.fn() }));
let root: Root;
const revised = "let revised: number = 10;";
const reply = () => ({
  ok: true,
  json: async () => ({ choices: [{ message: { content: JSON.stringify({ source: revised }) } }] }),
});
const button = (label: string) => Array.from(document.querySelectorAll("button")).find((el) => el.textContent === label)!;
const buffer = () => document.querySelector<HTMLTextAreaElement>("#vyron-code-source")!;
function enter(id: string, value: string) {
  const el = document.querySelector<HTMLTextAreaElement>(id)!;
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply()));
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<CodeWorkspace />));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it("compiles only after a click and renders its editable-buffer result separately", async () => {
  expect(runWorkbenchCompiler).not.toHaveBeenCalled();
  vi.mocked(runWorkbenchCompiler).mockResolvedValue({ diagnostics: [], output: "let emitted = 0;" });
  await act(async () => button("Compile").click());
  expect(runWorkbenchCompiler).toHaveBeenCalledWith(DEFAULT_FILE, expect.any(AbortSignal));
  expect(document.querySelector("pre[aria-label='Compiled JavaScript']")?.textContent).toBe("let emitted = 0;");
  expect(buffer().value).toBe(DEFAULT_FILE.text);
});

it("only sends to a local model on request; review, accept, and undo are separate actions", async () => {
  expect(fetch).not.toHaveBeenCalled();
  expect(button("Request proposal").disabled).toBe(true);
  act(() => enter("#vyron-code-request", "Replace with a numeric example"));
  await act(async () => button("Request proposal").click());
  const [url, init] = vi.mocked(fetch).mock.calls[0];
  expect(url).toBe("http://127.0.0.1:8000/v1/chat/completions");
  expect(init).toMatchObject({ credentials: "omit", redirect: "error" });
  expect(JSON.parse(String(init?.body))).toMatchObject({ model: "vyron-local-auto", local_task: "coding", agent_mode: "direct", stream: false });
  expect(buffer().value).toBe(DEFAULT_FILE.text);
  expect(document.querySelector(".vy-code-added")?.textContent).toBe(revised);
  act(() => button("Apply to buffer").click());
  expect(buffer().value).toBe(revised);
  act(() => button("Undo last accepted proposal").click());
  expect(buffer().value).toBe(DEFAULT_FILE.text);
});

it("never applies stale proposals after the buffer changed while the model was working", async () => {
  let resolve!: (value: unknown) => void;
  vi.mocked(fetch).mockImplementation(() => new Promise((fulfill) => { resolve = fulfill as typeof resolve; }));
  act(() => enter("#vyron-code-request", "Replace with an example"));
  act(() => button("Request proposal").click());
  act(() => enter("#vyron-code-source", "let userEdits = true;"));
  await act(async () => resolve(reply()));
  expect(buffer().value).toBe("let userEdits = true;");
  expect(button("Apply to buffer")).toBeUndefined();
  expect(document.querySelector("[role='status']")?.textContent).toContain("Source changed");
});

it("cancels pending proposals on VYRON stop and ignores late replies", async () => {
  let resolve!: (value: unknown) => void;
  vi.mocked(fetch).mockImplementation(() => new Promise((fulfill) => { resolve = fulfill as typeof resolve; }));
  act(() => enter("#vyron-code-request", "Replace with an example"));
  act(() => button("Request proposal").click());
  act(() => window.dispatchEvent(new Event("vyron-stop")));
  expect(vi.mocked(fetch).mock.calls[0][1]?.signal?.aborted).toBe(true);
  await act(async () => resolve(reply()));
  expect(button("Apply to buffer")).toBeUndefined();
  expect(buffer().value).toBe(DEFAULT_FILE.text);
});
