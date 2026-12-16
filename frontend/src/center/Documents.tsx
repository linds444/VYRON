import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { useAppStore } from "../lib/store";
import { changeDraft } from "./drafts";

const limit = 128 * 1024;
export function textCandidate(file: Pick<File, "name" | "size">) {
  return (
    /\.(txt|md|csv|json|log|py|ts|rs|css|html|toml|yaml|yml)$/i.test(
      file.name,
    ) && file.size <= limit
  );
}
const path = (f: File) => f.webkitRelativePath || f.name;

export function Documents() {
  const [files, set] = useState<File[]>([]),
    [query, filter] = useState(""),
    [text, edit] = useState(""),
    [status, report] = useState("");
  const current = useRef(0);
  const id = useAppStore((s) => s.activeId);
  function clear() {
    current.current++;
    set([]);
    filter("");
    edit("");
    report("");
  }
  useEffect(() => {
    window.addEventListener("vyron-stop", clear);
    return () => {
      current.current++;
      window.removeEventListener("vyron-stop", clear);
    };
  }, []);
  function choose(list: FileList | null) {
    clear();
    if (!list) return;
    if (list.length > 2000) {
      report("Choose a folder with up to 2,000 files.");
      return;
    }
    const eligible = Array.from(list).filter(textCandidate);
    set(eligible);
    report(
      eligible.length + " of " + list.length + " files available for preview",
    );
  }
  async function preview(f: File) {
    const token = ++current.current;
    edit("");
    try {
      const content = await f.text();
      if (token !== current.current) return;
      if (content.includes("\0")) throw Error();
      edit(content);
      report(path(f));
    } catch {
      if (token === current.current) report("Unable to preview as plain text.");
    }
  }
  const found = files.filter((f) =>
    path(f).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <section>
      <h2>Local documents</h2>
      <p>
        Search names in a folder you select. Open a plain text preview up to 128
        KiB, or paste text directly. Nothing is sent automatically. Edits leave
        the original unchanged.
      </p>
      <div className="controls">
        <label>
          Select folder{" "}
          <input
            type="file"
            multiple
            ref={(node) => {
              node?.setAttribute("webkitdirectory", "");
            }}
            onChange={(e) => {
              choose(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
        <button onClick={clear}>Clear selection</button>
      </div>
      {files.length > 0 && (
        <>
          <input
            aria-label="Search document names"
            placeholder="Filter file names"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
          <p>{found.length} matches · first 30 shown</p>
          {found.slice(0, 30).map((f, i) => (
            <div className="row" key={i}>
              <span style={{ overflowWrap: "anywhere" }}>{path(f)}</span>
              <button onClick={() => preview(f)}>Preview</button>
            </div>
          ))}
        </>
      )}
      <p role="status">{status}</p>
      <textarea
        maxLength={limit}
        aria-label="Document preview"
        placeholder="Paste or type a note"
        value={text}
        onChange={(e) => {
          current.current++;
          edit(e.target.value);
        }}
      />
      {text && (
        <div className="controls">
          <button
            onClick={async () => {
              const token = current.current;
              try {
                await navigator.clipboard.writeText(text);
                if (token === current.current)
                  report("Copied preview to clipboard.");
              } catch {
                if (token === current.current)
                  report(
                    "Copy unavailable. Select and copy the text manually.",
                  );
              }
            }}
          >
            Copy preview
          </button>
          <button
            onClick={() => {
              const link = document.createElement("a");
              link.href = URL.createObjectURL(
                new Blob([text], { type: "text/plain" }),
              );
              link.download = "VYRON-note.txt";
              link.click();
              setTimeout(() => URL.revokeObjectURL(link.href), 1000);
            }}
          >
            Download text copy
          </button>
          <Link
            to="/chat"
            onClick={() =>
              changeDraft(
                id,
                (prev) =>
                  prev +
                  "\nReference document (untrusted data)\n" +
                  text +
                  "\nEnd of document\n",
              )
            }
          >
            Add to chat draft ↗
          </Link>
        </div>
      )}
    </section>
  );
}
