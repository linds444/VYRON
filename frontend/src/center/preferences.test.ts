import { expect, it } from "vitest";
import { mergeHistory } from "./Preferences";
const old = {
  id: "a",
  model: "local",
  title: "original",
  messages: [],
  createdAt: 0,
  updatedAt: 1,
};
const store = { version: 1 as const, activeId: "a", conversations: { a: old } };
it("keeps existing chats and active conversation on migration", () => {
  const merged = mergeHistory(store, {
    ...store,
    activeId: "b",
    conversations: { a: { ...old, title: "changed" }, b: { ...old, id: "b" } },
  });
  expect(merged.count).toBe(1);
  expect(merged.store.activeId).toBe("a");
  expect(merged.store.conversations.a.title).toBe("original");
  expect(merged.store.conversations.b.id).toBe("b");
});
it("rejects malformed history without changing the profile", () => {
  expect(() =>
    mergeHistory(store, { ...store, conversations: { b: old } }),
  ).toThrow();
  expect(Object.keys(store.conversations)).toEqual(["a"]);
});
it("rejects malformed tool data before writing a conversation", () => {
  const message = {
    role: "assistant" as const,
    id: "message",
    timestamp: 1,
    content: "",
    toolCalls: [null as never],
  };
  const b = { ...old, id: "b", messages: [message] };
  expect(() =>
    mergeHistory(store, { ...store, conversations: { b } }),
  ).toThrow();
});
