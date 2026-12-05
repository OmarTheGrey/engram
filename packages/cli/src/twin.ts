// `engram twin interview` (card TW9, ADR 0021's promise): the fixed work
// interview in the terminal, one question at a time, each typed answer
// written verbatim as the person's own (user-sourced) profile fact through
// the generated client, in process or over --server. No model is reached:
// the CLI has none (AGENTS.md rule 4), and the script, the verbatim rule and
// which earlier answer a re-answer replaces are core's
// (packages/core/src/twin/interview.ts), answered by POST /twin/interview and
// POST /twin/interview/answer.
//
// Four modes, one command:
// - interactive (the default): reads the answers on stdin; an empty line
//   skips, /back goes back, /quit stops (as does the end of the input), and
//   what was answered is kept. Which questions are answered is read from the
//   profile itself, so a second run resumes with no state file. --again asks
//   the answered questions too, a re-answer being a new version of the same
//   item. It ends with the answers by facet and the finish line.
// - --list: the questions with the answers the profile holds; one call.
// - --question <id> --answer <text>...: one answer, one call (the terminal
//   interface's interview screen runs this).
// - --dry-run: the questions only; opens no log and writes nothing.
import { createInterface } from "node:readline";
import {
  type Actor,
  INTERVIEW,
  type InterviewQuestion,
  type InterviewQuestionState,
  interviewQuestion,
  replaceTarget,
} from "@engram/core";
import type { InterviewState, MemoryEvent, MemoryItem } from "@engram/sdk";
import {
  answeredLine,
  answerHow,
  currentLine,
  interviewProgress,
  interviewSummaryLines,
  toAsk,
  topicOf,
} from "@engram/view";
import { logHint, open, type Prepared, parse, runPlane } from "./commands.ts";
import { type Connection, result } from "./connect.ts";
import { OPTIONS } from "./registry.ts";
import type { Io } from "./run.ts";
import { buildActor, UsageError } from "./setup.ts";

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const text = (lines: string[]) => `${lines.join("\n")}\n`;

type Values = ReturnType<typeof parse<(typeof OPTIONS)["twin interview"]>>["values"];

/** What POST /twin/interview answers. */
interface StateAnswer {
  state: InterviewState;
  event: MemoryEvent;
  policy: string;
}

/** What POST /twin/interview/answer answers. */
interface AnswerAnswer {
  outcome: "written" | "unchanged" | "conflict";
  message: string;
  dropped: { grants: number; grantees: string[] };
  item: MemoryItem | null;
  event: MemoryEvent | null;
  retention: MemoryEvent[];
  question: string;
  fact: { facet: string; key: string; value: string | string[] };
  replaced: { item_id: string; version: number } | null;
  read: MemoryEvent;
  state: InterviewState;
  policy: string;
}

const askState = async (conn: Connection, actor: Actor) =>
  result(
    await conn.client.POST("/api/v1/twin/interview", { body: { actor } }),
  ) as unknown as StateAnswer;

const askAnswer = async (
  conn: Connection,
  body: {
    actor: Actor;
    question: string;
    answer: string | string[];
    candidate?: boolean;
    seen?: { item_id: string; version: number } | null;
  },
) =>
  result(
    await conn.client.POST("/api/v1/twin/interview/answer", { body }),
  ) as unknown as AnswerAnswer;

/** The question a flag names, checked against core's script before anything opens. */
function questionOf(id: string): InterviewQuestion {
  const q = interviewQuestion(id);
  if (q === undefined)
    throw new UsageError(
      `--question ${id} is not a question of the interview: ${INTERVIEW.questions.map((x) => x.id).join(", ")}`,
    );
  return q;
}

/** The script as `--dry-run` prints it: every question with its facet, key and hint. */
function scriptLines(): string[] {
  const lines = [
    `the twin interview (${INTERVIEW.id} v${INTERVIEW.version}): ${INTERVIEW.questions.length} questions over ${INTERVIEW.topics.length} topics; a dry run, nothing opened or written`,
  ];
  for (const topic of INTERVIEW.topics) {
    lines.push("", topic.title);
    for (const q of INTERVIEW.questions.filter((x) => x.topic === topic.id))
      lines.push(
        `  ${q.id}  ${q.question}`,
        `      ${q.facet}.${q.key}, ${q.answer === "list" ? "a list" : "one answer"}: ${q.hint}`,
      );
  }
  lines.push(
    "",
    "each answer is written as your own fact (source user) in your person scope, shared with no one until you grant it",
  );
  return lines;
}

