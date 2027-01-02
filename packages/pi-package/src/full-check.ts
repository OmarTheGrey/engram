// A full check of the memory store in pi (card GV59d3, ADR 0077):
// `/engram-full-check`, a command the person runs, never the model (pi's
// RegisteredCommand). A session's own reads look only at the files whose
// stamps say they may have changed; this reads every one, and adopts what it
// finds as `engram read --full-check` in a terminal does: core's
// syncBeforeRead over the workspace's plane and store, the store's owner
// adopting, the gate deciding each record. It says how many files are to be
// read before it starts, when they are many.
//
// Every decision is mirrored into the session as an `engram.event` custom
// entry (AGENTS.md rule 3).
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import {
  type Actor,
  type AdoptReport,
  eventsAfter,
  lastSeq,
  type MemoryEvent,
  refusedWords,
  syncBeforeRead,
} from "@engram/core";
import { type LocalWorkspace, storeOwner, wholeCheckWords } from "@engram/server";

export const FULL_CHECK_COMMAND = "engram-full-check";

export interface FullCheckDeps {
  workspace: Pick<LocalWorkspace, "deps" | "plane" | "store">;
  /** The person the session acts for: told the counts only when the store is theirs. */
  actor: Actor;
  mirror: (event: MemoryEvent) => void;
  now: () => string;
}

/** What a footer line of pi is kept under. */
export const REFUSED_STATUS = "engram-refused";

const found = (a: AdoptReport): string =>
  `Every file of the store was read, ${a.listed} memories: ${a.allowed + a.denied + a.retired === 0 ? "nothing had changed" : `${a.allowed} changed and taken in, ${a.denied} refused by policy, ${a.retired} gone and retired`}${a.refused === 0 ? "" : `; ${a.refused} refused when last judged, and not judged again until changed`}`;

/** The command's handler, apart from pi so a test can drive it. Returns what it told the person. */
export async function runFullCheck(
  { workspace, actor, mirror, now }: FullCheckDeps,
  ctx: Pick<ExtensionCommandContext, "ui">,
): Promise<string> {
  const say = (text: string) => {
    ctx.ui.notify(text, "info");
    return text;
  };
  const { store, deps, plane } = workspace;
  if (store === null) return say("This session has no memory store to check");
  const before = lastSeq(deps.db);
  try {
    const { forReader } = await syncBeforeRead(plane, {
      reader: { ...actor, source: "user" },
      now: now(),
      store: { deps, scope: store.scope, owner: storeOwner(store.owner) },
      check: { kind: "whole" },
      onWhole: (whole) => {
        const line = wholeCheckWords(whole);
        if (line !== undefined) say(line);
      },
    });
    const a = forReader.adoption;
    if (a === null) return say("Every file of the store was read");
    // By count and rule, and only to the store's owner: whoever looks at the
    // screen reads the footer (card GV54, item 20).
    const refused = refusedWords(a);
    ctx.ui.setStatus(REFUSED_STATUS, refused === undefined ? undefined : `engram: ${refused}`);
    return say(found(a));
  } finally {
    for (const e of eventsAfter(deps.db, before)) mirror(e);
  }
}

/** Registers `/engram-full-check` on pi. */
export function registerFullCheck(pi: Pick<ExtensionAPI, "registerCommand">, deps: FullCheckDeps) {
  pi.registerCommand(FULL_CHECK_COMMAND, {
    description:
      "read every file of your memory store again and take in what changed, for a file changed in a way that does not show",
    handler: async (_args, ctx) => {
      await runFullCheck(deps, ctx);
    },
  });
}
