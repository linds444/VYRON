// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import Center from "./Center";
import { Vision, Voice } from "./Media";
import { run, operation, stopNative, inspectCalculator, mayRetryStep, Operator } from "./Operator";
import { invoke } from "@tauri-apps/api/core";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  fetchSpeechHealth: async () => ({
    backend: "faster-whisper",
    available: true,
  }),
  fetchManagedAgents: async () => [],
  fetchServerInfo: async () => {
    throw Error();
  },
  apiFetch: async () => {
    throw Error();
  },
}));
let root: Root;
const stop = vi.fn();
const stream = { getVideoTracks: () => [{}], getTracks: () => [{ stop }] };
beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn().mockResolvedValue(stream),
      enumerateDevices: async () => [],
    },
  });
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  operation.setState(operation.getInitialState(), true);
});
async function click(name: string) {
  const button = Array.from(document.querySelectorAll("button")).find(
    (b) => b.textContent === name,
  );
  expect(button).toBeTruthy();
  await act(async () => button!.click());
}
it("renders offline without invented utilisation", async () => {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Center />
      </MemoryRouter>,
    ),
  );
  expect(document.body.textContent).toContain("Offline");
  expect(document.body.textContent).toContain("CPUUnavailable");
});
it("requests video only on activation and stops all tracks", async () => {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Vision />
      </MemoryRouter>,
    ),
  );
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  await click("Start camera");
  expect(document.body.textContent).toContain("Capture active");
  act(() => {
    window.dispatchEvent(new Event("vyron-stop"));
  });
  expect(stop).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("Capture off");
});
it("drops late camera grants after cancellation", async () => {
  let grant!: () => void;
  vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        grant = () => resolve(stream as unknown as MediaStream);
      }),
  );
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Vision />
      </MemoryRouter>,
    ),
  );
  await click("Start camera");
  await act(async () => {
    window.dispatchEvent(new Event("vyron-stop"));
    grant();
  });
  expect(stop).toHaveBeenCalledOnce();
  expect(document.body.textContent).toContain("Capture off");
});
it("stops the recorder without transmitting on emergency stop", async () => {
  const halt = vi.fn();
  vi.stubGlobal(
    "MediaRecorder",
    class {
      state = "recording";
      start() {}
      stop = halt;
    },
  );
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Voice />
      </MemoryRouter>,
    ),
  );
  await click("Record");
  act(() => {
    window.dispatchEvent(new Event("vyron-stop"));
  });
  expect(halt).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();
});
it("records native denial without window data and supports cancellation", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  vi.mocked(invoke)
    .mockRejectedValueOnce("Denied")
    .mockResolvedValueOnce(undefined);
  await run("window.list");
  expect(operation.getState().audit[0]).toContain("Denied");
  expect(operation.getState().result).toBeUndefined();
  stopNative();
  expect(invoke).toHaveBeenLastCalledWith("stop_operator");
});
it("measures meaningful visual changes and ignores small fluctuations", async () => {
  const { difference } = await import("./difference");
  expect(
    difference(Uint8Array.of(0, 90, 180, 255), Uint8Array.of(2, 90, 30, 55)),
  ).toBe(0.5);
});
it("blocks launches before dispatch in Observe mode", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  await run("app.open.calculator");
  expect(invoke).not.toHaveBeenCalled();
  expect(operation.getState().audit[0]).toContain("Blocked");
});

it("checks both the native process result and subsequent shared-screen samples", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  navigator.mediaDevices.getDisplayMedia = vi.fn().mockResolvedValue(stream);
  vi.mocked(invoke).mockResolvedValueOnce({
    output: "Calculator running",
    elapsed_ms: 11,
  });
  operation.setState({ assisted: true });
  vi.spyOn(HTMLVideoElement.prototype, "videoWidth", "get").mockReturnValue(
    640,
  );
  vi.spyOn(HTMLVideoElement.prototype, "videoHeight", "get").mockReturnValue(
    480,
  );
  const frame = vi
    .fn()
    .mockReturnValueOnce({ data: new Uint8ClampedArray(96 * 54 * 4) })
    .mockReturnValue({ data: new Uint8ClampedArray(96 * 54 * 4).fill(100) });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    getImageData: frame,
    drawImage: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Vision />
      </MemoryRouter>,
    ),
  );
  expect(navigator.mediaDevices.getDisplayMedia).not.toHaveBeenCalled();
  await click("Share screen or window");
  expect(invoke).not.toHaveBeenCalled();
  await click("Open Calculator and compare frames");
  expect(invoke).toHaveBeenCalledWith("run_operator", {
    action: "app.open.calculator",
    assisted: true,
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 400));
  });
  expect(frame).toHaveBeenCalledTimes(2);
  expect(document.body.textContent).toContain(
    "Calculator process verified. 100.0%",
  );
  await click("Stop capture");
  expect(stop).toHaveBeenCalledOnce();
});