/** The questions with the answers held, as `--list` prints them. */
function listLines(state: InterviewState): string[] {
  const lines = [`twin interview of ${state.person}: ${interviewProgress(state)}`];
  state.questions.forEach((q, i) => {
    lines.push(
      `  [${i + 1}/${state.total}] ${q.id}  ${q.question}`,
      `      ${q.facet}.${q.key}: ${currentLine(q)}`,
    );
  });
  lines.push("", state.finish);
  return lines;
}

/** The lines an answer prints: saved, unchanged, not written and why, with what it dropped. */
function savedLines(a: AnswerAnswer): string[] {
  const how =
    a.outcome === "written" && a.event?.decision === "allow" && a.replaced !== null
      ? [`  replacing version ${a.replaced.version}`]
      : [];
  return [`  ${answeredLine(a)}`, ...how, `  ${interviewProgress(a.state)}`];
}

/** The exit code of one answer: 0 written or unchanged, 1 denied or a conflict. */
const answerCode = (a: AnswerAnswer) =>
  a.outcome === "unchanged" || (a.outcome === "written" && a.event?.decision === "allow") ? 0 : 1;

/** `--seen <item-id>@<version>` or `--seen none`: the earlier answer the caller saw. */
function seenOf(
  value: string | undefined,
): { item_id: string; version: number } | null | undefined {
  if (value === undefined) return undefined;
  if (value === "none") return null;
  const m = /^([^@\s]+)@([1-9][0-9]*)$/.exec(value);
  if (m === null)
    throw new UsageError(
      `--seen ${value} is not <item-id>@<version> or none: the earlier answer you saw this one replaces`,
    );
  return { item_id: m[1] as string, version: Number(m[2]) };
}

/** What a client saw a re-answer would replace, from the state it read (core's replaceTarget). */
export function seenIn(
  state: InterviewState,
  questionId: string,
  candidate: boolean,
): { item_id: string; version: number } | null {
  const q = state.questions.find((x) => x.id === questionId);
  if (q === undefined) return null;
  const t = replaceTarget(
    q as unknown as InterviewQuestionState,
    "user",
    candidate ? "candidate" : "active",
    state.person,
  );
  return t === null ? null : { item_id: t.item_id, version: t.version };
}

interface InterviewPrepared extends Prepared {
  question?: InterviewQuestion;
  answer?: string[];
  candidate: boolean;
  seen?: { item_id: string; version: number } | null;
}

/** The flag checks every mode shares; the actor is the person, writing as user. */
function prepare(values: Values, io: Io, mode: "list" | "answer" | "ask"): InterviewPrepared {
  if (values.answer !== undefined && values.question === undefined)
    throw new UsageError("--answer takes --question <id>: the question it answers");
  if (values.question !== undefined && values.answer === undefined)
    throw new UsageError("--question takes --answer <text>: the answer, repeatable for a list");
  if (mode === "ask" && values.json === true)
    throw new UsageError(
      "--json takes --list, --question with --answer, or --dry-run: the interview itself is typed",
    );
  if (mode === "list" && (values.again === true || values.candidate === true))
    throw new UsageError("--list writes nothing: --again and --candidate take the interview");
  if (values.seen !== undefined && mode !== "answer")
    throw new UsageError(
      "--seen takes --question with --answer: the earlier answer that one replaces",
    );
  const question = values.question === undefined ? undefined : questionOf(values.question);
  const seen = seenOf(values.seen);
  return {
    io,
    flags: values,
    session: { requireStore: mode !== "list", readOnlyStore: mode === "list" },
    // A person at the CLI writes as source user (decision D4); the plane sets the kind from it.
    actor: () => buildActor(values, values.owner, "user"),
    json: values.json === true,
    ...(question === undefined ? {} : { question }),
    ...(values.answer === undefined ? {} : { answer: values.answer }),
    candidate: values.candidate === true,
    ...(seen === undefined ? {} : { seen }),
  };
}

const must = (actor: Actor | undefined): Actor => {
  if (actor === undefined) throw new Error("the interview acts as the person");
  return actor;
};

