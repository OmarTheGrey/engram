// The hook's short path (card GV59c). A harness starts `engram hook` before
// every tool call, and nearly every call has nothing to do with a store. The
// watching process (hook-guard.ts) therefore asks the check itself first: the
// same check over the same scope as the process that decides (hook-scope.ts,
// core's no-bypass), not a second, smaller set of rules. It loads that check
// and nothing else of Engram.
//
// It can say one thing only: that the full hook would find nothing. It says so
// when the check ran to its end and found nothing, having asked the disk only
// of paths that surely answer (core's no-bypass/local.ts: a disk call in this
// process could not be ended) and having spent a small budget. Everything else
// is the full hook's, as before this card: a call that is a bypass, a flag, an
// input or a path not understood, a drive that may not answer, a check cut
// short. So a block, its words and its record always come from the full hook.
import { realpathSync } from "node:fs";
import { PassThrough } from "node:stream";
import { parseArgs } from "node:util";
import { provablyHarmless, surelyAnswers } from "@engram/core/no-bypass";
import {
  harnessBypass,
  isEngramToolCall,
  isHarnessInput,
  type PreToolUseInput,
} from "@engram/mcp/hook-check";
import { HARNESSES } from "./harness-settings.ts";
import { type Watch, type Watched, watchHook } from "./hook-guard.ts";
import { HOOK_FLAGS, type HookIo, hookScope } from "./hook-scope.ts";

/** The longest input read here, in bytes: a longer one is the full hook's. */
const MOST_BYTES = 262_144;
/** How long the call is waited for before the full hook takes over, in ms: a harness writes it at once. */
const WAIT_MS = 1_000;

/** Whether the full hook, given `args` (the words after `engram`) and `text` on its stdin, would let the call go on. */
export function harmless(
  args: readonly string[],
  text: string,
  io: HookIo,
  /** Which paths the disk may be asked of; every other is for the full hook. */
  may: (path: string) => boolean,
): boolean {
  try {
    const { values, positionals } = parseArgs({
      args: args.slice(1),
      options: HOOK_FLAGS,
      allowPositionals: true,
      strict: true,
    });
    const harness = HARNESSES.find((h) => h === positionals[0]);
    if (harness === undefined || positionals.length !== 1) return false;
    const input: unknown = JSON.parse(text);
    if (isEngramToolCall(input)) return true;
    if (!isHarnessInput(harness, input)) return false;
    const { scope } = hookScope(harness, values, input as PreToolUseInput, io);
    return provablyHarmless(() => harnessBypass(harness, input as PreToolUseInput, scope), may);
  } catch {
    return false;
  }
}

/** The call on `stdin`: its text when it came whole and in time, and the stream again, from its first byte. */
export async function callOn(
  stdin: NodeJS.ReadableStream,
  waitMs = WAIT_MS,
): Promise<{ text: string | undefined; again: () => NodeJS.ReadableStream }> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  const whole = await new Promise<boolean>((done) => {
    const stop = (ended: boolean) => {
      clearTimeout(timer);
      stdin.removeListener("data", take).removeListener("end", end);
      stdin.pause();
      done(ended);
    };
    const take = (chunk: Buffer | string) => {
      chunks.push(Buffer.from(chunk));
      bytes += chunk.length;
      if (bytes > MOST_BYTES) stop(false);
    };
    const end = () => stop(true);
    const timer = setTimeout(() => stop(false), waitMs);
    stdin.on("data", take).on("end", end);
  });
  return {
    text: whole ? Buffer.concat(chunks).toString("utf8") : undefined,
    again: () => {
      const stream = new PassThrough();
      for (const chunk of chunks) stream.write(chunk);
      if (whole) stream.end();
      else stdin.pipe(stream);
      return stream;
    },
  };
}

/**
 * Where this process was read from, by real path: its program and its code.
 * A drive mapped to another machine's share reads as that share, and so is not
 * one that surely answers, though this file came from it.
 */
function readFrom(w: Pick<Watch, "self">): string[] {
  return [process.execPath, w.self.at(-1) ?? ""].flatMap((file) => {
    try {
      return [realpathSync.native(file)];
    } catch {
      return [];
    }
  });
}

/** The hook as a harness runs it: nothing said of a call proved harmless, else the full hook, watched. */
export async function runHook(harness: Watched, w: Watch, home: string): Promise<number> {
  const call = await callOn(w.stdin);
  if (
    call.text !== undefined &&
    harmless(w.args, call.text, { cwd: w.cwd, home, env: w.env }, surelyAnswers(readFrom(w)))
  )
    return 0;
  return watchHook(harness, { ...w, stdin: call.again() });
}
