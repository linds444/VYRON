import { apiFetch, fetchRecommendedModel } from "../lib/api";
import { localServer } from "./Media";
import { useEffect, useState } from "react";
export function ModelGuide({ ram }: { ram?: number }) {
  const [suggestion, set] = useState<{ model: string; reason: string }>();
  useEffect(() => {
    fetchRecommendedModel()
      .then(set)
      .catch(() => {});
  }, []);
  return (
    <>
      {suggestion?.model && (
        <p>
          Provider recommendation · {suggestion.model} · {suggestion.reason}
        </p>
      )}
      {ram && (
        <p>
          RAM starting point ·{" "}
          {ram < 8
            ? "Try a sub-2B quantized model"
            : ram < 16
              ? "Try a quantized 2–4B model"
              : "Start with a quantized 4–8B model"}
          . Check free memory and context size before loading. This estimate
          uses system RAM only.
        </p>
      )}
      <Inventory />
    </>
  );
}

interface InventoryResponse {
  models: {
    name: string;
    bytes: number | null;
    loaded: boolean;
    vram: number | null;
    context: number | null;
    quantization: string | null;
  }[];
  detail?: { name: string; maximum: number | null; capabilities: string[] };
}
interface LifecycleResponse {
  model: string;
  outcome: "already" | "verified" | "not_yet_verified";
  loaded: boolean;
  vram: number | null;
  context: number | null;
  load_ms: number | null;
}
function gib(n: number | null) {
  return typeof n === "number"
    ? (n / 1024 ** 3).toFixed(2) + " GiB"
    : "unavailable";
}
function Inventory() {
  const [data, set] = useState<InventoryResponse>();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [memoryStatus, setMemoryStatus] = useState("");
  const [needsRefresh, setNeedsRefresh] = useState(false);
  const [confirmUnload, setConfirmUnload] = useState("");
  const [vision, assign] = useState(
    () => localStorage.getItem("vyron.vision.model") || "",
  );
  async function refresh(name = "") {
    wait(true);
    fail("");
    setConfirmUnload("");
    setMemoryStatus("");
    try {
      if (!localServer()) throw Error();
      const response = await apiFetch(
        "/v1/center/models?model=" + encodeURIComponent(name),
        { headers: { "X-Vyron": "1" }, redirect: "error" },
      );
      if (!response.ok) throw Error();
      set(await response.json());
      setNeedsRefresh(false);
    } catch {
      set(undefined);
      fail(
        "Connect a loopback VYRON server and local Ollama to inspect models.",
      );
    } finally {
      wait(false);
    }
  }
  async function changeMemory(name: string, action: "warm" | "unload") {
    wait(true);
    fail("");
    setConfirmUnload("");
    setMemoryStatus(action === "warm" ? "Warming model…" : "Unloading model…");
    try {
      if (!localServer()) throw Error();
      const response = await apiFetch("/v1/center/models/lifecycle", {
        method: "POST",
        headers: { "X-Vyron": "1", "Content-Type": "application/json" },
        redirect: "error",
        signal: AbortSignal.timeout(60_000),
        body: JSON.stringify({ model: name, action }),
      });
      if (response.status === 409) {
        setMemoryStatus("Ollama is busy or another model is loaded. Refresh before retrying.");
        setNeedsRefresh(true);
        return;
      }
      if (!response.ok) throw Error();
      const result: LifecycleResponse = await response.json();
      if (result.model !== name || typeof result.loaded !== "boolean" ||
          !["already", "verified", "not_yet_verified"].includes(result.outcome)) {
        throw Error();
      }
      set((previous) => previous && ({
        ...previous,
        models: previous.models.map((entry) => entry.name === name ? {
          ...entry,
          loaded: result.loaded,
          vram: result.vram,
          context: result.context,
        } : entry),
      }));
      const state = result.loaded ? "loaded" : "unloaded";
      if (result.outcome === "already") {
        setMemoryStatus(`${name} was already ${state}.`);
      } else if (result.outcome === "verified") {
        const timing = typeof result.load_ms === "number"
          ? ` Ollama reported ${result.load_ms} ms to load.`
          : "";
        setMemoryStatus(`Ollama confirmed ${name} is ${state}.${timing}`);
      } else {
        setNeedsRefresh(true);
        setMemoryStatus(`Ollama still reports ${name} as ${state}. Refresh to check again.`);
      }
    } catch {
      setNeedsRefresh(true);
      setMemoryStatus("Ollama did not confirm the memory change. Refresh the inventory.");
    } finally {
      wait(false);
    }
  }
  function useVision(name: string) {
    try {
      if (name) localStorage.setItem("vyron.vision.model", name);
      else localStorage.removeItem("vyron.vision.model");
      assign(name);
    } catch {
      fail("Cannot save model choice.");
    }
  }
  return (
    <>
      <h2>Local Ollama models</h2>
      <button disabled={busy} onClick={() => refresh()}>
        {busy ? "Checking…" : "Refresh local inventory"}
      </button>
      {vision && (
        <div className="row">
          Vision · {vision}
          <button onClick={() => useVision("")}>Use chat model</button>
        </div>
      )}
      <p role="status">{error || memoryStatus}</p>
      {data?.models.length ? (
        <p>Warm temporarily loads a model for up to 90 seconds while idle. Unload frees memory without deleting files. These controls affect your shared local Ollama instance.</p>
      ) : null}
      {data && !data.models.length && <p>No local models found.</p>}
      {data?.models.map((m) => (
        <div key={m.name}>
          <div className="row">
            <div>
              <b>{m.name}</b>
              <p>
                {gib(m.bytes)} on disk ·{" "}
                {m.quantization || "Quantization unknown"}
              </p>
              <p>
                {m.loaded
                  ? "Loaded · VRAM " +
                    gib(m.vram) +
                    " · Active context " +
                    (m.context ?? "unknown")
                  : "Unloaded"}
              </p>
            </div>
            <div className="controls">
              <button disabled={busy} onClick={() => refresh(m.name)}>
                Inspect {m.name}
              </button>
              {m.loaded ? (
                <button disabled={busy || needsRefresh || confirmUnload === m.name}
                  onClick={() => setConfirmUnload(m.name)}>
                  Unload {m.name}
                </button>
              ) : (
                <button disabled={busy || needsRefresh || Boolean(data?.models.some((model) => model.loaded))}
                  onClick={() => void changeMemory(m.name, "warm")}>
                  Warm {m.name}
                </button>
              )}
            </div>
          </div>
          {confirmUnload === m.name && (
            <div className="controls" role="group" aria-label={`Confirm unload ${m.name}`}>
              <p>This requests unloading from the shared Ollama instance. Other apps may need to reload this model.</p>
              <button disabled={busy || needsRefresh} onClick={() => void changeMemory(m.name, "unload")}>
                Confirm unload
              </button>
              <button disabled={busy} onClick={() => setConfirmUnload("")}>Cancel</button>
            </div>
          )}
          {data.detail?.name === m.name && (
            <>
              <p>
                Maximum context · {data.detail.maximum ?? "unknown"} ·{" "}
                {data.detail.capabilities.join(", ") ||
                  "No reported capabilities"}
              </p>
              {data.detail.capabilities.includes("vision") && (
                <button disabled={busy} onClick={() => useVision(m.name)}>
                  Use for vision
                </button>
              )}
            </>
          )}
        </div>
      ))}
    </>
  );
}