/** `engram twin interview --list`: the questions and the answers held, one call. */
export const INTERVIEW_LIST = {
  options: OPTIONS["twin interview"],
  allowPositionals: false,
  prepare: (values: Values, _p: string[], io: Io) => prepare(values, io, "list"),
  request: (_p: InterviewPrepared, actor: Actor | undefined) => must(actor),
  call: askState,
  print: (p: InterviewPrepared, _actor: Actor | undefined, r: StateAnswer, conn: Connection) =>
    p.json
      ? {
          code: 0,
          out: json({ ...r, log: conn.workspace?.target.label ?? `server ${conn.server}` }),
        }
      : {
          code: 0,
          out: text([...listLines(r.state), `  ${r.event.reason}`, "", logHint(conn, r.event.id)]),
        },
};

/** `engram twin interview --question <id> --answer <text>...`: one answer, one call. */
export const INTERVIEW_ANSWER = {
  options: OPTIONS["twin interview"],
  allowPositionals: false,
  prepare: (values: Values, _p: string[], io: Io) => prepare(values, io, "answer"),
  request: (p: InterviewPrepared, actor: Actor | undefined) => ({
    actor: must(actor),
    question: p.question?.id ?? "",
    answer: p.question?.answer === "list" ? (p.answer ?? []) : (p.answer ?? []).join("\n"),
    ...(p.candidate ? { candidate: true } : {}),
    ...(p.seen === undefined ? {} : { seen: p.seen }),
  }),
  call: askAnswer,
  print: (p: InterviewPrepared, _actor: Actor | undefined, a: AnswerAnswer, conn: Connection) => ({
    code: answerCode(a),
    out: p.json
      ? json(a)
      : text([
          `twin interview of ${a.state.person}: ${p.question?.question ?? a.question}`,
          ...savedLines(a),
          "",
          a.state.finish,
          logHint(conn),
        ]),
  }),
};

/** One typed line, or the end of the input. */
type Next = () => Promise<string | undefined>;

/**
 * The person's answer to one question: the typed lines, or what they asked
 * for instead. `dropped` counts the lines of a list left unfinished: a list
 * is saved only when an empty line ends it, so a command or the end of the
 * input partway through one saves none of it (card TW9's review).
 */
type Typed =
  | { kind: "answer"; lines: string[] }
  | { kind: "skip"; dropped: number }
  | { kind: "back"; dropped: number }
  | { kind: "quit"; dropped: number };

const COMMANDS: Readonly<Record<string, Typed["kind"]>> = {
  "/skip": "skip",
  "/back": "back",
  "/quit": "quit",
};

/**
 * Reads one answer: a line, or for a list the lines up to an empty one. A
 * command is recognised on any line, never saved as an entry.
 */
async function typed(io: Io, next: Next, q: InterviewQuestion): Promise<Typed> {
  const lines: string[] = [];
  for (;;) {
    io.out(lines.length === 0 ? "> " : "+ ");
    const line = await next();
    if (line === undefined) return { kind: "quit", dropped: lines.length };
    const word = line.trim();
    const command = COMMANDS[word];
    if (command !== undefined && command !== "answer")
      return { kind: command, dropped: lines.length } as Typed;
    if (word === "")
      return lines.length === 0 ? { kind: "skip", dropped: 0 } : { kind: "answer", lines };
    lines.push(line);
    if (q.answer === "one") return { kind: "answer", lines };
  }
}

/** What the person is told of a list left unfinished. */
const unfinished = (n: number) =>
  `  the ${n === 1 ? "line" : `${n} lines`} of this list ${n === 1 ? "was" : "were"} not saved: a list is saved only when an empty line ends it`;

