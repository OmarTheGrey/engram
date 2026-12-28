// What a command asks before it runs (card E8.15b, moved here by card
// E8.15e so line mode asks in the same words; docs/design/tui.md 9.5): the
// registry's commands the TUI offers, the entry a command line names, and
// the confirmation its entry's `writes` calls for, judged from the command
// line being run. Pure, no pi-tui: the full screen (./app.ts) shows it as a
// dialog, line mode (./line.ts) as sentences and a yes or no question.
// Nothing here decides anything (AGENTS.md rule 1): `writes` is the
// registry's account of what kind of change a command makes; the plane
// decides every call.
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "../commands.ts";
import { installTarget } from "../hook-install.ts";
import { type CommandSpec, parseOptions, REGISTRY, type Values, type Writes } from "../registry.ts";
import type { Io } from "../run.ts";
import type { ConfirmRequest } from "./screen.ts";
import { shortPath } from "./workspace.ts";

/** Every registry command the TUI offers: all but `tui` itself. */
export const offered = () => REGISTRY.filter((s) => s.name !== "tui");

/** The entry a command line names: the longest registry name its words start with. */
export function specOfWords(words: readonly string[]): CommandSpec | undefined {
  let best: CommandSpec | undefined;
  for (const s of offered()) {
    const n = s.name.split(" ");
    if (
      n.every((w, i) => words[i] === w) &&
      (best === undefined || n.length > best.name.split(" ").length)
    )
      best = s;
  }
  return best;
}

/** A read, by its route: read, read --item and scopes run the store's sweep and adoption first. */
export const isRead = (spec: Pick<CommandSpec, "name">) =>
  spec.name.startsWith("read") || spec.name === "scopes";

/** What makes two reads the same workspace for "asked once a session" (9.5). */
export const readKey = (f: Values) =>
  JSON.stringify(
    ["server", "db", "store", "root", "owner", "as", "level", "member"].map((k) => f[k] ?? null),
  );

/**
 * The commands asked about once a session per workspace (9.5): a read with a
 * store folder, and the twin interview's answers (card TW9), each the
 * person's own words typed one after another, so the screen asks once and
 * not at every answer. The plane still decides and records every answer.
 */
export const askedOnce = (spec: Pick<CommandSpec, "name">) =>
  isRead(spec) || spec.name === "twin interview";
/** A command line that reads as a read does: a read, or the interview's list (card TW9). */
const readsAsRead = (spec: Pick<CommandSpec, "name">, f: Values) =>
  isRead(spec) || (spec.name === "twin interview" && f.list === true);
/** The key of "asked once a session" for a command line's flags. */
export const onceKey = (spec: Pick<CommandSpec, "name">, f: Values) =>
  readsAsRead(spec, f) ? readKey(f) : `${spec.name} ${readKey(f)}`;

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** The action button of a confirmation, by command. */
const ACTION_WORD: Readonly<Record<string, string>> = {
  write: "Write",
  promote: "Promote",
  grants: "Change grants",
  import: "Import",
  supersede: "Apply",
  "key create": "Create",
  "key revoke": "Revoke",
  "log checkpoint": "Record",
  // Card GV18.
  "log rollup": "Roll up",
  "log seal": "Seal",
  // Card GV19.
  "log rebuild": "Rebuild",
  retain: "Sweep",
  export: "Export",
  // Card TUI-W.
  "export --subject": "Export",
  "audit export": "Export",
  "review approve": "Approve",
  "review reject": "Reject",
  // Card TW16.
  "review answer": "Answer",
  "twin ask-person": "Send",
  // Card TW40.
  "consent declare": "Declare",
  "consent withdraw": "Withdraw",
  "consent seen": "Mark seen",
  // Card TW11.
  "withhold set": "Withhold",
  "withhold release": "Release",
  // Card TW18.
  "twin hold mark": "Mark",
  "twin hold unmark": "Clear",
  "twin held release": "Release",
  "twin held edit": "Edit",
  "twin held decline": "Decline",
  pause: "Pause",
  resume: "Resume",
  // Card TW62.
  "notices seen": "Mark seen",
  // Card OKP's commands (#214), their words by card TUI-W.
  "operator-key create": "Create",
  "operator-key rotate": "Rotate",
};

