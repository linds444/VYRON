import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "../lib/api";
import type { ConversationStore } from "../types";

type Bindings = { active: string | null; emergency: boolean };
export function DesktopPreferences() {
  const [state, set] = useState<Bindings>(),
    [message, report] = useState(""),
    [busy, wait] = useState(false);
  async function apply(key?: string) {
    wait(true);
    try {
      const value = await invoke<Bindings>("desktop_bindings", {
        key: key ?? null,
      });
      set(value);
      report(
        !value.active
          ? "Activation shortcut unavailable. Choose another."
          : key
            ? "Saved"
            : "",
      );
    } catch (error) {
      report(String(error));
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    if (isTauri()) void apply();
  }, []);
  if (!isTauri()) return null;
  const keys = ["F8", "F9", "F10", "F11"].map(
    (k) => "CommandOrControl+Shift+" + k,
  );
  return (
    <div className="py-3 text-sm">
      <label>
        Show VYRON{" "}
        <select
          className="ml-2 rounded border p-1"
          style={{ background: "var(--color-bg-secondary)" }}
          disabled={busy}
          value={state?.active ?? ""}
          onChange={(e) => apply(e.target.value)}
        >
          {!keys.includes(state?.active ?? "") && (
            <option disabled value={state?.active ?? ""}>
              {state?.active || "Choose shortcut"}
            </option>
          )}
          {keys.map((k) => (
            <option key={k} value={k}>
              {k.replace(
                "CommandOrControl",
                navigator.platform.includes("Mac") ? "Cmd" : "Ctrl",
              )}
            </option>
          ))}
        </select>
      </label>
      <p role="status">{message}</p>
      {state && (
        <p className="mt-2">
          {state.emergency
            ? "Emergency stop · Ctrl + Alt + Esc"
            : "Emergency shortcut unavailable. Use Stop in the tray or app."}
        </p>
      )}
    </div>
  );
}

// Import an existing export without replacing the active profile or colliding IDs.
export function mergeHistory(
  current: ConversationStore,
  incoming: ConversationStore,
) {
  if (
    incoming?.version !== 1 ||
    !incoming.conversations ||
    typeof incoming.conversations !== "object" ||
    Array.isArray(incoming.conversations)
  )
    throw Error("Invalid export");
  const conversations = { ...current.conversations };
  let count = 0;
  for (const [key, c] of Object.entries(incoming.conversations)) {
    if (
      !c ||
      c.id !== key ||
      !key ||
      typeof c.title !== "string" ||
      !Number.isFinite(c.updatedAt) ||
      !Array.isArray(c.messages) ||
      !c.messages.every(
        (m) =>
          m &&
          typeof m.content === "string" &&
          typeof m.role === "string" &&
          (!m.toolCalls || Array.isArray(m.toolCalls)),
      )
    )
      throw Error("Invalid conversation");
    if (key in conversations) continue;
    conversations[key] = c;
    count++;
  }
  return { count, store: { ...current, conversations } };
}
