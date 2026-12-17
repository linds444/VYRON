import { IntegrityWatchIndicator, IntegrityWatchProvider } from "./IntegrityWatch";
import { OperatorStatus, stopNative } from "./Operator";
import { Suspense, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router";
import {
  LayoutDashboard,
  MessagesSquare,
  Code2,
  MousePointer2,
  Cpu,
  AudioLines,
  ScanEye,
  ShieldCheck,
  Brain,
  SquareCheckBig,
  Workflow,
  Monitor,
  Blocks,
  Activity,
  Settings,
  PanelLeft,
  Search,
  OctagonX,
  Plus,
} from "lucide-react";
import { useAppStore } from "../lib/store";
import { useTtsStore } from "../lib/tts";
import { ApprovalBell } from "../components/ApprovalBell";
import { ConversationList } from "../components/Sidebar/ConversationList";
import "./center.css";

export const modules = [
  ["", "Command Center", LayoutDashboard],
  ["chat", "Chat", MessagesSquare],
  ["code", "Code", Code2],
  ["operator", "Live Operator", MousePointer2],
  ["core", "AI Core", Cpu],
  ["voice", "Voice", AudioLines],
  ["vision", "Vision", ScanEye],
  ["security", "Cybersecurity", ShieldCheck],
  ["memory", "Memory", Brain],
  ["tasks", "Tasks", SquareCheckBig],
  ["agents", "Automations", Workflow],
  ["devices", "Devices", Monitor],
  ["data-sources", "Integrations", Blocks],
  ["logs", "Activity", Activity],
  ["settings", "Settings", Settings],
] as const;
export function stopAll() {
  stopNative();
  window.dispatchEvent(new Event("vyron-stop"));
  useTtsStore.getState().stop();
  window.speechSynthesis?.cancel();
}
function Clock() {
  const [now, set] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => set(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return <time>{now.toLocaleTimeString("en-GB")}</time>;
}
export function Layout() {
  return <IntegrityWatchProvider><LayoutContent /></IntegrityWatchProvider>;
}
function LayoutContent() {
  const { pathname } = useLocation(),
    navigate = useNavigate();
  const open = useAppStore((s) => s.sidebarOpen),
    toggle = useAppStore((s) => s.toggleSidebar);
  const streaming = useAppStore((s) => s.streamState.isStreaming);
  const [query, setQuery] = useState("");
  useEffect(() => {
    if (innerWidth < 760) useAppStore.getState().setSidebarOpen(false);
    document.title =
      (modules.find(([path]) => "/" + path === pathname)?.[1] ?? "VYRON") +
      " · VYRON";
  }, [pathname]);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 759px)");
    function resize() {
      useAppStore
        .getState()
        .setSidebarOpen(
          !media.matches && localStorage.getItem("vx-sidebar") !== "closed",
        );
    }
    function escape(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        media.matches &&
        !useAppStore.getState().commandPaletteOpen
      ) {
        useAppStore.getState().setSidebarOpen(false);
        document.getElementById("navigation-toggle")?.focus();
      }
    }
    resize();
    media.addEventListener("change", resize);
    window.addEventListener("keydown", escape);
    return () => {
      media.removeEventListener("change", resize);
      window.removeEventListener("keydown", escape);
    };
  }, []);
  return (
    <div className={"vx " + (open ? "expanded" : "collapsed")}>
      <a className="skip-content" href="#workspace-content" onClick={(event) => {
        event.preventDefault();
        document.getElementById("workspace-content")?.focus();
      }}>Skip to workspace</a>
      {open && (
        <button
          aria-label="Close navigation"
          className="shade"
          onClick={toggle}
        />
      )}
      <aside className="rail">
        <div className="brand">
          <img src="/vyron.svg" alt="" width="32" />
          VYRON
        </div>
        <nav id="modules" aria-label="Main navigation">
          {modules.map(([path, name, Icon]) => (
            <div key={path}>
              {["", "memory", "logs"].includes(path) && (
                <small>
                  {path === "" ? "Workspace" : path === "memory" ? "Management" : "System"}
                </small>
              )}
              <NavLink
                end
                to={"/" + path}
                onClick={() => {
                  if (innerWidth < 760)
                    useAppStore.getState().setSidebarOpen(false);
                }}
              >
                <Icon size={17} />
                {name}
              </NavLink>
              {path === "chat" && pathname === "/chat" && (
                <div className="history">
                  <button
                    onClick={() => {
                      const s = useAppStore.getState();
                      setQuery("");
                      s.createConversation(s.selectedModel);
                      if (innerWidth < 760) s.setSidebarOpen(false);
                    }}
                  >
                    <Plus size={15} /> New chat
                  </button>
                  <input
                    aria-label="Search chats"
                    placeholder="Search chats"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                  <ConversationList searchQuery={query} />
                </div>
              )}
            </div>
          ))}
        </nav>
        <NavLink className="railfoot" to="/get-started">
          VYRON • v1.0.1
        </NavLink>
      </aside>
      <main>
        <OperatorStatus stop={stopAll} />
        <header className="bar">
          <button
            id="navigation-toggle"
            aria-controls="modules"
            aria-expanded={open}
            aria-label="Toggle navigation"
            onClick={() => {
              if (innerWidth >= 760)
                localStorage.setItem("vx-sidebar", open ? "closed" : "open");
              toggle();
            }}
          >
            <PanelLeft size={18} />
          </button>
          <button
            aria-keyshortcuts="Control+k Meta+k"
            className="command"
            onClick={() => useAppStore.getState().setCommandPaletteOpen(true)}
          >
            <Search size={15} />
            Search models and commands
            <kbd>{navigator.platform.includes("Mac") ? "⌘" : "Ctrl"} K</kbd>
          </button>
          {streaming && (
            <button
              onClick={() => {
                const app = useAppStore.getState();
                if (app.streamState.conversationId)
                  app.selectConversation(app.streamState.conversationId);
                navigate("/chat");
              }}
            >
              Generating…
            </button>
          )}
          <Clock />
          <ApprovalBell />
          <IntegrityWatchIndicator />
          <button
            className="stop"
            title="Cancel local operator, chat, speech and capture"
            onClick={stopAll}
          >
            <OctagonX size={16} />
            Stop
          </button>
        </header>
        <div id="workspace-content" className="content" tabIndex={-1}>
          <Suspense fallback={<p role="status">Loading…</p>}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
