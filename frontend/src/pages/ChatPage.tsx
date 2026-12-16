import { useEffect, useRef } from "react";
import { ChatArea } from '../components/Chat/ChatArea';
import { SystemPanel } from '../components/Chat/SystemPanel';
import { useAppStore } from '../lib/store';

export function ChatPage() {
  const workspace = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!window.ResizeObserver) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width <= 740) useAppStore.getState().setSystemPanelOpen(false);
    });
    observer.observe(workspace.current!);
    return () => observer.disconnect();
  }, []);
  const systemPanelOpen = useAppStore((s) => s.systemPanelOpen);

  return (
    <div ref={workspace} className="chat-workspace flex h-full overflow-hidden">
      <div className="flex-1 min-w-0">
        <ChatArea />
      </div>
      {systemPanelOpen && <SystemPanel />}
    </div>
  );
}
