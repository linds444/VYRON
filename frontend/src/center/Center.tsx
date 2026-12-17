import { coreState, signals, useDeviceCounts } from "./status";
import { useTtsStore } from "../lib/tts";
import { Indicator, Meter, Notice, Panel } from "./Surface";
import { integrity } from "./Integrity";
import { ModelGuide } from "./ModelGuide";
import { Security } from "./Security";
import { Voice, Vision } from "./Media";
import { Operator, operation } from "./Operator";
import { useState, useEffect } from "react";
import { useLocation, Link } from "react-router";
import {
  Cpu,
  MemoryStick,
  HardDrive,
  Network,
  Gpu,
  CalendarClock,
  Monitor,
  ListChecks,
  Mic,
  Camera,
  MonitorUp,
  MousePointer2,
  Activity,
  Boxes,
  Clock3,
  ShieldCheck,
} from "lucide-react";
import { useAppStore } from "../lib/store";
import {
  apiFetch,
  fetchManagedAgents,
  fetchServerInfo,
  type ManagedAgent,
} from "../lib/api";
import { Core } from "./Core";
import { pollWhileVisible } from "./visiblePolling";
import { isEmbedOnlyModel } from "../lib/model-capabilities";

interface Metrics {
  cpu: number;
  gpu: number | null;
  memory: number;
  disk: number;
  network: number | null;
  os: string;
  arch: string;
  ram: number;
  cores: number;
  interfaces: string[];
}
export default function Center() {
  const path = useLocation().pathname;
  const { pending, paused } = operation();
  const { approvals, listening, observing, speaking, processing, mediaError } =
    signals();
  const playback = useTtsStore((s) => s.state);
  const playbackError = useTtsStore((s) => s.error);
  const devices = useDeviceCounts();
  const baseline = integrity();
  const [tool, showTool] = useState<"voice" | "camera" | "screen">();
  const logs = useAppStore((s) => s.logEntries);
  const loading = useAppStore((s) => s.modelsLoading);
  const loadingModel = useAppStore((s) => s.modelLoading);
  const [samples, record] = useState<number[]>([]);
  const [updated, stamp] = useState<Date>();
  useEffect(() => showTool(undefined), [path]);
  const [data, set] = useState<Metrics>();
  const [agents, setAgents] = useState<ManagedAgent[]>();
  const [healthy, health] = useState<boolean>();
  const [connected, connect] = useState<boolean>();
  const model = useAppStore((s) => s.selectedModel),
    info = useAppStore((s) => s.serverInfo),
    stream = useAppStore((s) => s.streamState);
  const models = useAppStore((s) => s.models),
    history = useAppStore((s) => s.conversations);
  const [lite, light] = useState(localStorage.getItem("vx-lite") === "1");
  const [seconds, interval] = useState(
    Number(localStorage.getItem("vx-rate")) || 5,
  );
  useEffect(() => {
    let nextProbe = 0;
    return pollWhileVisible(async (signal) => {
      const controller = new AbortController();
      const abort = () => controller.abort();
      const deadline = window.setTimeout(abort, 8000);
      signal.addEventListener("abort", abort, { once: true });
      const requestSignal = controller.signal;
      async function probe() {
        if (Date.now() < nextProbe) return;
        nextProbe = Date.now() + 30000;
        try {
          const response = await apiFetch("/health", {
            cache: "no-store",
            signal: requestSignal,
          });
          const ok = response.status === 503
            ? false
            : response.ok && (await response.json()).status === "ok"
              ? true : undefined;
          if (!signal.aborted) health(ok);
        } catch {
          if (signal.aborted) nextProbe = 0;
          else health(undefined);
        }
      }
      try { await Promise.allSettled([
        probe(),
        apiFetch("/v1/center/metrics", {
          headers: { "X-Vyron": "1" },
          signal: requestSignal,
        }).then(async (response) => {
          if (!response.ok) throw new Error();
          const stats: Metrics = await response.json();
          if (signal.aborted) return;
          set(stats);
          stamp(new Date());
          if (Number.isFinite(stats.cpu)) record((old) => [...old.slice(-29), stats.cpu]);
        }).catch(() => {
          if (!signal.aborted) {
            set(undefined);
            record([]);
            stamp(undefined);
          }
        }),
        fetchServerInfo(requestSignal).then((info) => {
          if (!signal.aborted) {
            useAppStore.getState().setServerInfo(info);
            connect(true);
          }
        }).catch(() => { if (!signal.aborted) connect(false); }),
        fetchManagedAgents(requestSignal)
          .then((agents) => { if (!signal.aborted) setAgents(agents); })
          .catch(() => { if (!signal.aborted) setAgents(undefined); }),
      ]); } finally {
        clearTimeout(deadline);
        signal.removeEventListener("abort", abort);
      }
    }, Math.max(2, Number.isFinite(seconds) ? seconds : 5) * 1000);
  }, [seconds]);
  const scheduled = agents?.filter(
    (a) => a.config?.schedule_type && a.config.schedule_type !== "manual",
  );
  const running = agents?.filter((a) => a.status === "running");
  const listed = models.some((m) => m.id === model);
  const state = coreState({
    connected,
    model,
    paused,
    approval: !!pending || !!approvals,
    listening,
    observing,
    speaking: speaking || playback === "speaking",
    running: !!running?.length || !!stream.activeToolCalls.length,
    thinking:
      stream.isStreaming ||
      processing ||
      loadingModel ||
      playback === "loading",
    error:
      mediaError ||
      !!playbackError ||
      (connected === true && healthy === false),
    warning: !!baseline?.changes || (!!model && !loading && !listed),
  });
  const deviceRows = (
    <>
      {(
        [
          ["audioinput", "Microphones"],
          ["videoinput", "Cameras"],
          ["audiooutput", "Audio outputs"],
        ] as const
      ).map(([kind, label]) => (
        <div className="row" key={kind}>
          {label}
          <b>{devices?.[kind] || "Unavailable"}</b>
        </div>
      ))}
      <p>Only devices visible to this app are counted.</p>
    </>
  );
  const engine = (
    <>
      <div className="row">
        Engine <b>{connected ? info?.engine : "Unavailable"}</b>
      </div>
      <div className="row">
        Selected model <b>{model || "None selected"}</b>
      </div>
      <div className="row">
        Engine health{" "}
        <Indicator
          tone={
            !connected || healthy === undefined
              ? "normal"
              : healthy
                ? "good"
                : "error"
          }
        >
          {!connected || healthy === undefined
            ? "Unavailable"
            : healthy
              ? "Healthy"
              : "Unhealthy"}
        </Indicator>
      </div>
      <div className="row">
        Model status{" "}
        <Indicator tone={connected && listed ? "good" : "normal"}>
          {!connected
            ? "Unavailable"
            : !model
              ? "No selection"
              : loadingModel
                ? "Loading"
                : loading
                  ? "Checking"
                  : listed
                    ? "Listed by provider"
                    : "Not listed"}
        </Indicator>
      </div>
      <div className="row">
        API connection{" "}
        <b>
          {connected === undefined
            ? "Checking"
            : connected
              ? "Connected"
              : "Offline"}
        </b>
      </div>
    </>
  );
  const hardware = (
    <>
      <div className="row">
        System <b>{data ? data.os + " · " + data.arch : "Unavailable"}</b>
      </div>
      <div className="row">
        Hardware{" "}
        <b>
          {data
            ? data.cores + " threads · " + data.ram + " GiB RAM"
            : "Unavailable"}
        </b>
      </div>
    </>
  );
  const tasks = (
    <>
      {scheduled?.map((a) => (
        <div className="row" key={a.id}>
          {a.name}
          <b>
            {a.config.schedule_type} {a.config.schedule_value} · {a.status}
          </b>
        </div>
      ))}
      {!scheduled?.length && (
        <p>{agents ? "No scheduled agents" : "Schedule unavailable"}</p>
      )}
      <Link to="/agents">Manage automations ↗</Link>
    </>
  );
  const views: Record<string, React.ReactNode> = {
    "/security": <Security hardware={hardware} />,
    "/voice": <Voice />,
    "/vision": <Vision />,
    "/operator": <Operator />,
    "/core": (
      <>
        <h1>AI Core</h1>
        <section>
          {engine}
          {hardware}
          <ModelGuide ram={data?.ram} />
          <Link to="/dashboard">Inference performance ↗</Link>
        </section>
        <section>
          <h2>Available models</h2>
          {models.map((m) => (
            <div key={m.id} className="row">
              {m.id}
              <b>
                {m.owned_by} {isEmbedOnlyModel(m.id) ? "· Embedding" : ""}
              </b>
            </div>
          ))}
          <button
            onClick={() => useAppStore.getState().setCommandPaletteOpen(true)}
          >
            Manage models
          </button>
        </section>
      </>
    ),
    "/devices": (
      <>
        <h1>Devices</h1>
        <section>
          {hardware}
          <div className="row">
            Active interfaces{" "}
            <b>{data?.interfaces.join(", ") || "Unavailable"}</b>
          </div>
          {deviceRows}
          <Link to="/vision">Camera settings ↗</Link>
        </section>
      </>
    ),
    "/tasks": (
      <>
        <h1>Tasks</h1>
        <section>
          <h2>Scheduled agents</h2>
          {tasks}
        </section>
      </>
    ),
  };
  return (
    <div className={"center " + (lite ? "lite" : "")}>
      <div className="wrap">
        {path !== "/" ? (
          (views[path] ?? <section>Module unavailable in this build.</section>)
        ) : (
          <>
            <div className="title">
              <h1>Command Center</h1>
              <label>
                <input
                  type="checkbox"
                  checked={lite}
                  onChange={(e) => {
                    light(e.target.checked);
                    localStorage.setItem(
                      "vx-lite",
                      e.target.checked ? "1" : "0",
                    );
                  }}
                />{" "}
                Lightweight mode
              </label>
            </div>
            <div className="topgrid">
              <section className="hero">
                <h2>
                  <Boxes /> Intelligence core{" "}
                  <small>{info && connected ? info.engine : "VYRON"}</small>
                </h2>
                <Core state={state} />
                <div className="actions">
                  {(
                    [
                      ["voice", "Voice", Mic],
                      ["camera", "Camera", Camera],
                      ["screen", "Share screen", MonitorUp],
                    ] as const
                  ).map(([id, label, Icon]) => (
                    <button
                      key={id}
                      aria-pressed={tool === id}
                      aria-controls="quick-controls"
                      onClick={() => showTool(tool === id ? undefined : id)}
                    >
                      <Icon />
                      {label}
                    </button>
                  ))}
                  <Link to="/operator">
                    <MousePointer2 />
                    Operator
                  </Link>
                </div>
              </section>
              <section className="metrics">
                <h2>
                  <Activity />
                  System resources
                  <select
                    aria-label="Sampling interval"
                    value={seconds}
                    onChange={(e) => {
                      interval(+e.target.value);
                      localStorage.setItem("vx-rate", e.target.value);
                    }}
                  >
                    {[2, 5, 15, 30].map((v) => (
                      <option key={v} value={v}>
                        {v}s
                      </option>
                    ))}
                  </select>
                </h2>
                {(
                  [
                    ["CPU", Cpu, data?.cpu],
                    ["Memory", MemoryStick, data?.memory],
                    ["Disk", HardDrive, data?.disk],
                    ["GPU", Gpu, data?.gpu],
                    ["Network", Network, data?.network],
                  ] as const
                ).map(([label, Icon, value]) => (
                  <Meter key={label} label={label} icon={Icon} value={value} />
                ))}
                {samples.length > 1 && (
                  <svg
                    className="cpu-history"
                    viewBox="0 0 290 40"
                    preserveAspectRatio="none"
                    role="img"
                    aria-label={
                      "CPU history, last " + samples.length + " samples"
                    }
                  >
                    <polyline
                      vectorEffect="non-scaling-stroke"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      points={samples
                        .map(
                          (n, i) =>
                            (30 - samples.length + i) * 10 +
                            "," +
                            (38 - n * 0.36),
                        )
                        .join(" ")}
                    />
                  </svg>
                )}
                <small>
                  {updated
                    ? "CPU trend · " + updated.toLocaleTimeString()
                    : "Metrics unavailable"}
                </small>
              </section>
            </div>
            <div id="quick-controls" hidden={!tool}>
              {tool && (
                <div className="quick-panel">
                  <button onClick={() => showTool(undefined)}>
                    Close controls
                  </button>
                  {tool === "voice" ? (
                    <Voice />
                  ) : (
                    <Vision key={tool} source={tool} />
                  )}
                </div>
              )}
            </div>
            <div className="bottomgrid">
              <Panel icon={Cpu} title="AI Core" to="/core">
                {engine}
              </Panel>
              <Panel icon={Clock3} title="Recent chats" to="/chat">
                {history.slice(0, 3).map((c) => (
                  <Link
                    className="row"
                    to="/chat"
                    onClick={() =>
                      useAppStore.getState().selectConversation(c.id)
                    }
                    key={c.id}
                  >
                    <b>{c.title}</b>
                    {new Date(c.updatedAt).toLocaleDateString()}
                  </Link>
                ))}
                {!history.length && (
                  <Notice kind="empty">No conversations yet</Notice>
                )}
                <Link to="/chat">Open chat ↗</Link>
              </Panel>
              <Panel title="Operations" icon={ListChecks} to="/tasks">
                <div className="row">
                  Running agents <b>{running?.length ?? "Unavailable"}</b>
                </div>
                {running?.map((a) => (
                  <p key={a.id}>{a.name}</p>
                ))}
                <div className="row">
                  Scheduled <b>{scheduled?.length ?? "Unavailable"}</b>
                </div>
                <div className="row">
                  Chat{" "}
                  <b>
                    {stream.isStreaming ? stream.phase || "Streaming" : "Idle"}
                  </b>
                </div>
                <button
                  onClick={() =>
                    window.dispatchEvent(new Event("vyron-review"))
                  }
                >
                  Approvals · {approvals ?? "Unavailable"}
                </button>
              </Panel>
              <Panel title="Security" icon={ShieldCheck} to="/security">
                <Indicator tone={baseline?.changes ? "warning" : "normal"}>
                  {baseline
                    ? baseline.changes + " file differences"
                    : "No folder baseline"}
                </Indicator>
                {baseline && (
                  <p>
                    Last comparison ·{" "}
                    {new Date(baseline.checked).toLocaleString()}
                  </p>
                )}
                <p>Manual folder checks only</p>
                <Link to="/security">Review security ↗</Link>
              </Panel>
              <Panel title="Devices" icon={Monitor} to="/devices">
                {deviceRows}
              </Panel>
              <Panel title="Recent activity" icon={Activity} to="/logs">
                {logs
                  .slice(-4)
                  .reverse()
                  .map((entry, i) => (
                    <div className="row" key={i}>
                      <Indicator
                        tone={
                          entry.level === "error"
                            ? "error"
                            : entry.level === "warn"
                              ? "warning"
                              : "normal"
                        }
                      >
                        {entry.category} · {entry.level}
                      </Indicator>
                      <time>
                        {new Date(entry.timestamp).toLocaleTimeString()}
                      </time>
                    </div>
                  ))}
                {!logs.length && (
                  <Notice kind="empty">No session events yet</Notice>
                )}
                <Link to="/logs">View event details ↗</Link>
              </Panel>
              {!!scheduled?.length && (
                <Panel
                  title="Upcoming schedules"
                  icon={CalendarClock}
                  to="/tasks"
                >
                  {tasks}
                </Panel>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
