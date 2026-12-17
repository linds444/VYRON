import { Documents } from "./Documents";
import { create } from "zustand";
import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { Link } from "react-router";
import { isTauri } from "../lib/api";
import { useAppStore } from "../lib/store";

type Capability = {
  label: string;
  permission:
    | "Application control"
    | "Window metadata"
    | "Accessibility"
    | "Security inspection";
  risk: "Low" | "Sensitive" | "Changes desktop";
  description?: string;
};
// Informational metadata only. The Rust plan remains authoritative.
export const actions = {
  "app.list": {
    label: "List applications",
    permission: "Window metadata",
    risk: "Sensitive",
  },
  "calculator.focus": {
    label: "Focus Calculator",
    permission: "Application control",
    risk: "Changes desktop",
  },
  "calculator.layout": {
    label: "Move and resize Calculator",
    permission: "Application control",
    risk: "Changes desktop",
  },
  "calculator.seven": {
    label: "Press 7 in Calculator",
    permission: "Accessibility",
    risk: "Changes desktop",
  },
  "editor.type.sample": {
    label: "Insert fixed sample in a new TextEdit document",
    permission: "Application control",
    risk: "Changes desktop",
    description: "Opens a new unsaved document and inserts VYRON test. Existing documents are not edited.",
  },
  "editor.scroll.next": {
    label: "Scroll TextEdit down",
    permission: "Accessibility",
    risk: "Changes desktop",
    description: "Requires a single TextEdit window with content that can scroll down. No document text is read or changed.",
  },
  "notepad.type.sample": {
    label: "Insert fixed sample in a blank Notepad document",
    permission: "Accessibility",
    risk: "Changes desktop",
    description: "Use one stock Notepad window and a blank Untitled document. After approval, switch to it and focus the document within four seconds. Inserts VYRON test without saving.",
  },
  "notepad.scroll.next": {
    label: "Scroll Notepad down",
    permission: "Accessibility",
    risk: "Changes desktop",
    description: "After approval, switch to the single stock Notepad window and focus the document within four seconds. The document must support accessible scrolling. No document text is read or changed.",
  },
  "app.open.calculator": {
    label: "Open Calculator",
    permission: "Application control",
    risk: "Changes desktop",
  },
  "app.open.editor": {
    label: "Open TextEdit or Notepad",
    permission: "Application control",
    risk: "Changes desktop",
  },
  "app.open.clock": {
    label: "Open Clock",
    permission: "Application control",
    risk: "Changes desktop",
  },
  "window.list": {
    label: "List window titles",
    permission: "Window metadata",
    risk: "Sensitive",
  },
  "accessibility.inspect": {
    label: "Inspect Calculator controls",
    permission: "Accessibility",
    risk: "Sensitive",
  },
  "security.status": {
    label: "Check firewall and encryption",
    permission: "Security inspection",
    risk: "Low",
  },
} as const satisfies Record<string, Capability>;
type Action = keyof typeof actions;
function isAvailable(action: Action) {
  if (action.startsWith("editor.")) return isTauri() && navigator.platform.startsWith("Mac");
  if (action.startsWith("notepad.")) return isTauri() && navigator.platform.startsWith("Win");
  return true;
}
type Result = { output: string; elapsed_ms: number };
const calculatorPlan = ["app.open.calculator", "accessibility.inspect"] as const;
type StepState = "Ready" | "Awaiting native approval" | "Native result returned" | "Unverified" | "Cancelled";

