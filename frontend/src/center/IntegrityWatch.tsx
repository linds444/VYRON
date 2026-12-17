import { invoke } from "@tauri-apps/api/core";
import {
  createContext, useContext, useEffect, useRef, useState, type ReactNode,
} from "react";

type State = "changed" | "unchanged" | "unavailable";
interface Alert {
  at: string;
  state: Exclude<State, "unchanged">;
}
interface Handle {
  getFile(): Promise<File>;
}
interface Watched {
  handle: Handle;
  baseline: string;
  last: State;
}
const storageKey = "vyron.integrity.alerts.v1";
export const maxAlerts = 25;
export const maxFiles = 4;
export const checkIntervalMs = 15_000;
export const watchLifetimeMs = 15 * 60_000;
const maxBytesEach = 16 * 1024 ** 2;

export function parseAlerts(raw: string | null): Alert[] {
  try {
    const data: unknown = JSON.parse(raw ?? "null");
    if (!Array.isArray(data)) return [];
    const alerts: Alert[] = [];
    for (const value of data) {
      if (!value || typeof value !== "object") continue;
      const { at, state } = value;
      if (typeof at === "string" &&
        Number.isFinite(Date.parse(at)) &&
        (state === "changed" || state === "unavailable")) {
        alerts.push({ at, state });
        if (alerts.length >= maxAlerts) break;
      }
    }
    return alerts;
  } catch {
    return [];
  }
}

async function hash(handle: Handle, isCurrent: () => boolean) {
  if (!isCurrent()) throw Error("Watch ended");
  const file = await handle.getFile();
  if (!isCurrent() || file.size > maxBytesEach) throw Error("Cannot hash file");
  const contents = await file.arrayBuffer();
  if (!isCurrent() || contents.byteLength > maxBytesEach) throw Error("Cannot hash file");
  const result = await crypto.subtle.digest("SHA-256", contents);
  return new Uint8Array(result).join(",");
}

function nativeDesktop() {
  return "__TAURI_INTERNALS__" in window;
}

function token() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)),
    byte => byte.toString(16).padStart(2, "0")).join("");
}

interface View {
  active: boolean;
  busy: boolean;
  available: boolean;
  status: string;
  alerts: Alert[];
  begin(): Promise<void>;
  stop(): void;
  clear(): void;
}
const WatchContext = createContext<View | undefined>(undefined);

