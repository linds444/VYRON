import { expect, it } from "vitest";
import { coreState } from "./status";
const idle = {
  connected: true,
  model: "local",
  listening: false,
  speaking: false,
  observing: false,
  paused: false,
  approval: false,
  running: false,
  thinking: false,
  warning: false,
  error: false,
};
it("maps current activity and does not invent readiness", () => {
  expect(coreState(idle)).toBe("Idle");
  expect(coreState({ ...idle, connected: false })).toBe("Offline");
  expect(coreState({ ...idle, model: "" })).toBe("No model");
  for (const [flag, label] of Object.entries({
    listening: "Listening",
    speaking: "Speaking",
    observing: "Observing",
    running: "Executing",
    thinking: "Thinking",
    paused: "Paused",
    approval: "Awaiting approval",
    warning: "Warning",
    error: "Error",
  })) {
    expect(coreState({ ...idle, [flag]: true })).toBe(label);
  }
  expect(coreState({ ...idle, paused: true, approval: true })).toBe("Paused");
});