export function mayRetryStep(action: Action, attempts: number, status: string) {
  return action === "accessibility.inspect" && attempts === 1 &&
    status !== "Denied" && status !== "Cancelled" && !status.startsWith("Blocked");
}
interface Operation {
  blocked: Action[];
  assisted: boolean;
  paused: boolean;
  pending?: Action;
  status: string;
  result?: Result;
  audit: string[];
  returned: number;
  errors: number;
  denied: number;
  cancelled: number;
}
const auditKey = "vyron.operator.history";
function historyLines(): string[] {
  try {
    const entries = JSON.parse(localStorage.getItem(auditKey) ?? "[]");
    if (Array.isArray(entries))
      return entries.filter((x) => typeof x === "string").slice(0, 50);
  } catch {}
  return [];
}
let epoch = 0;
export const operation = create<Operation>(() => ({
  blocked: [],
  assisted: false,
  paused: false,
  status: "Idle",
  audit: historyLines(),
  returned: 0,
  errors: 0,
  denied: 0,
  cancelled: 0,
}));
function log(id: string, action: Action, status: string) {
  const line = action + " · " + status + " · " + id;
  operation.setState((s) => ({
    audit: [new Date().toLocaleString() + " · " + line, ...s.audit].slice(
      0,
      50,
    ),
  }));
  try {
    localStorage.setItem(auditKey, JSON.stringify(operation.getState().audit));
  } catch {}
  useAppStore.getState().addLogEntry({
    timestamp: Date.now(),
    level: "info",
    category: "tool",
    message: line,
  });
}
export async function run(action: Action) {
  const { pending, assisted } = operation.getState();
  if (pending || operation.getState().paused || !isTauri() || !isAvailable(action)) return;
  const generation = epoch;
  const id = crypto.randomUUID();
  if (operation.getState().blocked.includes(action)) {
    operation.setState((s) => ({
      denied: s.denied + 1,
      status: "Blocked until desktop restart",
    }));
    log(id, action, "Blocked by session policy");
    return;
  }
  if (actions[action].risk === "Changes desktop" && !assisted) {
    operation.setState((s) => ({ denied: s.denied + 1 }));
    log(id, action, "Blocked in Observe mode");
    return;
  }
  operation.setState({
    pending: action,
    result: undefined,
    status: "Awaiting approval or verification",
  });
  log(id, action, "Requested");
  try {
    const result = await invoke<Result>("run_operator", { action, assisted });
    if (generation !== epoch) throw "Cancelled";
    if (
      !result ||
      typeof result.output !== "string" ||
      !result.output.trim() ||
      !Number.isFinite(result.elapsed_ms) ||
      result.elapsed_ms < 0
    )
      throw Error("Invalid adapter response");
    operation.setState((s) => ({
      status: "Native check returned",
      result,
      returned: s.returned + 1,
    }));
    log(id, action, "Returned in " + result.elapsed_ms + " ms");
    return result;
  } catch (error) {
    operation.setState((s) => ({
      status: String(error),
      denied: s.denied + Number(error === "Denied"),
      cancelled: s.cancelled + Number(error === "Cancelled"),
      errors: s.errors + Number(error !== "Denied" && error !== "Cancelled"),
    }));
    log(
      id,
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
export async function inspectCalculator() {
  const generation = epoch;
  if (
    (await run("app.open.calculator")) &&
    generation === epoch &&
    operation.getState().assisted
  )
    await run("accessibility.inspect");
}
export function stopNative() {
  epoch++;
  operation.setState({ assisted: false, result: undefined, status: "Stop requested; already issued actions may not be reversible" });
  if (isTauri())
    void invoke("stop_operator").catch(() =>
      operation.setState({ status: "Stop could not be confirmed" }),
    );
}
export function OperatorStatus({ stop }: { stop: () => void }) {
  const pending = operation((s) => s.pending);
  const status = operation((s) => s.status);
  useEffect(() => {
    if (!isTauri()) return;
    const registration = listen("vyron-stop", stop).catch(() => undefined);
    return () => {
      void registration.then((f) => f?.());
    };
  }, [stop]);
  return pending ? (
    <aside className="ops" aria-label="Live operation">
      <p role="status" aria-atomic="true">
        <strong>{actions[pending].label}</strong>
        <span>{status}</span>
      </p>
      <button type="button" onClick={stop}>Stop and take over</button>
    </aside>
  ) : null;
}
async function blocks(block?: Action) {
  try {
    const blocked = await invoke<Action[]>("operator_blocks", {
      block: block ?? null,
    });
    operation.setState({ blocked });
    if (block) log(crypto.randomUUID(), block, "Blocked until desktop restart");
  } catch {
    operation.setState({ status: "Could not read action restrictions" });
  }
}
function OperatorPlan() {
  const { blocked, assisted, paused, pending } = operation();
  const [steps, setSteps] = useState<StepState[]>(["Ready", "Ready"]);
  const [attempts, setAttempts] = useState([0, 0]);
  const [terminal, setTerminal] = useState(false);
  const revision = useRef(0);
  const inflight = useRef(false);
  useEffect(() => () => { revision.current++; }, []);
  const index = steps.findIndex((state) => state !== "Native result returned");
  const action = index < 0 ? undefined : calculatorPlan[index];
  function cancel() {
    revision.current++;
    setTerminal(true);
    setSteps((current) => current.map((state) => state === "Native result returned" ? state : "Cancelled"));
    stopNative();
  }
  function reset() {
    if (operation.getState().pending || inflight.current) return;
    revision.current++;
    setSteps(["Ready", "Ready"]);
    setAttempts([0, 0]);
    setTerminal(false);
  }
  async function requestStep() {
    const current = operation.getState();
    if (!action || terminal || inflight.current || current.pending || current.paused || !current.assisted || current.blocked.includes(action) || !isTauri()) return;
    if (steps[index] !== "Ready" && !(steps[index] === "Unverified" && mayRetryStep(action, attempts[index], current.status))) return;
    const token = ++revision.current;
    const nativeGeneration = epoch;
    const count = attempts[index] + 1;
    inflight.current = true;
    setAttempts((a) => a.map((value, i) => i === index ? count : value));
    setSteps((a) => a.map((value, i) => i === index ? "Awaiting native approval" : value));
    try {
      const outcome = await run(action);
      if (revision.current !== token) return;
      if (epoch !== nativeGeneration) {
        setTerminal(true);
        setSteps((a) => a.map((value) => value === "Native result returned" ? value : "Cancelled"));
        return;
      }
      if (!outcome && !mayRetryStep(action, count, operation.getState().status)) setTerminal(true);
      setSteps((a) => a.map((value, i) => i === index ? (outcome ? "Native result returned" : "Unverified") : value));
    } finally {
      inflight.current = false;
    }
  }
  return (
    <section className="operator-plan" aria-labelledby="operator-plan-heading">
      <h3 id="operator-plan-heading">Review plan: inspect Calculator</h3>
      <p>Request each step separately. The desktop still asks for approval. A native reply is not proof of a visual match.</p>
      <ol aria-live="polite">{calculatorPlan.map((step, i) => <li key={step}>{actions[step].label} · {steps[i]}</li>)}</ol>
      <div className="controls">
        <button disabled={!action || terminal || !assisted || paused || !!pending || !isTauri() || blocked.includes(action)} onClick={() => void requestStep()}>
          {index >= 0 && steps[index] === "Unverified" ? "Retry inspection once" : "Request next step"}
        </button>
        <button disabled={!isTauri() || terminal || index < 0} onClick={cancel}>Stop plan and take over</button>
        <button disabled={!!pending} onClick={reset}>Reset plan</button>
      </div>
    </section>
  );
}

export function Operator() {
  const blocked = operation((s) => s.blocked);
  useEffect(() => {
    if (isTauri()) void blocks();
  }, []);
  const {
    pending,
    assisted,
    status,
    result,
    audit,
    returned,
    denied,
    errors,
    cancelled,
  } = operation();
  const paused = operation((s) => s.paused);
  return (
    <>
      <h1>Live Operator</h1>
      <section className="operator-actions">
        <h2>Native actions</h2>
        {!isTauri() && <p>Requires VYRON desktop on macOS or Windows.</p>}
        <p>
          Each action requires a separate system dialog. Window titles and
          accessible labels may contain private information. Results stay in
          this session. Each approved check times out after 10 seconds.
        </p>
        <div className="row">
          <select
            disabled={!!pending || paused || !isTauri()}
            aria-label="Permission mode"
            value={assisted ? "assisted" : "observe"}
            onChange={async (e) => {
              const enabled = e.target.value === "assisted";
              const generation = ++epoch;
              try {
                await invoke("set_assisted", { enabled });
                if (generation === epoch)
                  operation.setState({ assisted: enabled });
              } catch {
                stopNative();
                operation.setState({
                  status: "Could not change permission mode",
                });
              }
            }}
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
        <OperatorPlan />
        {isAvailable("notepad.type.sample") && (
          <p>Notepad preview: unsupported accessibility controls fail without falling back to keyboard input.</p>
        )}
        {(Object.keys(actions) as Action[]).filter(isAvailable).map((k) => {
          const capability: Capability = actions[k];
          return (
            <div key={k} className="operator-action">
              <div>
                <code>{k}</code>
                <p>{capability.permission} · {capability.risk}</p>
                {capability.description && <p>{capability.description}</p>}
                {isTauri() && blocked.includes(k) && <p>Blocked until desktop restart</p>}
              </div>
              <div className="controls">
                <button
                  disabled={
                    paused ||
                    !isTauri() ||
                    !!pending ||
                    blocked.includes(k) ||
                    (!assisted && actions[k].risk === "Changes desktop")
                  }
                  onClick={() => run(k)}
                >
                  {actions[k].label}
                </button>
                {isTauri() && !blocked.includes(k) && (
                  <button
                    disabled={!!pending}
                    aria-label={"Block " + actions[k].label + " until restart"}
                    onClick={() => blocks(k)}
                  >Block until restart</button>
                )}
              </div>
            </div>
          );
        })}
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
      <Documents />
      <section>
        <h2>Operator audit</h2>
        <p>
          Session counts and up to 50 local events. A request without a result
          is unverified. Tasks never resume automatically.
        </p>
        <button
          disabled={!!pending}
          onClick={() => {
            try {
              localStorage.removeItem(auditKey);
              operation.setState({ audit: [] });
            } catch {
              operation.setState({ status: "History could not be cleared" });
            }
          }}
        >
          Clear local events
        </button>
        <p>
          {returned} returned · {denied} denied · {cancelled} cancelled ·{" "}
          {errors} unverified
        </p>
        {audit.length ? (
          audit.map((line, i) => <p key={i}>{line}</p>)
        ) : (
          <p>No operator actions requested</p>
        )}
      </section>
    </>
  );
}
