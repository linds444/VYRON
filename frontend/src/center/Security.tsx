import { AppSignature } from "./AppSignature";
import { Integrity } from "./Integrity";
import { IntegrityWatch } from "./IntegrityWatch";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { apiFetch, isTauri } from "../lib/api";
import { localServer } from "./Media";
import { operation, run } from "./Operator";

interface HostReport {
  processes: {
    name: string;
    pid: number;
    ppid: number;
    memory_percent: number | null;
    cpu_percent: number | null;
  }[];
  connections:
    | {
        pid: number | null;
        local: (string | number)[];
        remote: (string | number)[];
        state: string;
      }[]
    | null;
  tools: Record<string, boolean>;
}
interface Report {
  count: number;
  findings: { line: number; rule: string; guide: string }[];
}
export function Security({ hardware }: { hardware: React.ReactNode }) {
  const [snapshot, show] = useState<HostReport>(),
    [filter, search] = useState(""),
    [error, fail] = useState("");
  const [file, select] = useState<File>(),
    [digest, hash] = useState(""),
    [baseline, save] = useState(""),
    [report, results] = useState<Report>();
  const [busy, wait] = useState(false);
  const serial = useRef(0);
  const { pending, paused, status, result, audit } = operation();
  async function inspect(source = false) {
    fail("");
    wait(true);
    try {
      if (!localServer()) throw Error("A loopback server is required.");
      const response = await apiFetch(
        "/v1/center/" + (source ? "source" : "inspection"),
        {
          method: source ? "POST" : "GET",
          headers: { "X-Vyron": "1", "Content-Type": "text/plain" },
          body: source ? await file!.text() : undefined,
          redirect: "error",
        },
      );
      const data = await response.json();
      if (!response.ok) throw Error(data.detail || "Inspection unavailable");
      if (source) results(data);
      else show(data);
    } catch (e) {
      fail(e instanceof Error ? e.message : "Inspection unavailable");
    } finally {
      wait(false);
    }
  }
  async function fingerprint(f?: File) {
    const id = ++serial.current;
    select(undefined);
    hash("");
    results(undefined);
    fail("");
    if (!f) return;
    if (f.size > 64 * 1024 * 1024) {
      fail("Select a file up to 64 MiB.");
      return;
    }
    try {
      const bytes = await crypto.subtle.digest(
        "SHA-256",
        await f.arrayBuffer(),
      );
      if (id === serial.current) {
        select(f);
        hash(
          Array.from(new Uint8Array(bytes), (b) =>
            b.toString(16).padStart(2, "0"),
          ).join(""),
        );
      }
    } catch {
      fail("Could not calculate SHA-256.");
    }
  }
  const match = (line: string) =>
    line.toLowerCase().includes(filter.toLowerCase());
  return (
    <>
      <h1>Cybersecurity</h1>
      <Integrity />
      <IntegrityWatch />
      <AppSignature />
      <section>
        <h2>System Guardian</h2>
        {hardware}
        <div className="row">
          Firewall and encryption
          <button
            disabled={!isTauri() || !!pending || paused}
            onClick={() => run("security.status")}
          >
            Check on desktop
          </button>
        </div>
        {audit[0]?.includes("security.status") && (
          <pre>{result?.output || status}</pre>
        )}
        <p>
          Review automatic updates and disk encryption in system settings.
          Missing data does not indicate a threat.
        </p>
      </section>
      <section>
        <h2>File Guardian</h2>
        <p>
          Choose a local file to compute SHA-256. Set a session baseline, then
          select the file again to compare.
        </p>
        <input
          type="file"
          aria-label="File to hash"
          disabled={busy}
          onChange={(e) => {
            fingerprint(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        {file && (
          <>
            <p>
              {file.name} · {file.size} bytes ·{" "}
              {new Date(file.lastModified).toLocaleString()}
            </p>
            <code>{digest}</code>
            <div className="row">
              {baseline
                ? baseline === digest
                  ? "Matches baseline"
                  : "Digest differs from baseline"
                : "No baseline"}
              <button onClick={() => save(digest)}>Set baseline</button>
            </div>
            <h2>Code security</h2>
            <p>
              Send the selected Python file (up to 256 KiB) to the local server
              for isolated Ruff security rules. Matches require review.
            </p>
            <button
              disabled={
                busy || !file.name.endsWith(".py") || file.size > 262144
              }
              onClick={() => inspect(true)}
            >
              Run local Ruff check
            </button>
            {report && (
              <>
                <p>{report.count} potential findings · showing up to 100</p>
                {report.findings.map((f, i) => (
                  <div className="row" key={i}>
                    Line {f.line} · {f.rule}
                    {f.guide?.startsWith("https://docs.astral.sh/") && (
                      <a href={f.guide} target="_blank" rel="noreferrer">
                        Rule guidance ↗
                      </a>
                    )}
                  </div>
                ))}
                <a
                  download="vyron-findings.json"
                  href={
                    "data:application/json," +
                    encodeURIComponent(JSON.stringify(report, null, 2))
                  }
                >
                  Export report
                </a>
              </>
            )}
          </>
        )}
      </section>
      {error && <p role="alert">{error}</p>}
      <section>
        <h2>Network Monitor & Process Inspector</h2>
        <p>
          Read a passive snapshot of up to 500 local connections and 500
          processes. No active probes. CPU usage needs a second sample.
        </p>
        <div className="controls">
          <button onClick={() => inspect()} disabled={busy}>
            {snapshot ? "Refresh" : "Inspect this host"}
          </button>
          {snapshot && (
            <input
              aria-label="Filter snapshot"
              placeholder="Filter by PID, name or address"
              value={filter}
              onChange={(e) => search(e.target.value)}
            />
          )}
        </div>
        {snapshot && (
          <>
            <p>Connections · PID / local / remote / state</p>
            <pre>
              {snapshot.connections
                ?.map((c) =>
                  [c.pid, c.local.join(":"), c.remote.join(":"), c.state].join(
                    "  ",
                  ),
                )
                .filter(match)
                .join("\n") ?? "Unavailable with current permissions"}
            </pre>
            <p>Processes · PID / parent / name / memory / CPU</p>
            <pre>
              {snapshot.processes
                .map((p) =>
                  [
                    p.pid,
                    p.ppid,
                    p.name,
                    p.memory_percent?.toFixed(2) + "%",
                    p.cpu_percent == null ? "—" : p.cpu_percent + "%",
                  ].join("  "),
                )
                .filter(match)
                .join("\n")}
            </pre>
            <p>Local tools · detection only except Ruff</p>
            {Object.entries(snapshot.tools).map(([k, v]) => (
              <div className="row" key={k}>
                {k}
                <b>{v ? "Detected" : "Not detected"}</b>
              </div>
            ))}
          </>
        )}
      </section>
      <section>
        <h2>AI security</h2>
        <p>
          Operator permissions ·{" "}
          {operation.getState().assisted ? "Assisted" : "Observe"} ·{" "}
          {pending || "No pending native action"}
        </p>
        {audit.slice(0, 5).map((a, i) => (
          <p key={i}>{a}</p>
        ))}
        <Link to="/operator">Review operator permissions ↗</Link>
      </section>
    </>
  );
}
