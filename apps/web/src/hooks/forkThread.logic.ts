import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { StartThreadTurnInput } from "@t3tools/client-runtime/operations";
import type {
  MessageId,
  ModelSelection,
  ProviderInteractionMode,
  RuntimeMode,
  ScopedThreadRef,
  ThreadId,
} from "@t3tools/contracts";

/** What `/fork <prompt>` sends as the fork's first message, with the source composer's settings. */
export interface ForkFirstMessage {
  readonly message: Pick<StartThreadTurnInput["message"], "text" | "attachments" | "context"> & {
    readonly titleSeed: string;
  };
  readonly runtimeMode: RuntimeMode;
  readonly modelSelection: ModelSelection | undefined;
}

export interface ForkThenSendSteps {
  /** Dispatches the fork into `targetThreadId`; resolves false once it reported a failure. */
  readonly fork: () => Promise<boolean>;
  /** Resolves false once it reported that the fork never reached this client. */
  readonly waitForThread: (threadRef: ScopedThreadRef) => Promise<boolean>;
  /** Resolves false once it reported the failure. */
  readonly startTurn: (threadRef: ScopedThreadRef, input: StartThreadTurnInput) => Promise<boolean>;
  /** Drops a fork whose first message did not go through, so a retry does not leave a copy. */
  readonly discard: (threadRef: ScopedThreadRef) => void;
  readonly open: (threadRef: ScopedThreadRef) => Promise<void>;
}

/**
 * Forks `sourceThreadRef` into `targetThreadId`, sends `firstMessage` to the fork (never the
 * source), then opens the fork. Resolves true once the fork is open.
 */
export async function forkThenSend(
  input: {
    readonly sourceThreadRef: ScopedThreadRef;
    readonly targetThreadId: ThreadId;
    readonly interactionMode: ProviderInteractionMode;
    readonly firstMessage?: ForkFirstMessage | undefined;
    readonly messageId: () => MessageId;
    readonly now: () => string;
  },
  steps: ForkThenSendSteps,
): Promise<boolean> {
  const targetThreadRef = scopeThreadRef(input.sourceThreadRef.environmentId, input.targetThreadId);
  if (!(await steps.fork())) return false;
  if (!(await steps.waitForThread(targetThreadRef))) return false;
  const first = input.firstMessage;
  if (first !== undefined) {
    const { titleSeed, ...content } = first.message;
    const sent = await steps.startTurn(targetThreadRef, {
      threadId: input.targetThreadId,
      message: { messageId: input.messageId(), role: "user", ...content },
      ...(first.modelSelection === undefined ? {} : { modelSelection: first.modelSelection }),
      titleSeed,
      runtimeMode: first.runtimeMode,
      interactionMode: input.interactionMode,
      createdAt: input.now(),
    });
    if (!sent) {
      steps.discard(targetThreadRef);
      return false;
    }
  }
  await steps.open(targetThreadRef);
  return true;
}
