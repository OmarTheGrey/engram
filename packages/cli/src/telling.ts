// What a command says while it works on a long log (card GV59d6): one way for
// every command, the server's longWork. On stderr, so no answer and no --json
// output changes; where there is no terminal to say it on, wherever the Io's
// `say` puts it (an MCP call's progress notifications, or nowhere).
import type { Db } from "@engram/core";
import { longWork } from "@engram/server";
import type { Io } from "./run.ts";

/**
 * Says that `engram <name>` is `doing` its work over `db`, when the log is
 * long, and then how far it is, for as long as the handle is open. `counts`
 * false for a command that answers one actor: how far it is would count what
 * others hold.
 */
export function tell(
  io: Pick<Io, "err" | "say">,
  db: Db,
  name: string,
  doing: string,
  counts = true,
): void {
  const say = io.say ?? ((line: string) => io.err(`${line}\n`));
  longWork(db, say, { name: `engram ${name}`, doing, counts });
}
