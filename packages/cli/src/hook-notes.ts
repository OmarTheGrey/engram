// The blocks no log holds (card GV65's review). A hook answers its harness and
// ends, so a log it cannot write is seen by nobody: the process that failed to
// record a block leaves one line here, and `engram doctor` reports them. A
// line says when, who, which kind of block and why it was not recorded, never
// what was attempted.
import { appendFileSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Bypass } from "@engram/core";
import type { Io } from "./run.ts";

export const unrecordedPath = (home: string) => join(home, ".engram", "hook-unrecorded.jsonl");
/** Past this size no line is added: the count is then a floor, and the first lines say enough. */
const MOST_BYTES = 65_536;

/** A block whose record was lost with the process that was making it: what is answered, and what is left here. */
export interface Lost extends Pick<Bypass, "store" | "route"> {
  as: string;
  why: string;
  /** The deny, as it is printed. */
  deny: unknown;
}

export function noteUnrecorded(
  io: Pick<Io, "home" | "now">,
  found: Pick<Bypass, "store" | "route">,
  actor: string,
  why: string,
): void {
  const file = unrecordedPath(io.home);
  try {
    mkdirSync(dirname(file), { recursive: true });
    if ((statSync(file, { throwIfNoEntry: false })?.size ?? 0) > MOST_BYTES) return;
    const line = { at: io.now(), actor, store: found.store, route: found.route ?? "command", why };
    appendFileSync(file, `${JSON.stringify({ ...line, why: why.slice(0, 300) })}\n`);
  } catch {
    // The deny has said that the block may not be in the log.
  }
}

/** What doctor says of them, or undefined when there are none. */
export function unrecordedText(home: string): string | undefined {
  const file = unrecordedPath(home);
  let lines: string[];
  try {
    lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
  } catch {
    return undefined;
  }
  if (lines.length === 0) return undefined;
  let last: { at?: string; why?: string } = {};
  try {
    last = JSON.parse(lines.at(-1) as string);
  } catch {
    // A line cut short still counts.
  }
  return `${lines.length} blocked ${lines.length === 1 ? "call is" : "calls are"} not in the log, the last at ${last.at ?? "an unknown time"}: ${last.why ?? "no reason kept"}; when the log can be written again, delete ${file}`;
}