export function IntegrityWatchProvider({ children }: { children: ReactNode }) {
  const native = nativeDesktop();
  const picker = (window as Window & {
    showOpenFilePicker?: (options: { multiple: boolean }) => Promise<Handle[]>;
  }).showOpenFilePicker;
  const [active, setActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("Not monitoring.");
  const [alerts, setAlerts] = useState(() => {
    try { return parseAlerts(localStorage.getItem(storageKey)); }
    catch { return []; }
  });
  const session = useRef({
    generation: 0, timer: 0, expiry: 0, deadline: 0, pending: false, checking: false,
    active: false, files: [] as Watched[], nativeId: undefined as string | undefined,
  });

  function release() {
    const s = session.current;
    s.generation++;
    clearTimeout(s.timer);
    clearTimeout(s.expiry);
    s.timer = s.expiry = s.deadline = 0;
    s.pending = s.checking = s.active = false;
    s.files = [];
    const id = s.nativeId;
    s.nativeId = undefined;
    if (id) void invoke("integrity_stop", { id }).catch(() => { /* Rust expires independently. */ });
  }
  function stop(message = "Monitoring stopped.") {
    release();
    setActive(false);
    setBusy(false);
    setStatus(message);
  }

  useEffect(() => {
    const abort = () => stop();
    const wake = () => {
      const s = session.current;
      if (s.active && Date.now() >= s.deadline) stop("Watch expired. Select files again to resume.");
    };
    window.addEventListener("vyron-stop", abort);
    window.addEventListener("pagehide", abort);
    document.addEventListener("visibilitychange", wake);
    return () => {
      release();
      window.removeEventListener("vyron-stop", abort);
      window.removeEventListener("pagehide", abort);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);

  useEffect(() => {
    try { localStorage.setItem(storageKey, JSON.stringify(alerts)); }
    catch { /* Monitoring still works without persistence. */ }
  }, [alerts]);

  async function begin() {
    const s = session.current;
    if ((!native && (!picker || !crypto.subtle)) || s.pending || s.checking || s.active) return;
    const id = ++s.generation;
    const isCurrent = () => id === s.generation && (!s.active || Date.now() < s.deadline);
    s.pending = true;
    setBusy(true);
    setStatus("Waiting for file selection.");
    let fileCount = 0;
    const nativeLast: State[] = [];
    async function check() {
      if (s.generation !== id || !s.active || s.checking) return;
      if (!isCurrent()) return stop("Watch expired. Select files again to resume.");
      s.checking = true;
      let count = 0;
      let unavailable = false;
      const newAlerts: Alert[] = [];
      try {
        const report = (outcome: State, previous: State) => {
          if (outcome !== "unchanged" && outcome !== previous)
            newAlerts.push({ at: new Date().toISOString(), state: outcome });
          if (outcome === "unavailable") unavailable = true;
          if (outcome === "changed") count++;
        };
        if (s.nativeId) {
          try {
            const changed = await invoke<(boolean | null)[]>("integrity_check", { id: s.nativeId });
            if (!isCurrent()) return;
            changed.forEach((outcome, index) => {
              const state = outcome == null ? "unavailable" : outcome ? "changed" : "unchanged";
              report(state, nativeLast[index] ?? "unchanged");
              nativeLast[index] = state;
            });
            if (changed.length !== fileCount && !unavailable) report("unavailable", "unchanged");
          } catch {
            if (!isCurrent()) return;
            report("unavailable", "unchanged");
          }
        } else {
          for (const item of s.files) {
            let outcome: State;
            try {
              outcome = (await hash(item.handle, isCurrent)) === item.baseline ? "unchanged" : "changed";
            } catch {
              outcome = "unavailable";
            }
            if (!isCurrent()) return;
            report(outcome, item.last);
            item.last = outcome;
            if (unavailable) break; // Revocation or unreadable file: fail closed.
          }
        }
        if (!isCurrent()) return;
        if (newAlerts.length > 0) setAlerts((old) => [...newAlerts, ...old].slice(0, maxAlerts));
        if (unavailable) return stop("A selected file is unavailable. Monitoring stopped.");
        setStatus(count > 0 ? `${count} of ${fileCount} selected files differ.` :
          `All ${fileCount} selected files match their baselines.`);
        s.timer = window.setTimeout(check, checkIntervalMs);
      } finally {
        if (s.generation === id) s.checking = false;
      }
    }
    try {
      if (native) {
        const nativeId = token();
        s.nativeId = nativeId;
        fileCount = await invoke<number>("integrity_begin", { id: nativeId });
      } else {
        const handles = await picker!.call(window, { multiple: true });
        if (!isCurrent()) return;
        if (handles.length < 1 || handles.length > maxFiles) {
          return stop(`No watch started. Select 1–${maxFiles} files.`);
        }
        setStatus("Reading baselines locally…");
        const files: Watched[] = [];
        for (const handle of handles) {
          if (!isCurrent()) return;
          files.push({ handle, baseline: await hash(handle, isCurrent), last: "unchanged" });
        }
        if (!isCurrent()) return;
        s.files = files;
        fileCount = files.length;
      }
      if (!isCurrent()) return;
      if (!Number.isInteger(fileCount) || fileCount < 1 || fileCount > maxFiles)
        return stop("The selected files could not be monitored.");
      s.deadline = Date.now() + watchLifetimeMs;
      s.active = true;
      s.expiry = window.setTimeout(() => {
        if (s.generation === id) stop("Watch expired. Select files again to resume.");
      }, watchLifetimeMs);
      setActive(true);
      setStatus(`Monitoring ${fileCount} selected file(s).`);
      s.timer = window.setTimeout(check, checkIntervalMs);
    } catch {
      if (isCurrent()) stop("No watch started. Select readable files up to 16 MiB each.");
    } finally {
      if (id === s.generation) {
        s.pending = false;
        setBusy(false);
      }
    }
  }

  return <WatchContext.Provider value={{
    active, busy, available: native || (!!picker && !!window.crypto?.subtle), status, alerts, begin, stop,
    clear: () => setAlerts([]),
  }}>{children}</WatchContext.Provider>;
}

export function IntegrityWatchIndicator() {
  const watch = useContext(WatchContext);
  return watch?.active || watch?.busy ? (
    <button type="button" title={watch.status} onClick={() => watch.stop()}>
      Stop file watch
    </button>
  ) : null;
}

export function IntegrityWatch() {
  const watch = useContext(WatchContext);
  if (!watch) return null;
  return (
    <section>
      <h2>Authorized file watch</h2>
      <p>Checks up to four selected files, 16 MiB each, about every 15 seconds for 15 minutes.
         It continues across VYRON tabs but not after closing or reloading the app.
         Hidden windows can delay checks. Nothing is uploaded; only alert types and times persist.</p>
      {watch.available
        ? (watch.active || watch.busy
          ? <button onClick={() => watch.stop()}>Stop file watch</button>
          : <button onClick={watch.begin}>Choose files to watch</button>)
        : <p>Repeat file access is unavailable in this viewer. Use the manual project comparison.</p>}
      <p role="status">{watch.status}</p>
      {watch.alerts.length > 0 && <>
        <h3>Local integrity alerts</h3>
        <ul>{watch.alerts.map(({ at, state }, index) => (
          <li key={at + index}>{new Date(at).toLocaleString()} · {state === "changed" ? "Baseline differed" : "File unavailable"}</li>
        ))}</ul>
        <button onClick={watch.clear}>Clear integrity alerts</button>
      </>}
    </section>
  );
}
