// The person's own voice acts in pi (card TW19, ADR 0070): `/engram-voice`,
// a command the person runs, never the model (pi's RegisteredCommand: a
// command is run only by the person typing it). It shows their voice and
// its lock, locks and unlocks it, marks seen an agent's lock change, and
// confirms a learned voice as their own through card TW8's confirmation,
// each as the person, source user, through the workspace's plane. The
// learner and the drafting prompt are the prompt templates
// prompts/twin-voice.md and prompts/twin-draft.md, and the agent's tools are
// the extension's (packages/pi-extension/src/voice.ts), behind ENGRAM_VOICE.
//
// Every decision is mirrored into the session as an `engram.event` custom
// entry (AGENTS.md rule 3).
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import {
  type Actor,
  type Db,
  eventsAfter,
  lastSeq,
  type MemoryEvent,
  type Plane,
  readVoice,
  type VoiceRead,
} from "@engram/core";

/** The command's name: `/engram-voice` (the prompt templates name it). */
export const VOICE_COMMAND = "engram-voice";

export interface VoiceCommandDeps {
  /** The workspace's plane: every act goes through it. */
  plane: Pick<
    Plane,
    "read" | "voiceLock" | "voicePaths" | "lockVoice" | "seeVoiceNotice" | "confirm"
  >;
  /** The plane's log, read only for the events each act appended, which are mirrored. */
  db: Db;
  /** The person the session acts for; the command acts as them with source user. */
  actor: Actor;
  mirror: (event: MemoryEvent) => void;
  now: () => string;
}

/** The voice as the person is shown it: which one a draft uses, the lock, and each line. */
export function voiceLines(v: VoiceRead): string[] {
  const lock = `${v.lock.locked ? "locked" : "not locked"}${v.lock.by === null ? "" : `, last changed by ${v.lock.by === "agent" ? "your agent" : "you"}`}${v.lock.notice ? " (a notice: /engram-voice seen)" : ""}`;
  const head =
    v.voice === null
      ? "Your voice: none that passes its check yet (/twin-voice learns one from samples you give)"
      : `Your voice: ${v.voice.item_id}, ${v.voice.standing === "confirmed" ? "your own" : "a guess your agent learned (/engram-voice confirm makes it yours)"}; ${lock}`;
  const lines = [head];
  for (const e of v.all) {
    const c = e.item.content as { value?: unknown };
    lines.push(
      `  ${e.item_id} ${e.standing} ${e.status}${e.problems.length === 0 ? "" : ", fails its check"}`,
    );
    if (Array.isArray(c.value))
      for (const l of c.value as string[]) lines.push(`    ${l.replaceAll("\n", " / ")}`);
  }
  return lines;
}

/**
 * The command's handler, apart from pi so a test can drive it: `show` (the
 * default), `lock`, `unlock`, `seen` or `confirm`. Returns what it told the
 * person.
 */
export async function runVoice(
  deps: VoiceCommandDeps,
  args: string,
  ctx: Pick<ExtensionCommandContext, "ui">,
): Promise<string> {
  const person: Actor = { ...deps.actor, source: "user" };
  const mirrored = async <T>(call: () => Promise<T>): Promise<T> => {
    const before = lastSeq(deps.db);
    try {
      return await call();
    } finally {
      for (const e of eventsAfter(deps.db, before)) deps.mirror(e);
    }
  };
  const act = args.trim() === "" ? "show" : args.trim();
  const say = (text: string, level: "info" | "warning" = "info") => {
    ctx.ui.notify(text, level);
    return text;
  };
  if (act === "show")
    return say(
      voiceLines(await mirrored(() => readVoice(deps.plane, person, deps.now()))).join("\n"),
    );
  if (act === "lock" || act === "unlock") {
    const c = await mirrored(() =>
      deps.plane.lockVoice(person, deps.now(), { locked: act === "lock" }),
    );
    return say(
      c.event === null
        ? `Your voice is already ${act}ed; nothing was written`
        : `${c.event.decision}: ${c.event.reason}`,
      c.decision === "deny" ? "warning" : "info",
    );
  }
  if (act === "seen") {
    const c = await mirrored(() => deps.plane.seeVoiceNotice(person, deps.now()));
    return say(
      c.event === null
        ? "No change of your agent's waits to be seen"
        : `${c.event.decision}: ${c.event.reason}`,
    );
  }
  if (act === "confirm") {
    const read = await mirrored(() => readVoice(deps.plane, person, deps.now()));
    // Card TW19's review: only a guess that came through the voice path.
    const guess = read.all.find(
      (e) => e.standing === "guessed" && e.status !== "retired" && e.voice !== null && e.via_path,
    );
    if (guess === undefined) return say("There is no learned voice of yours to confirm", "warning");
    const c = await mirrored(() => deps.plane.confirm(person, guess.item_id, deps.now()));
    return say(c.message, c.outcome === "denied" ? "warning" : "info");
  }
  return say("/engram-voice takes show, lock, unlock, seen or confirm", "warning");
}

/** Registers `/engram-voice` on pi. */
export function registerVoice(pi: Pick<ExtensionAPI, "registerCommand">, deps: VoiceCommandDeps) {
  pi.registerCommand(VOICE_COMMAND, {
    description:
      "your voice profile: show it, lock or unlock it, mark your agent's change seen, or confirm a learned one as yours",
    handler: async (args, ctx) => {
      await runVoice(deps, args, ctx);
    },
  });
}