/** What a written file holds, by command, for the confirmation that names it (card TUI-W). */
const FILE_HOLDS: Readonly<Record<string, string>> = {
  export: "the bundle",
  "export --subject": "the bundle",
  "audit export": "the signed audit report",
  "operator-key create": "the new operator key",
};

/**
 * A command line parsed as run parses it (card TUI-W): its flags, and its
 * positionals after the name's words. A handler that takes positionals
 * parses from the second word (the subcommand word counts as one, then is
 * dropped here); one that takes none parses from after its whole name
 * (`log checkpoint --db x`). The full screen's and line mode's flags, the
 * palette's "Open as typed" and "Run again", and the words a confirmation
 * types all parse here. Throws the CLI's parse error.
 */
export function parseLine(
  spec: CommandSpec,
  argv: readonly string[],
): { values: Values; positionals: string[] } {
  const words = spec.name.split(" ").filter((w) => !w.startsWith("--")).length;
  const args = spec.allowPositionals ? argv.slice(1) : argv.slice(words);
  const { values, positionals } = parse([...args], parseOptions(spec), spec.allowPositionals);
  return {
    values: values as Values,
    positionals: spec.allowPositionals ? positionals.slice(words - 1) : positionals,
  };
}

/**
 * The positionals of the command line being run after its name's words:
 * a word to type is taken from its field by name, never from a place on
 * the line (card E9.14's review, E9.14-3); none when the line does not parse.
 */
function positionalsOf(spec: CommandSpec, argv: readonly string[]): string[] {
  try {
    return parseLine(spec, argv).positionals;
  } catch {
    return [];
  }
}

/** A flag's values as a list, whether it was given once, several times or not at all. */
const listOf = (v: Values[string]): string[] =>
  Array.isArray(v) ? v.map(String) : typeof v === "string" ? [v] : [];

/** A grant's holder, as --add and --remove write it: the part before the first comma. */
const holderOf = (grant: string) => grant.split(",")[0]?.trim() ?? grant;

/**
 * The confirmation a command needs before it runs, or undefined (9.5): for
 * a read with a store folder the dialog of 8.5 (asked once a session; the
 * caller keeps which), for a change of state, a retirement, an erasure or a
 * file the dialog of 8.29. `flags` are the command line's own, parsed;
 * `actor` the workspace's actor as the title bar names it.
 */
