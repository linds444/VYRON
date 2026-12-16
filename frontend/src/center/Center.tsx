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
  ArrowUpRight,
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
  const pending = operation((s) => s.pending);
  const [data, set] = useState<Metrics>();
  const [agents, setAgents] = useState<ManagedAgent[]>();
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
    let active = true,
      timer: number;
    async function refresh() {
      if (!document.hidden) {
        await Promise.allSettled([
          apiFetch("/v1/center/metrics", { headers: { "X-Vyron": "1" } })
            .then((r) => {
              if (!r.ok) throw Error();
              return r.json();
            })
            .then((d) => active && set(d))
            .catch(() => active && set(undefined)),
          fetchServerInfo()
            .then((i) => {
              if (active) {
                useAppStore.getState().setServerInfo(i);
                connect(true);
              }
            })
            .catch(() => active && connect(false)),
          fetchManagedAgents()
            .then((a) => active && setAgents(a))
            .catch(() => active && setAgents(undefined)),
        ]);
      }
      if (active)
        timer = window.setTimeout(refresh, Math.max(2, seconds) * 1000);
    }
    refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [seconds]);
  const scheduled = agents?.filter(
    (a) => a.config?.schedule_type && a.config.schedule_type !== "manual",
  );
  const state = pending
    ? "Awaiting approval or verification"
    : stream.isStreaming
      ? stream.activeToolCalls.length
        ? "Executing"
        : "Thinking"
      : connected === undefined
        ? "Connecting"
        : !connected
          ? "Offline"
          : model
            ? "Idle"
            : "No model";
  const engine = (
    <>
      <div className="row">
        Engine <b>{connected ? info?.engine : "Unavailable"}</b>
      </div>
      <div className="row">
        Selected model <b>{model || "None selected"}</b>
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
                      ["Voice", "voice", Mic],
                      ["Camera", "vision", Camera],
                      ["Share screen", "vision?screen", MonitorUp],
                      ["Operator", "operator", MousePointer2],
                    ] as const
                  ).map(([label, url, Icon]) => (
                    <Link key={label} to={"/" + url}>
                      <Icon />
                      {label}
                    </Link>
                  ))}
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
                  <div key={label} className="meter">
                    <div>
                      <Icon />
                      {label}
                      <b>
                        {value == null
                          ? "Unavailable"
                          : value + (label === "Network" ? " KiB/s" : "%")}
                      </b>
                    </div>
                    {label !== "Network" && (
                      <progress
                        aria-label={label}
                        max="100"
                        value={value ?? 0}
                      />
                    )}
                  </div>
                ))}
              </section>
            </div>
            <div className="bottomgrid">
              <section>
                <h2>
                  <Cpu /> AI Core
                  <Link aria-label="Open AI Core" to="/core">
                    <ArrowUpRight />
                  </Link>
                </h2>
                {engine}
              </section>
              <section>
                <h2>
                  <Clock3 />
                  Recent activity
                  <Link aria-label="Open activity log" to="/logs">
                    <ArrowUpRight />
                  </Link>
                </h2>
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
                {!history.length && <p>No conversations yet</p>}
                <Link to="/chat">Open chat ↗</Link>
              </section>
              <section>
                <h2>
                  <ShieldCheck />
                  Operations
                  <Link aria-label="View tasks" to="/tasks">
                    <ArrowUpRight />
                  </Link>
                </h2>
                <div className="row">
                  Running agents{" "}
                  <b>
                    {agents?.filter((a) => a.status === "running").length ??
                      "Unavailable"}
                  </b>
                </div>
                <div className="row">
                  Scheduled <b>{scheduled?.length ?? "Unavailable"}</b>
                </div>
                <div className="row">
                  Last folder check{" "}
                  <b>
                    {integrity()?.changes !== undefined
                      ? integrity()!.changes + " differences"
                      : "No baseline"}
                  </b>
                </div>
                <Link to="/security">Security overview ↗</Link>
              </section>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
