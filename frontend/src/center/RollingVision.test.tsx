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

it("reviews a live frame without sending it; sends exactly the reviewed frame on approval", async () => {
  localStorage.setItem("vyron.vision.model", "local-vision:latest");
  try {
    const request = vi.fn<typeof fetch>().mockImplementation(async (url) =>
      new Response(JSON.stringify(String(url).includes("/vision") ? { answer: "Fixture description." } : { available: false })),
    );
    vi.stubGlobal("fetch", request);
    // Keep the frame test independent of camera hardware and canvas support.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ({
      drawImage: vi.fn(),
    }) as unknown as CanvasRenderingContext2D);
    let frame = "data:image/jpeg;base64,first";
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockImplementation(() => frame);
    await authorize();
    await click("Start camera");
    const video = document.querySelector("video")!;
    Object.defineProperties(video, { videoWidth: { value: 640 }, videoHeight: { value: 480 } });
    await click("Review current frame");
    expect(track.stop).not.toHaveBeenCalled();
    expect(document.querySelector("img")?.src).toContain("first");
    expect(request.mock.calls.filter(([url]) => String(url).includes("/vision"))).toHaveLength(0);
    frame = "data:image/jpeg;base64,second";
    await click("Review current frame");
    await click("Ask about snapshot");
    const asks = request.mock.calls.filter(([url]) => String(url).includes("/vision"));
    expect(asks).toHaveLength(1);
    expect(asks[0][1]?.redirect).toBe("error");
    expect(JSON.parse(String(asks[0][1]?.body))).toMatchObject({
      frame: "second", model: "local-vision:latest",
    });
    expect(document.body.textContent).toContain("Fixture description.");
    await click("Discard");
    expect(document.querySelector("img")).toBeNull();
    expect(track.stop).not.toHaveBeenCalled();
  } finally {
    localStorage.removeItem("vyron.vision.model");
  }
});

it("aborts an approved in-flight snapshot on emergency stop and suppresses late results", async () => {
  localStorage.setItem("vyron.vision.model", "local-vision:latest");
  try {
    let answer!: (value: Response) => void;
    let signal: AbortSignal | null | undefined;
    vi.stubGlobal("fetch", vi.fn<typeof fetch>().mockImplementation(async (url, init) => {
      if (!String(url).includes("/vision")) {
        return new Response(JSON.stringify({ available: false }));
      }
      signal = init?.signal;
      return new Promise((resolve) => { answer = resolve; });
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => ({
      drawImage: vi.fn(),
    }) as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue("data:image/jpeg;base64,frame");
    await authorize();
    await click("Share screen or window");
    const video = document.querySelector("video")!;
    Object.defineProperties(video, { videoWidth: { value: 640 }, videoHeight: { value: 480 } });
    await click("Review current frame");
    await click("Ask about snapshot");
    expect(signal?.aborted).toBe(false);
    await act(async () => window.dispatchEvent(new Event("vyron-stop")));
    expect(signal?.aborted).toBe(true);
    await act(async () => answer(new Response(JSON.stringify({ answer: "Late description." }))));
    expect(track.stop).toHaveBeenCalledOnce();
    expect(document.querySelector("img")).toBeNull();
    expect(document.body.textContent).not.toContain("Late description.");
  } finally {
    localStorage.removeItem("vyron.vision.model");
  }
});
