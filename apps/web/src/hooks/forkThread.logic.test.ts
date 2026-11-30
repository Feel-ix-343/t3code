import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { StartThreadTurnInput } from "@t3tools/client-runtime/operations";
import { EnvironmentId, MessageId, ThreadId, type ScopedThreadRef } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";

import { type ForkThenSendSteps, forkThenSend } from "./forkThread.logic";

const environmentId = EnvironmentId.make("env");
const sourceThreadRef = scopeThreadRef(environmentId, ThreadId.make("source"));
const targetThreadId = ThreadId.make("fork");
const targetThreadRef = scopeThreadRef(environmentId, targetThreadId);

function recordSteps(outcomes: { fork?: boolean; wait?: boolean; send?: boolean } = {}) {
  const calls: Array<
    | { step: "fork" }
    | { step: "wait" | "discard" | "open"; threadRef: ScopedThreadRef }
    | { step: "send"; threadRef: ScopedThreadRef; input: StartThreadTurnInput }
  > = [];
  const steps: ForkThenSendSteps = {
    fork: async () => {
      calls.push({ step: "fork" });
      return outcomes.fork ?? true;
    },
    waitForThread: async (threadRef) => {
      calls.push({ step: "wait", threadRef });
      return outcomes.wait ?? true;
    },
    startTurn: async (threadRef, input) => {
      calls.push({ step: "send", threadRef, input });
      return outcomes.send ?? true;
    },
    discard: (threadRef) => {
      calls.push({ step: "discard", threadRef });
    },
    open: async (threadRef) => {
      calls.push({ step: "open", threadRef });
    },
  };
  return { calls, steps };
}

const input = {
  sourceThreadRef,
  targetThreadId,
  interactionMode: "default" as const,
  messageId: () => MessageId.make("message"),
  now: () => "2026-11-30T00:00:00.000Z",
};

const firstMessage = {
  message: { text: "try the other approach", attachments: [], titleSeed: "try the other approach" },
  runtimeMode: "full-access" as const,
  modelSelection: undefined,
};

describe("forkThenSend", () => {
  it("forks, sends the prompt to the fork rather than the source, then opens the fork", async () => {
    const { calls, steps } = recordSteps();
    await expect(forkThenSend({ ...input, firstMessage }, steps)).resolves.toBe(true);
    expect(calls.map((call) => call.step)).toEqual(["fork", "wait", "send", "open"]);
    const send = calls.find((call) => call.step === "send");
    expect(send).toMatchObject({
      threadRef: targetThreadRef,
      input: {
        threadId: targetThreadId,
        message: { role: "user", text: "try the other approach", attachments: [] },
        titleSeed: "try the other approach",
        runtimeMode: "full-access",
        interactionMode: "default",
      },
    });
    expect(send?.step === "send" && send.input.threadId).not.toBe(sourceThreadRef.threadId);
    expect(calls.at(-1)).toEqual({ step: "open", threadRef: targetThreadRef });
  });

  it("opens the fork with nothing sent when there is no prompt", async () => {
    const { calls, steps } = recordSteps();
    await expect(forkThenSend(input, steps)).resolves.toBe(true);
    expect(calls.map((call) => call.step)).toEqual(["fork", "wait", "open"]);
  });

  it("sends nothing when the fork fails", async () => {
    const { calls, steps } = recordSteps({ fork: false });
    await expect(forkThenSend({ ...input, firstMessage }, steps)).resolves.toBe(false);
    expect(calls.map((call) => call.step)).toEqual(["fork"]);
  });

  it("drops the empty fork and stays put when its first message fails", async () => {
    const { calls, steps } = recordSteps({ send: false });
    await expect(forkThenSend({ ...input, firstMessage }, steps)).resolves.toBe(false);
    expect(calls.map((call) => call.step)).toEqual(["fork", "wait", "send", "discard"]);
    expect(calls.at(-1)).toEqual({ step: "discard", threadRef: targetThreadRef });
  });
});
