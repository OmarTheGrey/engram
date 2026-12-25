// The twin interview in pi (card TW9, ADR 0021's promise, ADR 0063 decision
// 4): `/engram-interview`, a command the person runs, asks the fixed work
// interview one question at a time in pi's own input box (ctx.ui.input, or
// ctx.ui.editor for a list question, one entry a line) and writes each typed
// answer verbatim as the person's own fact, source user, through the plane
// (core's answerInterview: one Plane.write per answer). The model neither
// sees nor fills the dialog, and no tool reaches this code: a command is
// run only by the person typing it (pi's RegisteredCommand), so what lands
// here is the person's own words. The agent's tools write as `model` (the
// pi extension's agent actor); an answer the model relays is the twin's
// guess, which this command lets the person replace with their own.
//
// Every decision is mirrored into the session as an `engram.event` custom
// entry (AGENTS.md rule 3), the read that finds the earlier answers and each
// write. Escape quits and keeps what was answered; an empty answer skips;
// /back goes back; a second run resumes at the first question with no
// answer, read from the profile itself; `/engram-interview again` asks the
// answered ones too, a re-answer being a new version of the same item.
import type { ExtensionAPI, ExtensionCommandContext } from "@earendil-works/pi-coding-agent";
import {
  type Actor,
  answerInterview,
  type Db,
  eventsAfter,
  type InterviewState,
  lastSeq,
  type MemoryEvent,
  type Plane,
  readInterview,
  replaceTarget,
} from "@engram/core";

/** The command's name: `/engram-interview` (the prompt template `/twin-interview` names it). */
export const INTERVIEW_COMMAND = "engram-interview";
/** The widget the growing profile is shown in, above the editor. */
export const INTERVIEW_WIDGET = "engram-twin-interview";

export interface InterviewDeps {
  /** The workspace's plane: the interview reads and writes only through it. */
  plane: Pick<Plane, "read" | "write">;
  /** The plane's log, read only for the events each call appended, which are mirrored. */
  db: Db;
  /** The person the session acts for; the command writes as them with source user. */
  actor: Actor;
  /** Mirrors each decision's event into the session (an `engram.event` custom entry). */
  mirror: (event: MemoryEvent) => void;
  now: () => string;
  newId: () => string;
}

const things = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** The growing profile as the widget shows it: progress, the answers by facet, the finish line. */
export function interviewWidget(state: InterviewState): string[] {
  const lines = [
    `Twin interview: ${state.answered} of ${state.total} answered; your twin knows ${things(state.knows.facts, "thing")} in ${things(state.knows.facets, "facet")}`,
  ];
  for (const q of state.questions)
    if (q.current !== null) {
      const v = q.current.value;
      lines.push(
        `  ${q.facet}.${q.key}: ${typeof v === "string" ? v : v.join("; ")}${q.current.standing === "confirmed" ? "" : ` (${q.current.standing})`}`,
      );
    }
  lines.push(state.finish);
  return lines;
}

/**
 * The command's handler, apart from pi so a test can drive it with a
 * scripted UI: the person's answers come only from `ctx.ui`.
 */
