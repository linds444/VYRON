import { create } from "zustand";
import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Link } from "react-router";
import { isTauri } from "../lib/api";
import { useAppStore } from "../lib/store";

const actions = {
  "app.open.calculator": "Open Calculator",
  "app.open.editor": "Open TextEdit or Notepad",
  "window.list": "List window titles",
  "accessibility.inspect": "Inspect Calculator controls",
  "security.status": "Check firewall and encryption",
};
type Action = keyof typeof actions;
type Result = { output: string; elapsed_ms: number };
interface Operation {
  assisted: boolean;
  paused: boolean;
  pending?: Action;
  status: string;
  result?: Result;
  audit: string[];
}
export const operation = create<Operation>(() => ({
  assisted: false,
  paused: false,
  status: "Idle",
  audit: [],
}));
function log(action: Action, status: string) {
  const line = action + " · " + status;
  operation.setState((s) => ({
    audit: [new Date().toLocaleTimeString() + " · " + line, ...s.audit].slice(
      0,
      50,
    ),
  }));
  useAppStore.getState().addLogEntry({
    timestamp: Date.now(),
    level: "info",
    category: "tool",
    message: line,
  });
}
export async function run(action: Action) {
  const { pending, assisted } = operation.getState();
  if (pending || operation.getState().paused || !isTauri()) return;
  if (action.startsWith("app.") && !assisted) {
    log(action, "Blocked in Observe mode");
    return;
  }
  operation.setState({
    pending: action,
    result: undefined,
    status: "Awaiting approval or verification",
  });
  log(action, "Requested");
  try {
    const result = await invoke<Result>("run_operator", { action, assisted });
    operation.setState({ status: "Verified output", result });
    log(action, "Returned in " + result.elapsed_ms + " ms");
    return result;
  } catch (error) {
    operation.setState({ status: String(error) });
    log(
      action,
      error === "Denied"
        ? "Denied"
        : error === "Cancelled"
          ? "Cancelled"
          : "Unverified",
    );
  } finally {
    operation.setState({ pending: undefined });
  }
}
export function stopNative() {
  if (isTauri())
    void invoke("stop_operator").catch(() =>
      operation.setState({ status: "Stop could not be confirmed" }),
    );
}
export function OperatorStatus({ stop }: { stop: () => void }) {
  const pending = operation((s) => s.pending);
  useEffect(() => {
    if (!isTauri()) return;
    const registration = listen("vyron-stop", stop);
    return () => {
      void registration.then((f) => f());
    };
  }, [stop]);
  return pending ? (
    <div className="ops" role="status">
      {actions[pending]} · Awaiting approval or verification{" "}
      <button onClick={stop}>Stop</button>
    </div>
  ) : null;
}
export function Operator() {
  const { pending, assisted, status, result, audit } = operation();
  const paused = operation((s) => s.paused);
  return (
    <>
      <h1>Live Operator</h1>
      <section>
        <h2>Native actions</h2>
        {!isTauri() && <p>Requires VYRON desktop on macOS or Windows.</p>}
        <p>
          Each action requires a separate system dialog. Window titles and
          accessible labels may contain private information. Results stay in
          this session.
        </p>
        <div className="row">
          <select
            disabled={!!pending}
            aria-label="Permission mode"
            value={assisted ? "assisted" : "observe"}
            onChange={(e) =>
              operation.setState({ assisted: e.target.value === "assisted" })
            }
          >
            <option value="observe">Observe</option>
            <option value="assisted">Assisted</option>
          </select>
          <button
            onClick={() => {
              if (!paused) stopNative();
              operation.setState({ paused: !paused });
            }}
          >
            {paused ? "Resume" : "Pause and cancel"}
          </button>
        </div>
        {(Object.keys(actions) as Action[]).map((k) => (
          <div key={k} className="row">
            <code>{k}</code>
            <button
              disabled={
                paused ||
                !isTauri() ||
                !!pending ||
                (!assisted && k.startsWith("app."))
              }
              onClick={() => run(k)}
            >
              {actions[k]}
            </button>
          </div>
        ))}
        <p role="status">{status}</p>
        {result && (
          <>
            <p>{result.elapsed_ms} ms after approval</p>
            <pre>{result.output}</pre>
          </>
        )}
        <div className="row">
          <Link to="/chat">Return to chat</Link>
          <Link to="/vision?screen">Inspect screen ↗</Link>
        </div>
      </section>
      <section>
        <h2>Session audit</h2>
        {audit.length ? (
          audit.map((line, i) => <p key={i}>{line}</p>)
        ) : (
          <p>No operator actions requested</p>
        )}
      </section>
    </>
  );
}
