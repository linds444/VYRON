import { it, expect } from "vitest";
import { retryContext } from "./retry";
const question = {
  id: "q",
  role: "user" as const,
  content: "Why?",
  timestamp: 1,
};
const reply = {
  id: "a",
  role: "assistant" as const,
  content: "Request failed",
  timestamp: 2,
};
it("resends the context without changing history or including a failed answer", () => {
  const history = [question, reply];
  expect(retryContext(history)).toEqual([question]);
  expect(history).toHaveLength(2);
});
it("requires review after research or tool activity", () => {
  expect(
    retryContext([question, { ...reply, isResearch: true }]),
  ).toBeUndefined();
  expect(
    retryContext([
      question,
      {
        ...reply,
        toolCalls: [
          { id: "a", tool: "tool", arguments: "{}", status: "success" },
        ],
      },
    ]),
  ).toBeUndefined();
});
it("uses the original question across repeated retries", () => {
  expect(
    retryContext([
      question,
      reply,
      { ...question, id: "again", retryOf: question.id },
      reply,
    ]),
  ).toEqual([question]);
});
