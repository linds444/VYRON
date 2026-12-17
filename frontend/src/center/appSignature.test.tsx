// @vitest-environment jsdom
import { invoke } from "@tauri-apps/api/core";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { AppSignature } from "./AppSignature";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));

it("checks an explicitly selected app by native picker, without passing any path to IPC", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  vi.mocked(invoke).mockResolvedValueOnce(true).mockResolvedValueOnce({ result: "valid" });
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<AppSignature />));
    await act(async () => host.querySelector("button")!.click());
    expect(invoke).toHaveBeenNthCalledWith(1, "app_signature_supported");
    expect(invoke).toHaveBeenNthCalledWith(2, "app_signature_check");
    expect(host.textContent).toContain("local operating-system signature check passed");
    expect(host.textContent).toContain("does not prove an app is safe or notarized");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