export function confirmationFor(
  spec: CommandSpec,
  argv: readonly string[],
  writes: Writes,
  flags: Values,
  actor: string,
  io: Pick<Io, "home" | "cwd"> & Partial<Pick<Io, "env">>,
): ConfirmRequest | undefined {
  if (readsAsRead(spec, flags)) {
    if (writes !== "state") return undefined;
    // The folder and the workspace are the ones the command line being run names (finding C1).
    const where =
      flags.root !== undefined
        ? shortPath(String(flags.root), io)
        : flags.server !== undefined
          ? `the store of the server at ${hostOf(String(flags.server))}`
          : "the store";
    return {
      // A long path keeps its last part in the title, the whole of it in the text.
      title: `Read with ${where.length > 40 ? `.../${where.split("/").at(-1)}` : where}?`,
      lines: [
        `This read also changes the log, as engram ${isRead(spec) ? spec.name.split(" ")[0] : spec.name} always does:`,
        `1. as the store's owner, sweeps the owner's retention: any item past its ttl is retired for good, items over budget evicted.`,
        `2. adopts the memories in ${where} into the log as ${flags.as ?? (flags.owner === undefined ? "the actor" : `person:${flags.owner}`)}; the files are not changed.`,
        "3. reads through the plane and explains every item returned. Asked once a session.",
      ],
      argv,
      action: "Read",
    };
  }
  if (spec.name === "twin interview" && writes === "state") {
    // Card TW9: the interview's answers, asked about once a session.
    return {
      title: "Answer the twin interview?",
      argv,
      action: "Answer",
      lines: [
        `Writes each answer you save in this interview as ${actor}'s own fact (source user) in ${actor === "the actor" ? "your" : `${actor}'s`} person scope, active and confirmed, under its question's facet and key; the plane decides each one and records it as an event.`,
        "A new answer to a question you answered before is a new version of the same item. Nothing is shared until you grant it. Asked once a session.",
      ],
    };
  }
  const word = ACTION_WORD[spec.name] ?? "Run";
  const base = { title: `${spec.title}?`, argv, action: word };
  const own = ownConfirmation(spec, argv, flags, actor, base, io);
  if (own !== undefined) return own;
  switch (writes) {
    case "state":
      return {
        ...base,
        lines: [
          `Runs engram ${spec.name} as ${actor}: the plane decides it and records the decision as an event.`,
          spec.name === "grants"
            ? "A grant change is undone only by another grant change, itself decided by the plane."
            : "It cannot be undone; a later change is a new version or a new event.",
        ],
      };
    case "retire":
      return {
        ...base,
        lines: [
          `Sweeps the scope's retention as ${actor}: every item past its ttl is retired, budgets enforced.`,
          "Retiring cannot be undone. Retired items stay in the log; reads no longer return them.",
        ],
      };
    case "erase": {
      if (spec.name === "erase") {
        // Card E9.14's review (E9.14-3): erase's own words, and the person to
        // type taken from --person by name, wherever it stands in the line.
        const person = typeof flags.person === "string" ? flags.person : "the person scope";
        const handovers = Array.isArray(flags.handover) ? (flags.handover as string[]) : [];
        return {
          ...base,
          action: "Erase",
          lines: [
            `Erases ${person} as ${actor}: every item in it, every version and status, its records in the store, and its content in every earlier event of the log; the plane decides it and records each step.`,
            ...(handovers.length > 0
              ? [`First hands over ${handovers.join(", ")} (role=successor).`]
              : []),
            ...(typeof flags.receipt === "string"
              ? [`Then writes a signed receipt to ${flags.receipt}.`]
              : []),
            // Card E9.14's verification, E914V-5: the reclaim rewrites the whole log.
            ...(flags.reclaim === true
              ? [
                  "Then reclaims the log's file: secure_delete, a VACUUM that rewrites the whole log, and a truncating checkpoint.",
                ]
              : []),
            `This cannot be undone. Type ${person} to erase it.`,
          ],
          typed: person,
          typedIs: "the person",
        };
      }
      // Card TUI-W: the key's id by its positional, wherever the flags stand.
      const typed = positionalsOf(spec, argv)[0] ?? "erase";
      return {
        ...base,
        lines: ["This cannot be undone: a revoked key is never accepted again."],
        typed,
        typedIs: "the id",
      };
    }
    case "file": {
      if (spec.name === "hook install") {
        // Card E8.17: the one settings file the installer merges into, named before it runs.
        // The harness by its positional, wherever the flags stand (card TUI-W's review, TUI-W-3).
        const harness = positionalsOf(spec, argv)[0] === "codex" ? "codex" : "claude-code";
        const file = installTarget(
          harness,
          { user: flags.user === true, project: resolve(io.cwd, String(flags.project ?? ".")) },
          { ...io, env: io.env ?? {} },
        );
        return {
          ...base,
          lines: [
            `Merges the engram hook ${harness} entry into ${file}, keeping every other entry.`,
            existsSync(file)
              ? `${file} exists: it is backed up beside itself first, and left as it is when it already holds this entry.`
              : `${file} does not exist yet: it will be created.`,
          ],
        };
      }
      // Card TUI-W: the file from --out by name, and what it holds by command.
      const out = typeof flags.out === "string" ? flags.out : "";
      return {
        ...base,
        lines: [
          `Writes ${FILE_HOLDS[spec.name] ?? "the file"} to ${out}.`,
          existsSync(resolve(io.cwd, out))
            ? `${out} exists: it will be overwritten.`
            : `${out} does not exist yet: it will be created.`,
        ],
      };
    }
    default:
      return undefined;
  }
}

