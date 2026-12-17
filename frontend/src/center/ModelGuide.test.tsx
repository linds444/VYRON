// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ModelGuide } from "./ModelGuide";

const api = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  fetchRecommendedModel: vi.fn(),
  localServer: vi.fn(),
}));
vi.mock("../lib/api", () => ({
  apiFetch: api.apiFetch,
  fetchRecommendedModel: api.fetchRecommendedModel,
}));
vi.mock("./Media", () => ({ localServer: api.localServer }));

let host: HTMLDivElement;
let root: Root;
const button = (label: string) =>
  Array.from(host.querySelectorAll("button")).find((el) => el.textContent === label)!;
const model = (loaded: boolean) => ({
  name: "tiny:1", loaded, bytes: 128, context: loaded ? 4096 : null,
  vram: loaded ? 2048 : null, quantization: "Q4",
});
const json = (value: object) => ({ ok: true, json: async () => value });

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  api.fetchRecommendedModel.mockResolvedValue({});
  api.localServer.mockReturnValue(true);
  host = document.createElement("div");
  root = createRoot(host);
  await act(async () => root.render(<ModelGuide />));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

it("only warms after a click, reports Ollama confirmation, and requires confirmation to unload", async () => {
  api.apiFetch
    .mockResolvedValueOnce(json({ models: [model(false)] }))
    .mockResolvedValueOnce(json({ ...model(true), model: "tiny:1", outcome: "verified", load_ms: 42 }))
    .mockResolvedValueOnce(json({ ...model(false), model: "tiny:1", outcome: "verified", load_ms: null }));
  expect(api.apiFetch).not.toHaveBeenCalled();
  await act(async () => button("Refresh local inventory").click());
  await act(async () => button("Warm tiny:1").click());
  expect(api.apiFetch).toHaveBeenNthCalledWith(2, "/v1/center/models/lifecycle", expect.objectContaining({
    method: "POST",
    redirect: "error",
    body: JSON.stringify({ model: "tiny:1", action: "warm" }),
  }));
  expect(host.querySelector('[role="status"]')?.textContent).toContain("reported 42 ms");
  await act(async () => button("Unload tiny:1").click());
  expect(api.apiFetch).toHaveBeenCalledTimes(2);
  await act(async () => button("Cancel").click());
  expect(api.apiFetch).toHaveBeenCalledTimes(2);
  await act(async () => button("Unload tiny:1").click());
  await act(async () => button("Confirm unload").click());
  expect(api.apiFetch).toHaveBeenNthCalledWith(3, "/v1/center/models/lifecycle", expect.objectContaining({
    body: JSON.stringify({ model: "tiny:1", action: "unload" }),
  }));
  expect(button("Warm tiny:1").disabled).toBe(false);
});

it("blocks uncertain repeat commands until inventory refresh and never sends to a remote VYRON server", async () => {
  api.apiFetch.mockResolvedValueOnce(json({ models: [model(false)] }))
    .mockRejectedValueOnce(new Error("timeout"));
  await act(async () => button("Refresh local inventory").click());
  await act(async () => button("Warm tiny:1").click());
  expect(button("Warm tiny:1").disabled).toBe(true);
  expect(host.querySelector('[role="status"]')?.textContent).toContain("did not confirm");
  api.localServer.mockReturnValue(false);
  await act(async () => button("Refresh local inventory").click());
  expect(api.apiFetch).toHaveBeenCalledTimes(2);
  expect(host.querySelector('[role="status"]')?.textContent).toContain("loopback");
});
