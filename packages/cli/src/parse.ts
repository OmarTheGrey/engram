// How a command reads its flags, by its registry entry's options. Out of
// commands.ts since card GV59c: every command parses, and only some need the
// plane. commands.ts exports both as before.
import { type ParseArgsConfig, parseArgs } from "node:util";
import { UsageError } from "@engram/server/db-target";

/** What parseArgs reads of a flag; a registry entry's OptionSpec is one, with a form's words beside it. */
export type Options = Readonly<NonNullable<ParseArgsConfig["options"]>>;

/**
 * A flag parseArgs does not know (card E8.15a, docs/design/tui.md 12.2):
 * still a usage error with parseArgs' message, carrying the flag typed
 * (without its dashes); `run` prints the flag it was probably meant to be as
 * a second line.
 */
export class UnknownOptionError extends UsageError {
  readonly option: string;
  constructor(message: string, option: string) {
    super(message);
    this.option = option;
  }
}

export function parse<O extends Options>(args: string[], options: O, positionals: boolean) {
  try {
    return parseArgs({ args, options, allowPositionals: positionals, strict: true });
  } catch (e) {
    const message = (e as Error).message;
    const flag = /^Unknown option '--([^'=]+)'/.exec(message)?.[1];
    if ((e as { code?: string }).code === "ERR_PARSE_ARGS_UNKNOWN_OPTION" && flag !== undefined)
      throw new UnknownOptionError(message, flag);
    throw new UsageError(message);
  }
}
