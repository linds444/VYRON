import { create } from "zustand";
import { useAppStore } from "../lib/store";

export type AgentMode = "auto" | "direct" | "configured";
export const chatSession = create(() => ({ mode: "auto" as AgentMode }));

// The streaming task can outlive the route that started it.
export function bindStream(controller: AbortController, model: string) {
  const cancel = () => controller.abort();
  const unsubscribe = useAppStore.subscribe((state, previous) => {
    if (
      state.selectedModel !== previous.selectedModel &&
      state.selectedModel !== model
    )
      cancel();
  });
  window.addEventListener("vyron-stop", cancel);
  window.addEventListener("vyron-stop-chat", cancel);
  return () => {
    unsubscribe();
    window.removeEventListener("vyron-stop", cancel);
    window.removeEventListener("vyron-stop-chat", cancel);
  };
}
export function stopStreaming() {
  window.dispatchEvent(new Event("vyron-stop-chat"));
}