it("rejects malformed native responses and keeps output out of the audit", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  vi.mocked(invoke).mockResolvedValueOnce({
    output: "private window",
    elapsed_ms: -1,
  });
  await run("window.list");
  expect(operation.getState().errors).toBe(1);
  expect(operation.getState().result).toBeUndefined();
  expect(operation.getState().audit.join(" ")).not.toContain("private window");
});
it("requires Assisted for semantic input and stops a plan after denial", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  await run("calculator.seven");
  expect(invoke).not.toHaveBeenCalled();
  operation.setState({ assisted: true });
  vi.mocked(invoke).mockRejectedValueOnce("Denied");
  await inspectCalculator();
  expect(invoke).toHaveBeenCalledOnce();
});
it("does not persist labels or continue after emergency stop", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  operation.setState({ assisted: true });
  vi.mocked(invoke)
    .mockResolvedValueOnce({ output: "private window", elapsed_ms: 2 })
    .mockResolvedValueOnce(undefined);
  const work = inspectCalculator();
  stopNative();
  await work;
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(operation.getState().assisted).toBe(false);
  expect(operation.getState().result).toBeUndefined();
  expect(localStorage.getItem("vyron.operator.history")).not.toContain(
    "private window",
  );
});
it("enforces action blocks across a multi-step request", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  operation.setState({ assisted: true, blocked: ["app.open.calculator"] });
  await inspectCalculator();
  expect(invoke).not.toHaveBeenCalled();
  expect(operation.getState().audit[0]).toContain("Blocked by session policy");
});

it("keeps camera and display selection separate in the chat dialog", async () => {
  const { CaptureDialog } = await import("./CaptureDialog");
  Object.defineProperties(HTMLDialogElement.prototype, {
    showModal: { value: vi.fn(), configurable: true },
    close: { value: vi.fn(), configurable: true },
  });
  const close = vi.fn();
  await act(async () =>
    root.render(
      <MemoryRouter>
        <CaptureDialog source="screen" close={close} />
      </MemoryRouter>,
    ),
  );
  expect(document.body.textContent).toContain("Share screen or window");
  expect(document.body.textContent).not.toContain("Start camera");
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  await click("Close and discard");
  expect(close).toHaveBeenCalledOnce();
});

it("retains unsent text across module changes without mixing conversations", async () => {
  const { changeDraft, useDraft } = await import("./drafts");
  function View({ id }: { id: string }) {
    const [text] = useDraft(id);
    return <p>{text}</p>;
  }
  changeDraft("first", "Pending");
  await act(async () => root.render(<View id="second" />));
  expect(document.body.textContent).toBe("");
  await act(async () => root.render(null));
  changeDraft("first", (old) => old + " transcript");
  await act(async () => root.render(<View id="first" />));
  expect(document.body.textContent).toBe("Pending transcript");
  act(() => changeDraft("first", ""));
  expect(document.body.textContent).toBe("");
});
it("limits local document previews and clears pasted content on stop", async () => {
  const { Documents, textCandidate } = await import("./Documents");
  expect(textCandidate({ name: "data.json", size: 131072 })).toBe(true);
  expect(textCandidate({ name: "data.json", size: 131073 })).toBe(false);
  expect(textCandidate({ name: "data.json.exe", size: 10 })).toBe(false);
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Documents />
      </MemoryRouter>,
    ),
  );
  const area = document.querySelector("textarea")!;
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )!.set!.call(area, "sensitive");
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
  expect(document.body.textContent).toContain("Copy preview");
  act(() => window.dispatchEvent(new Event("vyron-stop")));
  expect(area.value).toBe("");
});
it("opens dashboard controls without granting access and reflects capture until stopped", async () => {
  await act(async () =>
    root.render(
      <MemoryRouter>
        <Center />
      </MemoryRouter>,
    ),
  );
  await click("Camera");
  expect(navigator.mediaDevices.getUserMedia).not.toHaveBeenCalled();
  await click("Start camera");
  expect(document.querySelector(".orb")?.getAttribute("data-state")).toBe(
    "Observing",
  );
  await click("Close controls");
  expect(stop).toHaveBeenCalledOnce();
  expect(document.querySelector(".orb")?.getAttribute("data-state")).toBe(
    "Offline",
  );
});


it("permits one manual retry only for a read-only Operator inspection", () => {
  expect(mayRetryStep("app.open.calculator", 1, "Unverified")).toBe(false);
  expect(mayRetryStep("accessibility.inspect", 1, "Unverified")).toBe(true);
  expect(mayRetryStep("accessibility.inspect", 2, "Unverified")).toBe(false);
  expect(mayRetryStep("accessibility.inspect", 1, "Denied")).toBe(false);
  expect(mayRetryStep("accessibility.inspect", 1, "Cancelled")).toBe(false);
  expect(mayRetryStep("accessibility.inspect", 1, "Blocked until desktop restart")).toBe(false);
});

it("does not dispatch the next Operator step without another user click", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  operation.setState({ assisted: true });
  vi.mocked(invoke).mockImplementation(async (cmd) => {
    if (cmd === "operator_blocks") return [];
    return { output: "native response", elapsed_ms: 1 };
  });
  await act(async () =>
    root.render(<MemoryRouter><Operator /></MemoryRouter>),
  );
  const calls = () => vi.mocked(invoke).mock.calls.filter(([cmd]) => cmd === "run_operator");
  expect(calls()).toHaveLength(0);
  await click("Request next step");
  expect(calls()).toEqual([["run_operator", { action: "app.open.calculator", assisted: true }]]);
  expect(document.body.textContent).toContain("Native result returned");
  await click("Request next step");
  expect(calls()).toHaveLength(2);
  expect(calls()[1][1]).toEqual({ action: "accessibility.inspect", assisted: true });
});