/**
 * The confirmations in a command's own words, whatever its `writes` (card
 * TUI-W): a grant's removal, the review queue's approval and refusal, and
 * the operator key's rotation (card OKP's command). Undefined
 * for every other command line, which takes the words of its `writes`.
 */
function ownConfirmation(
  spec: CommandSpec,
  argv: readonly string[],
  flags: Values,
  actor: string,
  base: { title: string; argv: readonly string[]; action: string },
  io: Pick<Io, "cwd">,
): ConfirmRequest | undefined {
  switch (spec.name) {
    case "grants": {
      const removed = listOf(flags.remove);
      if (removed.length === 0) return undefined;
      const added = listOf(flags.add);
      const holders = [...new Set(removed.map(holderOf))];
      const typed = holders.join(",");
      const one = removed.length === 1;
      return {
        ...base,
        title: one ? "Remove a grant?" : "Remove grants?",
        action: "Remove",
        lines: [
          `Removes ${one ? "the grant" : `${removed.length} grants`} of ${holders.join(", ")} as ${actor}: the item is then not read through ${one ? "it" : "them"}. The plane decides.`,
          ...(added.length > 0
            ? [
                `Also adds ${added.length} grant${added.length === 1 ? "" : "s"}: ${added.join("; ")}.`,
              ]
            : []),
        ],
        typed,
        typedIs: holders.length === 1 ? "the holder" : "the holders",
      };
    }
    case "review approve":
    case "review reject": {
      // Card TW24's review: a batch's confirm step, the act on the plan of one code.
      const filter = ["batch", "source", "facet", "kind"]
        .filter((k) => typeof flags[k] === "string")
        .map((k) => `${k} ${flags[k]}`)
        .join(", ");
      // The plan alone writes nothing, so it runs without asking.
      if (filter !== "" && typeof flags.confirm !== "string") return undefined;
      if (filter !== "" && typeof flags.confirm === "string") {
        const accept = spec.name === "review approve";
        return {
          ...base,
          title: accept ? "Accept this batch?" : "Reject this batch?",
          lines: [
            accept
              ? `This accepts every request plan ${flags.confirm} (${filter}) would admit, each at the version the plan showed: one promotion and one event each, as ${actor}. A request rewritten or closed since the plan is refused, its own event; nothing staged after the plan is decided. An acceptance cannot be undone from here.`
              : `This rejects every request of plan ${flags.confirm} (${filter}), each at the version the plan showed: a held candidate is retired, one event each, as ${actor}. A refusal cannot be undone.`,
            ...(!accept && typeof flags.note === "string"
              ? [`The reason every event records: "${flags.note}".`]
              : []),
          ],
        };
      }
      const item = positionalsOf(spec, argv)[0] ?? "the item";
      const version =
        typeof flags["reviewed-version"] === "string"
          ? `version ${flags["reviewed-version"]}`
          : "its current version";
      // Without --to, reject takes the request into the item's own scope (the flag's help);
      // approve's target is the request's, which the dialog cannot know (TUI-W-8).
      const into =
        typeof flags.to === "string"
          ? flags.to
          : spec.name === "review approve"
            ? "the request's target"
            : "its own scope";
      if (spec.name === "review approve")
        return {
          ...base,
          lines: [
            `This approves the request for item ${item} at ${version} into ${into}: its promotion, as a reviewer. It runs as ${actor}; the promotion gate and the policy's route decide; a promotion cannot be undone from here.`,
          ],
        };
      return {
        ...base,
        lines: [
          `This refuses the request for item ${item} at ${version} into ${into}, with your reason: a held candidate is retired, a widening denied. It runs as ${actor}; the plane decides; a refusal cannot be undone.`,
          ...(typeof flags.note === "string"
            ? [`The reason the event records: "${flags.note}".`]
            : []),
        ],
      };
    }
    // Card TW18: a held answer leaves, or is declined; neither is undone.
    case "twin held release": {
      const item = positionalsOf(spec, argv)[0] ?? "the held answer";
      return {
        ...base,
        lines: [
          `This releases held answer ${item} as ${actor}: its prose is checked again against the evidence as it stands, labelled as reviewed and recorded retired, and its asker is given a copy of the text, never the item. The plane decides; a release cannot be undone.`,
        ],
      };
    }
    case "twin held decline": {
      const item = positionalsOf(spec, argv)[0] ?? "the held answer";
      return {
        ...base,
        lines: [
          `This declines held answer ${item} as ${actor}: it is retired, and its asker is given the one refusal, never your reason. The plane decides; a decline cannot be undone.`,
          ...(typeof flags.note === "string"
            ? [`The reason the event records: "${flags.note}".`]
            : []),
        ],
      };
    }
    // Card TW40: an opt-out narrows what is recorded; a withdrawal widens it again.
    case "consent declare": {
      const what = [
        ...(typeof flags.topic === "string" ? [`a write naming "${flags.topic}"`] : []),
        ...(typeof flags.source === "string" ? [`a write from source ${flags.source}`] : []),
        ...(typeof flags.for === "string" ? [`every write for the next ${flags.for}`] : []),
        ...(typeof flags.until === "string" ? [`every write until ${flags.until}`] : []),
        ...(flags.all === true ? ["every write"] : []),
      ];
      return {
        ...base,
        lines: [
          `Declares an opt-out of your person scope as ${actor}: from now ${what.length === 0 ? "what it names" : what.join(", ")} is refused, not recorded, until you withdraw it or its window ends. The plane decides and records it as one event.`,
        ],
      };
    }
    case "consent seen": {
      const id = positionalsOf(spec, argv)[0] ?? "the opt-out";
      return {
        ...base,
        lines: [
          `Marks opt-out ${id} seen as ${actor}: the list then shows it as yours to keep or withdraw, no longer as a notice. It changes no opt-out; the plane records it as one event.`,
        ],
      };
    }
    case "consent withdraw": {
      const id = positionalsOf(spec, argv)[0] ?? "the opt-out";
      return {
        ...base,
        lines: [
          `Withdraws opt-out ${id} as ${actor}: writes it held back are recorded again from now; nothing held back before is recovered. Only you, acting as user, lift an opt-out; the plane decides and records it as one event.`,
        ],
      };
    }
    // Card TW11: a withhold or a pause narrows who reads; a release or a resume widens it again.
    case "withhold set": {
      const what =
        typeof flags.item === "string"
          ? `item ${flags.item}`
          : typeof flags.facet === "string"
            ? `every item of facet ${flags.facet}`
            : "what it names";
      const end =
        typeof flags.for === "string" ? `for the next ${flags.for}` : "until you release it";
      return {
        ...base,
        lines: [
          `Keeps ${what} from every reader but you, as ${actor}, ${end}: a reader is answered as for an item never shared with it. The plane decides and records it as one event.`,
        ],
      };
    }
    case "withhold release": {
      const id = positionalsOf(spec, argv)[0] ?? "the withhold";
      return {
        ...base,
        lines: [
          `Releases withhold ${id} as ${actor}: its items are read again by everyone your grants and the policy admit. Only you, acting as user, lift one; the plane decides and records it as one event.`,
        ],
      };
    }
    case "pause": {
      const end =
        typeof flags.for === "string" ? `for the next ${flags.for}` : "until you resume it";
      return {
        ...base,
        lines: [
          `Pauses your twin as ${actor}, ${end}: no one but you reads your person scope, whatever grant they hold. The plane decides and records it as one event.`,
        ],
      };
    }
    // Card TW62: a seen mark changes nothing the agent did; it ends the notice.
    case "notices seen": {
      const id = positionalsOf(spec, argv)[0] ?? "the notice";
      return {
        ...base,
        lines: [
          `Marks notice ${id} seen as ${actor}: the act it names stays as it was, and the notice leaves your list and your profile. The plane records it as one event.`,
        ],
      };
    }
    case "resume":
      return {
        ...base,
        lines: [
          `Resumes your twin as ${actor}: everyone your grants and the policy admit reads your person scope again. Only you, acting as user, resume it; the plane decides and records it as one event.`,
        ],
      };
    case "key create": {
      // A local key file: no plane call and no event (card TUI-W's review, TUI-W-7).
      const file = typeof flags.keys === "string" ? flags.keys : "the key file";
      const who = typeof flags.as === "string" ? flags.as : "the actor";
      const source = typeof flags.source === "string" ? ` (source ${flags.source})` : "";
      const until = typeof flags.expires === "string" ? `, expiring ${flags.expires},` : "";
      return {
        ...base,
        lines: [
          `Creates a key for ${who}${source}${until} in ${file}: the file keeps only its hash, and the key is shown once.`,
          "It makes no plane call and no event; engram key revoke withdraws it later.",
        ],
      };
    }
    // Card GV18: a cut of the log, named with its key and folder.
    case "log rollup":
    case "log seal": {
      const log = typeof flags.db === "string" ? flags.db : "the log";
      const key = typeof flags.key === "string" ? flags.key : "the --key given";
      const out = typeof flags.out === "string" ? flags.out : "the --out folder";
      return {
        ...base,
        lines:
          spec.name === "log rollup"
            ? [
                `Moves the next range's read events of ${log} and their explanation rows into a new file in ${out}, or several for a long range, each sealed by a checkpoint signed with ${key}, once the whole log verifies; each read leaves a stub, so every count and decision reads as before.`,
              ]
            : [
                `Copies the chain since the last segment of ${log} into a new file in ${out}, or several for a long log, each sealed by a checkpoint signed with ${key}, under erasure.mode shred only; the log keeps every event.`,
              ],
      };
    }
    // Card GV19: the projection rebuilt in place.
    case "log rebuild": {
      const log = typeof flags.db === "string" ? flags.db : "the log";
      return {
        ...base,
        lines: [
          flags.full === true
            ? `Rebuilds the projection of ${log} in place from every event; the events are not changed.`
            : `Rebuilds the projection of ${log} in place from the latest snapshot the chain vouches for and the events after it, or from every event when none does; the events are not changed.`,
        ],
      };
    }
    case "log checkpoint": {
      // Card TUI-W's review, TUI-W-7: the log, the key and the --out file named.
      const log = typeof flags.db === "string" ? flags.db : "the log";
      const signed =
        typeof flags.key === "string" ? `signed with ${flags.key}` : "unsigned (no --key)";
      const out = typeof flags.out === "string" ? flags.out : undefined;
      return {
        ...base,
        lines: [
          `Records a checkpoint of the chain's head in ${log}, ${signed}, once the whole log verifies; it adds a checkpoint and removes nothing.`,
          ...(out === undefined
            ? []
            : [
                `Also writes it to ${out}${existsSync(resolve(io.cwd, out)) ? ", which exists and will be overwritten" : ""}.`,
              ]),
        ],
      };
    }
    case "operator-key rotate": {
      // Card OKP's rotation (ADR 0051's amendment): one transaction, one event, the old key retired.
      const target =
        typeof flags.out === "string"
          ? flags.out
          : typeof flags.to === "string"
            ? flags.to
            : undefined;
      const log = typeof flags.db === "string" ? flags.db : "the log";
      const old =
        typeof flags["operator-key"] === "string"
          ? flags["operator-key"]
          : "the key named by $ENGRAM_OPERATOR_KEY";
      const typed = target ?? "rotate";
      const as = typeof flags.as === "string" ? flags.as : "operator";
      return {
        ...base,
        lines: [
          `Rewraps every data key and digest key of ${log} under ${target ?? "a new operator key"}, recorded as ${as} in one event.`,
          `${old} is retired for good: no surface holding it wraps a new key. Name the new key in ENGRAM_OPERATOR_KEY wherever the log is opened.`,
          `This cannot be undone. Type ${typed} to rotate.`,
        ],
        typed,
        typedIs: target === undefined ? "the word" : "the key file",
      };
    }
    default:
      return undefined;
  }
}
