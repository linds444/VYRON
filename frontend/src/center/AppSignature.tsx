import { invoke } from "@tauri-apps/api/core";
import { useEffect, useRef, useState } from "react";

interface Verdict {
  result: "valid" | "notVerified" | "cancelled";
}

export function AppSignature() {
  const [supported, setSupported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const generation = useRef(0);
  const pending = useRef(false);
  useEffect(() => {
    let mounted = true;
    function cancel() {
      generation.current++;
      if (pending.current) setStatus("Result discarded. Close the platform picker if it is still open.");
    }
    if ("__TAURI_INTERNALS__" in window)
      void invoke<boolean>("app_signature_supported")
        .then(value => { if (mounted) setSupported(value); })
        .catch(() => { /* Viewer without native verification. */ });
    window.addEventListener("vyron-stop", cancel);
    return () => {
      window.removeEventListener("vyron-stop", cancel);
      mounted = false;
      generation.current++;
      pending.current = false;
    };
  }, []);
  async function verify() {
    if (pending.current) return;
    const id = ++generation.current;
    pending.current = true;
    setBusy(true);
    setStatus("Waiting for selection or platform verification…");
    try {
      const data = await invoke<Verdict>("app_signature_check");
      if (id !== generation.current) return;
      setStatus(data.result === "valid"
        ? "The local operating-system signature check passed."
        : data.result === "cancelled" ? "No app selected."
          : "The signature could not be verified by the local operating system.");
    } catch {
      if (id === generation.current)
        setStatus("Verification unavailable. Select an installed app on a local drive.");
    } finally {
      if (pending.current) {
        pending.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <section>
      <h2>Application signature check</h2>
      <p>
        Verifies one selected app without launching it or requesting online trust information.
        A pass does not prove an app is safe or notarized. Certificate revocation is not checked online.
      </p>
      {supported
        ? <button type="button" onClick={verify} disabled={busy}>Choose app to verify</button>
        : <p>Available in the native macOS and Windows desktop apps.</p>}
      <p role="status">{status}</p>
    </section>
  );
}
