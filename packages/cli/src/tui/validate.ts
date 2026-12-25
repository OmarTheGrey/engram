// The CLI's own checks over an argument vector, without the call (card
// E8.15b's form validation, moved here by card E8.15e so line mode checks
// what the full screen's forms check; docs/design/tui.md 9.4): the
// command's parse, then for a plane command its `prepare` (./commands.ts),
// the actor it builds and the workspace as `connect` would open it, else
// the CLI's checkTime and checkNumber over its time and number flags. What
// the CLI does not check is not checked here; the plane's answer is the
// answer. Pure, no pi-tui.
import { openWorkspace } from "@engram/server";
import {
  CHECK,
  EVENTS,
  EXPLAIN,
  EXPORT,
  GRANTS,
  LINT,
  POLICY,
  POLICY_DIFF,
  POLICY_HISTORY,
  POLICY_TEST,
  PROMOTE,
  type Prepared,
  parse,
  READ,
  RETAIN,
  REVIEW,
  REVIEW_ANSWER,
  SCOPES,
  SIMULATE,
  SUPERSEDE,
  TWIN_ASK_PERSON,
  TWIN_ASKS,
  TWIN_DELIVERED,
  TWIN_HELD,
  TWIN_HOLD,
  TWIN_PROFILE,
  WHO_CAN_READ,
  WRITE,
} from "../commands.ts";
import { serverOf } from "../connect.ts";
import { type CommandSpec, type OptionSpec, parseOptions, type Values } from "../registry.ts";
import type { Io } from "../run.ts";
import { checkNumber, checkTime } from "../setup.ts";

/** What a check needs of a plane command: its parse config and its prepare. */
interface Preparing {
  options: Readonly<Record<string, OptionSpec>>;
  allowPositionals: boolean;
  prepare(values: never, positionals: string[], io: Io): Prepared;
}

/** The plane commands whose own checks validate a command line, by the command's first word. */
const PLANE: Readonly<Record<string, Preparing>> = {
  read: READ,
  write: WRITE,
  check: CHECK,
  promote: PROMOTE,
  supersede: SUPERSEDE,
  grants: GRANTS,
  explain: EXPLAIN,
  events: EVENTS,
  retain: RETAIN,
  lint: LINT,
  simulate: SIMULATE,
  policy: POLICY,
  scopes: SCOPES,
  "who-can-read": WHO_CAN_READ,
  export: EXPORT,
  // Card E8.8: list, approve and reject share one parse and one prepare.
  review: REVIEW,
};

/**
 * The plane commands whose second word picks another parse and prepare
 * (card E2.20's subcommands, which policyCommand dispatches on that word):
 * checked with their own, on the words after both (card RDV, finding
 * RDV-1: checked as a bare `engram policy`, each was refused).
 */
const SUBCOMMANDS: Readonly<Record<string, Preparing>> = {
  "policy test": POLICY_TEST,
  "policy diff": POLICY_DIFF,
  // Card GV32b: policyCommand dispatches on history too.
  "policy history": POLICY_HISTORY,
  // Card TW6: twinCommand dispatches on profile.
  "twin profile": TWIN_PROFILE,
  // Card TW16: reviewCommand dispatches on answer, twinCommand on ask-person and asks.
  "review answer": REVIEW_ANSWER,
  "twin ask-person": TWIN_ASK_PERSON,
  "twin asks": TWIN_ASKS,
  // Card TW18: twinCommand dispatches on hold, held and delivered; hold and held take a subcommand.
  "twin hold": TWIN_HOLD,
  "twin held": TWIN_HELD,
  "twin delivered": TWIN_DELIVERED,
};

/** The id a check hands prepare in place of a fresh one: a valid UUIDv7 no run uses. */
const CHECKING_ID = "00000000-0000-7000-8000-000000000000";

/**
 * The CLI's message for what is wrong with `argv` (the words after
 * `engram`), without its `engram <command>: ` prefix; undefined when the
 * CLI's checks pass. Checking draws no id from `given`: the ids are the
 * run's, as the plain command draws them (parity, card E8.15c).
 */
export function checkArgv(
  spec: CommandSpec,
  argv: readonly string[],
  given: Io,
): string | undefined {
  return refusalOf(spec, argv, given)?.message;
}

/**
 * Where a refusal of `checkArgv` came from: the command's own parse, or the
 * CLI's own checks after it (a plane command's prepare and the workspace
 * opened read only, or the time and number checks of a command that is not
 * a plane call), each one the plain command makes with the same message
 * before it changes anything, so `run` reproduces it byte for byte (final
 * review F-7). The one open whose answer could differ from the run's, a
 * store a command that changes state may create, is never made here
 * (verification R-2).
 */
export type RefusalStage = "parse" | "prepare";

/** The CLI's message for what is wrong with `argv`, and where it came from; undefined when the checks pass. */
export function refusalOf(
  spec: CommandSpec,
  argv: readonly string[],
  given: Io,
): { message: string; stage: RefusalStage } | undefined {
  const words = spec.name.split(" ").filter((w) => !w.startsWith("--"));
  // The handler gets the words after the first, as run hands them on. A command whose
  // handler takes no positionals (log verify) is handed the words after its name (card E8.15d).
  const sub = SUBCOMMANDS[words.slice(0, 2).join(" ")];
  const args =
    sub !== undefined
      ? argv.slice(2)
      : spec.allowPositionals
        ? argv.slice(1)
        : argv.slice(words.length);
  const io: Io = { ...given, newId: () => CHECKING_ID };
  const plane = sub ?? PLANE[words[0] as string];
  let stage: RefusalStage = "parse";
  try {
    if (plane !== undefined) {
      const { values, positionals } = parse([...args], plane.options, plane.allowPositionals);
      stage = "prepare";
      const p = plane.prepare(values as never, positionals, io);
      if (p.session !== null) {
        p.actor();
        // The workspace's own checks too (a store a write needs, review M13), as connect
        // would open it, with no log opened and the store read only; but never for a
        // command that changes state, whose run may create or initialise the store
        // (a new Letta root, verification R-2): its store errors are the run's own. With no
        // store folder named there is nothing to create, and the missing store is said here (M13).
        const writes = spec.writes(values as Values, {});
        const opensNothingNew =
          writes === "none" || writes === "audit" || p.flags.root === undefined;
        if (serverOf(io, p.flags) === undefined && opensNothingNew) {
          const opened = openWorkspace({
            store: p.flags.store,
            root: p.flags.root,
            owner: p.flags.owner,
            importValidFrom: checkTime("--import-valid-from", p.flags["import-valid-from"]),
            policy: p.flags.policy,
            db: p.flags.db,
            requireStore: p.session.requireStore,
            readOnlyStore: true,
            cwd: io.cwd,
            home: io.home,
            env: io.env,
            newId: io.newId,
          });
          opened.close();
        }
      }
    } else {
      const { values } = parse([...args], parseOptions(spec), spec.allowPositionals);
      stage = "prepare";
      for (const [name, o] of Object.entries(spec.options)) {
        const v = (values as Record<string, unknown>)[name];
        if (typeof v !== "string") continue;
        if (o.control === "time") checkTime(`--${name}`, v);
        if (o.control === "number") checkNumber(`--${name}`, v);
      }
    }
  } catch (e) {
    return { message: (e as Error).message, stage };
  }
  return undefined;
}
