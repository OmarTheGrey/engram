// What a command may leave behind it as it returns. Out of connect.ts since
// card GV59c: `run` waits for this after every command, and most never
// connect. connect.ts exports drainExports as before.

/**
 * Decision exports still sending when their command returned; `run` awaits
 * them (drainExports) so an OTLP post is not cut off by the process ending.
 */
export const pending = new Set<Promise<void>>();

/** Waits for every decision export a closed connection is still sending. */
export async function drainExports(): Promise<void> {
  while (pending.size > 0) await Promise.all([...pending]);
}
