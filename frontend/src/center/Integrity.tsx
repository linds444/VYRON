import { useEffect, useRef, useState } from "react";
import { apiFetch } from "../lib/api";
import { localServer } from "./Media";

type Fingerprints = Record<string, string>;
const key = "vyron.integrity.v1";
interface RecordSet {
  files: Fingerprints;
  changes: number;
  checked: string;
}
export function integrity(): RecordSet | undefined {
  try {
    const r = JSON.parse(localStorage.getItem(key) || "null");
    if (
      r?.files &&
      Number.isSafeInteger(r.changes) &&
      typeof r.checked === "string"
    )
      return r;
  } catch {}
}
export function diff(previous: Fingerprints, next: Fingerprints) {
  const added = Object.keys(next).filter((id) => !(id in previous));
  const removed = Object.keys(previous).filter((id) => !(id in next));
  const changed = Object.keys(next).filter(
    (id) => id in previous && previous[id] !== next[id],
  );
  return {
    added,
    removed,
    changed,
    total: added.length + removed.length + changed.length,
  };
}
async function digest(buffer: ArrayBuffer) {
  const bytes = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export function Integrity() {
  const [baseline, save] = useState(integrity);
  const [current, set] = useState<Fingerprints>();
  const [names, label] = useState<Record<string, string>>({});
  const [project, select] = useState<File[]>([]);
  const [status, report] = useState("");
  const [busy, wait] = useState(false);
  const task = useRef<AbortController | null>(null);
  useEffect(() => {
    function cancel() {
      task.current?.abort();
    }
    window.addEventListener("vyron-stop", cancel);
    return () => {
      cancel();
      window.removeEventListener("vyron-stop", cancel);
    };
  }, []);
  function persist(record?: RecordSet) {
    try {
      if (record) localStorage.setItem(key, JSON.stringify(record));
      else localStorage.removeItem(key);
      save(record);
    } catch {
      report("Unable to update local baseline.");
    }
  }
  async function scan(files: File[]) {
    set(undefined);
    select([]);
    report("");
    if (!files.length) return;
    if (
      files.length > 500 ||
      files.some((f) => f.size > 16 * 1024 ** 2) ||
      files.reduce((n, f) => n + f.size, 0) > 128 * 1024 ** 2
    ) {
      report("Selection exceeds limits. No comparison performed.");
      return;
    }
    const controller = new AbortController();
    task.current = controller;
    wait(true);
    const next: Fingerprints = {},
      paths: Record<string, string> = {};
    try {
      for (const f of files) {
        controller.signal.throwIfAborted();
        const path = f.webkitRelativePath || f.name;
        const id = await digest(new TextEncoder().encode(path).buffer);
        if (id in next) throw Error("Duplicate path");
        paths[id] = path;
        next[id] = await digest(await f.arrayBuffer());
      }
      controller.signal.throwIfAborted();
      set(next);
      label(paths);
      select(files.filter((f) => f.name.endsWith(".py") && f.size <= 262144));
      if (baseline)
        persist({
          ...baseline,
          checked: new Date().toISOString(),
          changes: diff(baseline.files, next).total,
        });
    } catch {
      report("Scan stopped or unreadable. Baseline unchanged.");
    } finally {
      wait(false);
    }
  }
  async function review() {
    if (!localServer()) return report("Local server required.");
    const controller = new AbortController();
    task.current = controller;
    wait(true);
    const lines: string[] = [];
    try {
      for (const f of project) {
        controller.signal.throwIfAborted();
        const r = await apiFetch("/v1/center/source", {
          method: "POST",
          headers: { "X-Vyron": "1", "Content-Type": "text/plain" },
          body: await f.text(),
          redirect: "error",
          signal: controller.signal,
        });
        if (!r.ok) throw Error();
        const data = await r.json();
        lines.push(
          (f.webkitRelativePath || f.name) +
            " · " +
            data.count +
            " findings\n" +
            data.findings
              .map(
                (x: { rule: string; line: number }) =>
                  x.rule + " line " + x.line,
              )
              .join(", "),
        );
      }
      report(lines.join("\n"));
    } catch {
      report(
        "Review incomplete. " +
          lines.length +
          " files checked.\n" +
          lines.join("\n"),
      );
    } finally {
      wait(false);
    }
  }
  const changes = current && baseline && diff(baseline.files, current);
  return (
    <section>
      <h2>Project integrity</h2>
      <p>
        Choose the same folder each time. One local baseline stores SHA-256
        hashes of paths and contents, a timestamp and change count. Up to 500
        files, 16 MiB each and 128 MiB total. Comparisons run on selection.
      </p>
      <input
        aria-label="Select project folder"
        type="file"
        multiple
        ref={(el) => {
          el?.setAttribute("webkitdirectory", "");
        }}
        disabled={busy}
        onChange={(e) => {
          void scan(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      {busy && (
        <button onClick={() => task.current?.abort()}>Stop check</button>
      )}
      {baseline && (
        <p>
          {Object.keys(baseline.files).length} baseline files ·{" "}
          {baseline.changes} differences ·{" "}
          {new Date(baseline.checked).toLocaleString()}
        </p>
      )}
      {changes && (
        <pre>
          {changes.added.length} added · {changes.changed.length} modified ·{" "}
          {changes.removed.length} missing{"\n"}
          {[...changes.changed, ...changes.added]
            .map((id) => names[id])
            .join("\n")}
        </pre>
      )}
      <div className="controls">
        {current && (
          <button
            disabled={busy}
            onClick={() =>
              persist({
                files: current,
                changes: 0,
                checked: new Date().toISOString(),
              })
            }
          >
            {baseline ? "Replace" : "Save"} baseline ·{" "}
            {Object.keys(current).length} files
          </button>
        )}
        {baseline && (
          <button disabled={busy} onClick={() => persist()}>
            Forget baseline
          </button>
        )}
      </div>
      {project.length > 0 && (
        <>
          <p>
            Local Ruff review sends selected .py files up to 256 KiB each to the
            loopback server. Maximum 25 eligible files. Review the list before
            sending.
          </p>
          <details>
            <summary>{project.length} eligible files</summary>
            <pre>
              {project.map((f) => f.webkitRelativePath || f.name).join("\n")}
            </pre>
          </details>
          <button disabled={busy || project.length > 25} onClick={review}>
            Review Python files locally
          </button>
        </>
      )}
      <pre role="status">{status}</pre>
    </section>
  );
}
