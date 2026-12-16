import type { ChatMessage } from "../types";

// Keep past attempts in the visible transcript. Send the same context again
// without feeding the failed answer back to the model.
export function retryContext(messages: ChatMessage[]) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const item = messages[i];
    if (item.toolCalls?.length || item.isResearch) return;
    if (item.role === "user" && item.content.trim()) {
      if (!item.retryOf) return messages.slice(0, i + 1);
      const original = messages.findIndex(
        (m) =>
          m.id === item.retryOf &&
          m.role === "user" &&
          m.content === item.content,
      );
      if (original < 0 || original >= i) return;
      return messages.slice(0, original + 1);
    }
  }
}