/** The interview, typed: one question at a time, each answer one call. */
async function interactive(values: Values, io: Io): Promise<number> {
  const p = prepare(values, io, "ask");
  if (io.stdin === undefined)
    throw new UsageError(
      "engram twin interview reads the answers on stdin; give --question and --answer to answer one, or --dry-run to see the questions",
    );
  const { conn, actor } = open(p);
  const rl = createInterface({ input: io.stdin, terminal: false });
  // The typed lines in order, and who waits for the next one; the end of the
  // input, ctrl+c (main.ts turns it into io.stop) and /quit all stop the
  // interview the same way, keeping what was answered.
  const buffered: string[] = [];
  let waiting: ((line: string | undefined) => void) | undefined;
  /** The input ended: the lines already typed are still read. */
  let closed = false;
  /** Ctrl+c: nothing more is read. */
  let stopped = false;
  rl.on("line", (line) => {
    if (waiting === undefined) buffered.push(line);
    else {
      const w = waiting;
      waiting = undefined;
      w(line);
    }
  });
  const wake = () => {
    const w = waiting;
    waiting = undefined;
    w?.(undefined);
  };
  rl.on("close", () => {
    closed = true;
    wake();
  });
  const stop = () => {
    stopped = true;
    wake();
  };
  if (io.stop?.aborted === true) stop();
  else io.stop?.addEventListener("abort", stop, { once: true });
  const next: Next = () => {
    if (stopped) return Promise.resolve(undefined);
    if (buffered.length > 0) return Promise.resolve(buffered.shift());
    if (closed) return Promise.resolve(undefined);
    return new Promise((resolve) => {
      waiting = resolve;
    });
  };
  try {
    const me = must(actor);
    const first = await askState(conn, me);
    let state = first.state;
    const queue = toAsk(state, values.again === true);
    io.out(
      text([
        `twin interview of ${state.person} under ${first.policy}: ${state.total} questions over ${state.topics.length} topics, ${state.answered} answered`,
        `type your answer and press enter; for a list, one entry a line and an empty line to end it. An empty answer skips, /back goes back, /quit or ctrl+c stops: what you answered is kept, and a list you have not ended with an empty line is not saved. Each answer is written as your own${p.candidate ? ", held for you to accept" : ""}, shared with no one until you grant it.`,
      ]),
    );
    if (queue.length === 0)
      io.out(text(["", "every question has an answer; --again asks them again"]));
    let at = 0;
    let quit = false;
    while (at < queue.length && !quit) {
      const id = queue[at]?.id as string;
      const q = state.questions.find((x) => x.id === id);
      if (q === undefined) break;
      const number = state.questions.findIndex((x) => x.id === id) + 1;
      const held = q.current !== null || q.guesses.length > 0;
      io.out(
        text([
          "",
          `[${number}/${state.total}] ${topicOf(state, q)}`,
          q.question,
          `  ${q.hint} (${answerHow(q)})`,
          ...(held
            ? [`  now ${currentLine(q)}${q.current === null ? "" : "; an empty answer keeps it"}`]
            : []),
        ]),
      );
      const t = await typed(io, next, q);
      if (t.kind !== "answer" && t.dropped > 0) io.out(text([unfinished(t.dropped)]));
      if (t.kind === "quit") {
        quit = true;
        break;
      }
      if (t.kind === "back") {
        at = Math.max(0, at - 1);
        continue;
      }
      if (t.kind === "skip") {
        io.out(text([q.current === null ? "  skipped" : "  kept"]));
        at += 1;
        continue;
      }
      const answer = q.answer === "list" ? t.lines : t.lines.join("\n");
      const a = await askAnswer(conn, {
        actor: me,
        question: q.id,
        answer,
        ...(p.candidate ? { candidate: true } : {}),
        // The earlier answer this session saw: another session's answer since is never overwritten unseen.
        seen: seenIn(state, q.id, p.candidate),
      });
      state = a.state;
      io.out(text(savedLines(a)));
      // A conflict: the question is asked again on the state read now.
      if (a.outcome === "conflict") continue;
      at += 1;
    }
    io.out(
      text([
        ...(quit
          ? [
              "",
              `stopped: ${state.answered} of ${state.total} answered; engram twin interview again resumes where you left off`,
            ]
          : []),
        ...interviewSummaryLines(state),
        "engram twin profile shows every fact, as your colleagues would see what you grant them",
        logHint(conn),
      ]),
    );
    return 0;
  } finally {
    rl.close();
    conn.close();
  }
}

/** `engram twin interview`: the mode its flags name. */
export async function twinInterviewCommand(args: string[], io: Io): Promise<number> {
  const { values } = parse(args, OPTIONS["twin interview"], false);
  if (values["dry-run"] === true) {
    const others = Object.keys(values).filter((k) => k !== "dry-run" && k !== "json");
    if (
      others.some((k) => ["question", "answer", "list", "again", "candidate", "seen"].includes(k))
    )
      throw new UsageError("--dry-run only shows the questions: it takes no other interview flag");
    io.out(values.json === true ? json(INTERVIEW) : text(scriptLines()));
    return 0;
  }
  if (values.list === true) return runPlane(INTERVIEW_LIST, args, io);
  if (values.question !== undefined || values.answer !== undefined)
    return runPlane(INTERVIEW_ANSWER, args, io);
  return interactive(values, io);
}
