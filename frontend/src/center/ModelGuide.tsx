import { apiFetch } from "../lib/api";
import { localServer } from "./Media";
import { useEffect, useState } from "react";
import { fetchRecommendedModel } from "../lib/api";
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
function gib(n: number | null) {
  return typeof n === "number"
    ? (n / 1024 ** 3).toFixed(2) + " GiB"
    : "unavailable";
}
function Inventory() {
  const [data, set] = useState<InventoryResponse>();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [vision, assign] = useState(
    () => localStorage.getItem("vyron.vision.model") || "",
  );
  async function refresh(name = "") {
    wait(true);
    fail("");
    try {
      if (!localServer()) throw Error();
      const response = await apiFetch(
        "/v1/center/models?model=" + encodeURIComponent(name),
        { headers: { "X-Vyron": "1" }, redirect: "error" },
      );
      if (!response.ok) throw Error();
      set(await response.json());
    } catch {
      set(undefined);
      fail(
        "Connect a loopback VYRON server and local Ollama to inspect models.",
      );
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
      <p role="status">{error}</p>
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
            <button disabled={busy} onClick={() => refresh(m.name)}>
              Inspect
            </button>
          </div>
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
