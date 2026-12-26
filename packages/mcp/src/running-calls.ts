// The calls one MCP HTTP session is answering (card GV34): transports.ts ends
// a session by giving it nothing new and closing its transport when the last
// of them is answered, or gives them up. The SDK's transport drops a pending
// reply when it closes, so a call given up is answered here, by its own
// request ids. Nothing of a call is kept once it is answered: a session lives
// as long as an agent works, and each body may be large.

/**
 * What a call is told when its session ended and the server waits for it no
 * longer: its outcome is not known here, so it is never told that it failed.
 * A client that took it for a failure would send a write again, and store it
 * twice.
 */
export const OUTCOME_UNKNOWN =
  "no answer: this session ended while the call was running, and the server is no longer waiting for it. The call was not cancelled: it may have finished, or may still finish, so what it writes may be stored. Start a new session and look (memory_read, memory_events) before you send it again";

/** The answer to a body whose calls were given up, by the ids it asked under; a body not read yet has none. */
function givenUp(message: unknown): Response {
  const ids = (Array.isArray(message) ? message : [message]).flatMap((m) =>
    typeof m === "object" && m !== null && "id" in m ? [(m as { id: unknown }).id] : [],
  );
  const answers = (ids.length === 0 ? [null] : ids).map((id) => ({
    jsonrpc: "2.0",
    id,
    error: { code: -32001, message: OUTCOME_UNKNOWN },
  }));
  return Response.json(Array.isArray(message) ? answers : answers[0]);
}

export class RunningCalls {
  /** One give-up for each call not yet answered. */
  readonly #running = new Set<() => void>();
  /** Called when the last call is answered; set while an ended session waits for that. */
  onDrained: (() => void) | undefined;

  /** The calls not yet answered. */
  get size(): number {
    return this.#running.size;
  }

  /**
   * Answers one request: reads its body, then `answer(message)`, unless it is
   * given up first. `read` answers undefined for a body that is no JSON, which
   * the SDK's transport refuses in its own words.
   */
  async answer(
    read: () => Promise<unknown>,
    answer: (message: unknown) => Promise<Response>,
  ): Promise<Response> {
    let message: unknown;
    let up = false;
    let giveUp = () => {};
    const given = new Promise<Response>((tell) => {
      giveUp = () => {
        up = true;
        tell(givenUp(message));
      };
    });
    this.#running.add(giveUp);
    try {
      const answered = (async () => {
        message = await read();
        // Given up before it was sent on: it is not run at all.
        return up ? given : answer(message);
      })();
      return await Promise.race([answered, given]);
    } finally {
      this.#running.delete(giveUp);
      if (this.#running.size === 0) this.onDrained?.();
    }
  }

  /** Answers every running call that its outcome is not known. */
  giveUp(): void {
    for (const give of [...this.#running]) give();
  }
}
