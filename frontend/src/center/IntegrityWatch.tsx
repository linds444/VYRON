import { useEffect, useRef, useState } from "react";

type State = "changed" | "unchanged" | "unavailable";
interface Alert {
  at: string;
  state: Exclude<State, "unchanged">;
}
interface Handle {
  getFile(): Promise<File>;
}
const storageKey = "vyron.integrity.alerts.v1";
export const maxAlerts = 25;

export function parseAlerts(raw: string | null): Alert[] {
  try {
    const data: unknown = JSON.parse(raw ?? "null");
    if (!Array.isArray(data)) return [];
    return data.flatMap((value): Alert[] => {
      if (!value || typeof value !== "object") return [];
      const { at, state } = value;
      return typeof at === "string" &&
        Number.isFinite(Date.parse(at)) &&
        (state === "changed" || state === "unavailable")
        ? [{ at, state }]
        : [];
    }).slice(0, maxAlerts);
  } catch {
    return [];
  }
}

async function hash(handle: Handle) {
  const file = await handle.getFile();
  if (file.size > 16 * 1024 ** 2) throw Error("File too large");
  const result = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return new Uint8Array(result).join(",");
}

export function IntegrityWatch() {
  const picker = (window as Window & {
    showOpenFilePicker?: (options: { multiple: boolean }) => Promise<Handle[]>;
  }).showOpenFilePicker;
  const [active, setActive] = useState<{ handle: Handle; baseline: string }>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Not monitoring.");
  const [alerts, setAlerts] = useState(() => {
    try { return parseAlerts(localStorage.getItem(storageKey)); }
    catch { return []; }
  });
  const generation = useRef(0);
  const last = useRef<State>("unchanged");

  function stop() {
    generation.current++;
    setActive(undefined);
    setStatus("Monitoring stopped.");
  }

  useEffect(() => {
    window.addEventListener("vyron-stop", stop);
    return () => {
      generation.current++;
      window.removeEventListener("vyron-stop", stop);
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    const id = generation.current;
    let cancelled = false;
    let checking = false;
    const interval = window.setInterval(async () => {
      if (checking) return;
      checking = true;
      let outcome: State;
      try {
        outcome = await hash(active.handle) === active.baseline ? "unchanged" : "changed";
      } catch {
        outcome = "unavailable";
      } finally {
        checking = false;
      }
      if (cancelled || id !== generation.current) return;
      if (outcome !== "unchanged" && outcome !== last.current) {
        const item: Alert = { at: new Date().toISOString(), state: outcome };
        setAlerts((previous) => [item, ...previous].slice(0, maxAlerts));
      }
      last.current = outcome;
      setStatus(outcome === "changed" ? "File differs from its baseline." :
        outcome === "unavailable" ? "File unavailable; monitoring stopped." :
          "File matches its baseline.");
      if (outcome === "unavailable") {
        generation.current++;
        setActive(undefined);
      }
    }, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [active]);

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(alerts)); }
    catch { /* Monitoring still works without persistence. */ }
  }, [alerts]);

  async function begin() {
    if (!picker || busy) return;
    const id = ++generation.current;
    setBusy(true);
    try {
      const [handle] = await picker.call(window, { multiple: false });
      if (!handle || id !== generation.current) return;
      const baseline = await hash(handle);
      if (id !== generation.current) return;
      last.current = "unchanged";
      setActive({ handle, baseline });
      setStatus("Monitoring one approved file every 15 seconds.");
    } catch {
      if (id === generation.current) setStatus("No watch started. Select a readable file up to 16 MiB.");
    } finally {
      if (id === generation.current) setBusy(false);
    }
  }

  return (
    <section>
      <h2>Authorized file watch</h2>
      <p>Checks one file only, while this panel stays open. Nothing is uploaded.
         Only alert types and times persist; file access is not restored on restart.</p>
      {picker
        ? (active || busy
          ? <button onClick={() => { stop(); setBusy(false); }}>Stop file watch</button>
          : <button onClick={begin}>Choose a file to watch</button>)
        : <p>File watching is unavailable in this viewer. Use the manual project comparison.</p>}
      <p role="status">{status}</p>
      {alerts.length > 0 && <>
        <h3>Local integrity alerts</h3>
        <ul>{alerts.map(({ at, state }, index) => (
          <li key={at + index}>{new Date(at).toLocaleString()} · {state === "changed" ? "Baseline differed" : "File unavailable"}</li>
        ))}</ul>
        <button onClick={() => setAlerts([])}>Clear integrity alerts</button>
      </>}
    </section>
  );
}