export async function runInterview(
  deps: InterviewDeps,
  args: string,
  ctx: Pick<ExtensionCommandContext, "hasUI" | "ui">,
): Promise<InterviewState | undefined> {
  if (!ctx.hasUI) {
    ctx.ui.notify(
      "the twin interview asks you each question in pi's own input box, which this mode has none of; run engram twin interview in a terminal",
      "warning",
    );
    return undefined;
  }
  // The person, typing: their own words, source user (ADR 0063, decision 4).
  const person: Actor = { ...deps.actor, source: "user" };
  // Each call's events as the log holds them, as the pi extension mirrors its own.
  const mirrored = async <T>(call: () => Promise<T>): Promise<T> => {
    const before = lastSeq(deps.db);
    try {
      return await call();
    } finally {
      for (const e of eventsAfter(deps.db, before)) deps.mirror(e);
    }
  };
  const first = await mirrored(() => readInterview(deps.plane, person, { at: deps.now() }));
  let state = first.state;
  const again = args.trim() === "again";
  const queue = state.questions.filter((q) => again || q.current === null).map((q) => q.id);
  ctx.ui.setWidget(INTERVIEW_WIDGET, interviewWidget(state));
  if (queue.length === 0)
    ctx.ui.notify("every question holds your answer; /engram-interview again asks them again");
  let at = 0;
  while (at < queue.length) {
    const q = state.questions.find((x) => x.id === queue[at]);
    if (q === undefined) break;
    const n = state.questions.indexOf(q) + 1;
    const c = q.current;
    const readers =
      c === null || c.grants === 0
        ? ""
        : ` Read by ${c.grantees.join(", ")} through ${c.grants === 1 ? "a grant" : `${c.grants} grants`} now: other words are shared with none of them.`;
    const now =
      c === null
        ? ""
        : ` Now: ${typeof c.value === "string" ? c.value : c.value.join("; ")}; empty keeps it.${readers}`;
    const title = `Twin interview ${n}/${state.total}: ${q.question}`;
    const typed =
      q.answer === "list"
        ? await ctx.ui.editor(
            `${title}\n${q.hint} One entry a line; an empty answer skips, /back goes back, escape stops.${now}`,
            "",
          )
        : await ctx.ui.input(title, `${q.hint} Empty skips, /back goes back, escape stops.${now}`);
    if (typed === undefined) break;
    const word = typed.trim();
    if (word === "/back") {
      at = Math.max(0, at - 1);
      continue;
    }
    if (word === "") {
      at += 1;
      continue;
    }
    const a = await mirrored(() =>
      answerInterview(deps.plane, person, {
        at: deps.now(),
        question: q.id,
        answer: typed,
        // The earlier answer this session saw: another session's answer since is never overwritten unseen.
        seen: seenOf(state, q.id, person.id),
        newId: deps.newId,
      }),
    );
    state = a.state;
    ctx.ui.setWidget(INTERVIEW_WIDGET, interviewWidget(state));
    const saved = a.outcome === "written" && a.event?.decision === "allow" && a.item !== null;
    const who = a.dropped.grantees.length === 0 ? "" : ` (${a.dropped.grantees.join(", ")})`;
    ctx.ui.notify(
      saved
        ? `saved ${q.facet}.${q.key} as your own (${a.item?.status === "active" ? "confirmed" : a.item?.status}, version ${a.item?.version})${a.dropped.grants === 0 ? "" : `; the earlier answer's ${a.dropped.grants === 1 ? "grant" : `${a.dropped.grants} grants`}${who} not carried: a grant was consent to the old wording`}`
        : `${q.facet}.${q.key}: ${a.message}`,
      saved || a.outcome === "unchanged" ? "info" : "warning",
    );
    // A conflict: the question is asked again on the state read now.
    if (a.outcome === "conflict") continue;
    at += 1;
  }
  ctx.ui.notify(state.finish);
  if (state.share !== null)
    ctx.ui.notify(
      `share your ${state.share.facet}.${state.share.key} with a colleague at your terminal: engram grants ${state.share.item_id} --add person:<colleague>,class=${state.share.class},mode=read,expires=${state.share.expires}; nothing is shared until you do`,
    );
  return state;
}

/** What this session saw a re-answer of `question` would replace (core's replaceTarget, as user). */
function seenOf(
  state: InterviewState,
  question: string,
  person: string,
): { item_id: string; version: number } | null {
  const q = state.questions.find((x) => x.id === question);
  const t = q === undefined ? null : replaceTarget(q, "user", "active", person);
  return t === null ? null : { item_id: t.item_id, version: t.version };
}

/** Registers `/engram-interview` on the session: a command, never a tool the model can call. */
export function registerInterview(pi: Pick<ExtensionAPI, "registerCommand">, deps: InterviewDeps) {
  pi.registerCommand(INTERVIEW_COMMAND, {
    description:
      "the twin interview: thirteen questions about your work, answered in pi's input box and written as your own facts",
    handler: async (args, ctx) => {
      await runInterview(deps, args, ctx);
    },
  });
}
