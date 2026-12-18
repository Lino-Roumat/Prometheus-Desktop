import type { StreamEvent } from "./ollama";

export const STOPPED_RESPONSE = "Response stopped.";
export type TerminalEvent = Extract<StreamEvent, { type: "done" | "cancelled" | "error" }>;
type DeltaEvent = Extract<StreamEvent, { type: "token" | "thinking" | "toolCalls" }>;

/** A channel can fail before sending a terminal event, or deliver one twice.
 * Only the first terminal outcome wins; asynchronous persistence belongs to the caller. */
export function awaitChatTerminal(
  start: (onEvent: (event: StreamEvent) => void) => Promise<void>,
  onDelta: (event: DeltaEvent) => void,
  terminalGraceMs = 1000,
): Promise<TerminalEvent> {
  return new Promise((resolve) => {
    let settled = false;
    let grace: ReturnType<typeof setTimeout> | undefined;
    const finish = (event: TerminalEvent) => {
      if (settled) return;
      settled = true;
      clearTimeout(grace);
      resolve(event);
    };
    const fail = (error: unknown) => finish({ type: "error", message: String(error) });
    const receive = (event: StreamEvent) => {
      if (settled) return;
      if (event.type === "token" || event.type === "thinking" || event.type === "toolCalls") {
        try { onDelta(event); } catch (error) { fail(error); }
      } else finish(event);
    };
    try {
      start(receive).then(() => {
        // Channel delivery can lag slightly behind the command response.
        if (!settled) grace = setTimeout(() => fail("The model disconnected before completing its answer. Try again."), terminalGraceMs);
      }, fail);
    } catch (error) {
      fail(error);
    }
  });
}
