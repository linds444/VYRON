// @vitest-environment jsdom
import { act, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkIntervalMs, IntegrityWatch, IntegrityWatchIndicator,
  IntegrityWatchProvider, watchLifetimeMs,
} from "./IntegrityWatch";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

function Shell() {
  const [security, show] = useState(true);
  return (
    <IntegrityWatchProvider>
      <button onClick={() => show(!security)}>Switch tab</button>
      <IntegrityWatchIndicator />
      {security && <IntegrityWatch />}
    </IntegrityWatchProvider>
  );
}

describe("bounded background file watch", () => {
  let root: Root;
  let host: HTMLElement;
  let content = 1;
  const pick = vi.fn();
  const replaceDigest = () => vi.stubGlobal("crypto", {
    subtle: { digest: async (_algorithm: string, data: ArrayBuffer) => data },
    getRandomValues: (bytes: Uint8Array) => bytes.fill(31),
  });
  function click(label: string) {
    const button = Array.from(host.querySelectorAll("button")).find(b => b.textContent === label);
    expect(button, label).toBeDefined();
    button!.click();
  }
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    replaceDigest();
    localStorage.clear();
    content = 1;
    pick.mockReset();
    vi.mocked(invoke).mockReset();
    pick.mockImplementation(async () => [{ getFile: async () => ({
      size: 1,
      arrayBuffer: async () => Uint8Array.of(content).buffer,
    }) }]);
    vi.stubGlobal("showOpenFilePicker", pick);
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => root.render(<Shell />));
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it("continues on another tab, saves only an alert, and stops using the header", async () => {
    await act(async () => click("Choose files to watch"));
    expect(pick).toHaveBeenCalledWith({ multiple: true });
    await act(async () => click("Switch tab"));
    expect(host.textContent).not.toContain("Authorized file watch");
    content = 2;
    await act(async () => vi.advanceTimersByTimeAsync(checkIntervalMs));
    const records = JSON.parse(localStorage.getItem("vyron.integrity.alerts.v1")!);
    expect(records).toEqual([{ at: expect.any(String), state: "changed" }]);
    await act(async () => click("Stop file watch"));
    expect(host.textContent).not.toContain("Stop file watch");
  });
  it("rejects >4 selections before reading any bytes", async () => {
    const getFile = vi.fn();
    pick.mockResolvedValueOnce(Array.from({ length: 5 }, () => ({ getFile })));
    await act(async () => click("Choose files to watch"));
    expect(getFile).not.toHaveBeenCalled();
    expect(host.textContent).toContain("No watch started");
  });
  it("discards a late result after the global stop", async () => {
    let resume!: (value: unknown) => void;
    const stalled = new Promise(resolve => { resume = resolve; });
    const getFile = vi.fn()
      .mockResolvedValueOnce({ size: 1, arrayBuffer: async () => Uint8Array.of(1).buffer })
      .mockReturnValueOnce(stalled);
    pick.mockResolvedValueOnce([{ getFile }]);
    await act(async () => click("Choose files to watch"));
    await act(async () => vi.advanceTimersByTimeAsync(checkIntervalMs));
    await act(async () => window.dispatchEvent(new Event("vyron-stop")));
    const arrayBuffer = vi.fn();
    await act(async () => resume({ size: 1, arrayBuffer }));
    expect(arrayBuffer).not.toHaveBeenCalled();
    expect(host.textContent).toContain("Monitoring stopped.");
  });
  it("desktop IPC never accepts a path and stops on an unreadable file", async () => {
    vi.stubGlobal("__TAURI_INTERNALS__", {});
    vi.mocked(invoke).mockResolvedValueOnce(2).mockResolvedValueOnce([false, null]).mockResolvedValueOnce(undefined);
    await act(async () => root.render(<Shell />));
    await act(async () => click("Choose files to watch"));
    await act(async () => vi.advanceTimersByTimeAsync(checkIntervalMs));
    const request = { id: "1f".repeat(16) };
    expect(pick).not.toHaveBeenCalled();
    expect(invoke).toHaveBeenNthCalledWith(1, "integrity_begin", request);
    expect(invoke).toHaveBeenNthCalledWith(2, "integrity_check", request);
    expect(invoke).toHaveBeenNthCalledWith(3, "integrity_stop", request);
    expect(host.textContent).toContain("A selected file is unavailable");
  });

  it("expires without persisting any file access", async () => {
    await act(async () => click("Choose files to watch"));
    await act(async () => vi.advanceTimersByTimeAsync(watchLifetimeMs));
    expect(host.textContent).toContain("Watch expired");
    expect(localStorage.getItem("vyron.integrity.alerts.v1")).toEqual("[]");
  });
});
