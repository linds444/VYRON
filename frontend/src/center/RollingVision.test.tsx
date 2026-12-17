// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Vision } from "./Media";
import { rollingComparison, ROLLING_VISION_MS } from "./RollingVision";

let root: Root;
let hidden = false;
const track = { readyState: "live", stop: vi.fn(), onended: null as (() => void) | null };
const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
const openCamera = vi.fn<() => Promise<unknown>>();
const openScreen = vi.fn<() => Promise<unknown>>();
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(document, "hidden", "get").mockImplementation(() => hidden);
  hidden = false;
  track.onended = null;
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: openCamera.mockResolvedValue(stream),
      getDisplayMedia: openScreen.mockResolvedValue(stream),
      enumerateDevices: async () => [],
    },
  });
  root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<MemoryRouter><Vision /></MemoryRouter>));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});
async function click(text: string) {
  const button = Array.from(document.querySelectorAll("button")).find((x) => x.textContent === text);
  expect(button).toBeDefined();
  await act(async () => button!.click());
}
async function authorize() {
  const checkbox = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  await act(async () => checkbox.click());
}

it("erases coarse buffers on advancement and disposal", () => {
  const rolling = rollingComparison();
  const a = Uint8Array.of(24, 1, 40);
  const b = Uint8Array.of(44, 2, 40);
  expect(rolling.observe(a)).toBeNull();
  expect(rolling.observe(b)).toBeCloseTo(1 / 3);
  expect(a).toEqual(Uint8Array.of(0, 0, 0));
  rolling.clear();
  expect(b).toEqual(Uint8Array.of(0, 0, 0));
  expect(rolling.observe(Uint8Array.of(3))).toBeNull();
});
it("selects display only after consent and user action, never shows a snapshot or action", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  await authorize();
  expect(openScreen).not.toHaveBeenCalled();
  await click("Share screen or window");
  expect(openScreen).toHaveBeenCalledWith(expect.objectContaining({ audio: false }));
  expect(document.body.textContent).toContain("LIVE · Local observation");
  expect(document.body.textContent).not.toContain("Take snapshot and stop");
  expect(document.body.textContent).not.toContain("Open Calculator and compare frames");
  await click("Stop capture");
  expect(track.stop).toHaveBeenCalledOnce();
  expect(document.querySelector("video")?.srcObject).toBeNull();
  expect(document.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false);
});
it("expires automatically and clears the preview", async () => {
  vi.useFakeTimers();
  await authorize();
  await click("Start camera");
  act(() => vi.advanceTimersByTime(ROLLING_VISION_MS));
  expect(track.stop).toHaveBeenCalledOnce();
  expect(document.body.textContent).not.toContain("LIVE · Local observation");
});
it("stops immediately when the page is hidden", async () => {
  await authorize();
  await click("Start camera");
  act(() => {
    hidden = true;
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(track.stop).toHaveBeenCalledOnce();
});
it("releases a delayed browser permission grant after cancellation", async () => {
  let grant!: (value: unknown) => void;
  openCamera.mockImplementationOnce(() => new Promise((resolve) => { grant = resolve; }));
  await authorize();
  await click("Start camera");
  await click("Cancel capture request");
  await act(async () => grant(stream));
  expect(track.stop).toHaveBeenCalledOnce();
  expect(document.body.textContent).not.toContain("LIVE · Local observation");
});
it("releases a track ended by the browser", async () => {
  await authorize();
  await click("Start camera");
  act(() => track.onended?.());
  expect(track.stop).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("Capture off");
});
