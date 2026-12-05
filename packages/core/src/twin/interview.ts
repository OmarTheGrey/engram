// The twin interview (card TW9, ADR 0021's promise, ADR 0063 decisions 4 and
// 12): a fixed, short work interview whose typed answers become the person's
// profile facts (./facets.ts), one question at a time. This module is the
// script as data and the pure rules every surface shares: how a typed answer
// becomes a fact (verbatim: trimmed, a list split on lines, nothing else),
// which question the profile already answers, and which earlier answer a
// re-answer replaces. `readInterview` and `answerInterview` are the two entries
// the routes call: one profile read as the person (./profile.ts), and for an
// answer one Plane.write of the fact. No model is called anywhere here: a
// follow-up question by a model is a harness's, and what a model writes is
// `model` content, the twin's guess (ADR 0063, decision 4).
//
// Ported (ADR 0037, mode port; licences read at the commits with `gh api`):
// - The loop's shape from Employee001 (github.com/dolevhayut/Employee001,
//   commit afe39b3f7b348681ad3d1bd4205a73bc7d5021a7, MIT, Copyright (c) 2026
//   Dolev Hayut), src/lib/self-interview.ts: one short question at a time
//   (under 30 words, plain, no preamble) over a fixed topic list in a fixed
//   order, among them "the questions people ask them most, with their usual
//   answer", how they write (a pasted line they sent) and "what a twin must
//   never decide without them"; the interview capped and resumable. Its
//   questions are asked by a model there; here they are written as data.
// - The wording of three questions from twin-me-up (github.com/GitDakky/
//   twin-me-up, commit 7d1113c37fb2bf5a8286861165bfab16251de5cd, Apache-2.0,
//   Copyright 2026 GitDakky), src/twinmeup/probes.py, ONBOARDING (after the
//   critical decision method): "Which decisions ... did only you make",
//   "What do you check first, and what makes you stop and look harder?" and
//   "Where do capable newcomers most often get this wrong?", adapted to a
//   whole job rather than one workflow; and its habit of giving each probe a
//   `why`, kept here as each question's `why`.
// Every other question, hint and why is this card's.
import { z } from "zod";
import { type Actor, checkCall, InvalidCallError } from "../actor.ts";
import { contentHash } from "../content-hash.ts";
import type { Plane, WriteResult } from "../plane.ts";
import { type MemoryEvent, type MemoryItem, ProvenanceKind, Timestamp } from "../schema.ts";
import { compareTimestamps } from "../time.ts";
import { checkProfileFact, FACETS, Facet, type ProfileFact } from "./facets.ts";
import { PROFILE_BUDGET_MAX, readTwinProfile, type TwinProfile } from "./profile.ts";

/** The most words a question may have (Employee001's rule: "One question, under 30 words"). */
export const QUESTION_WORDS_MAX = 30;

/** How an answer is typed: one line of text, or a list of lines, each one entry. */
export const AnswerShape = z.enum(["one", "list"]);
export type AnswerShape = z.infer<typeof AnswerShape>;

export const InterviewTopic = z
  .strictObject({ id: z.string(), title: z.string() })
  .meta({ description: "One topic of the work interview, in the order it is asked." });
export type InterviewTopic = z.infer<typeof InterviewTopic>;

export const InterviewQuestion = z
  .strictObject({
    /** Stable, lower-case words joined by `-`: what a surface and a resumed interview name it by. */
    id: z.string(),
    topic: z.string(),
    question: z.string(),
    /** How to answer, in a line: what a good answer looks like. */
    hint: z.string(),
    /** Why the twin asks it: what the answer lets the twin do. */
    why: z.string(),
    facet: Facet,
    key: z.string(),
    answer: AnswerShape,
    /** A soft length for the answer, in words, shown with the hint; nothing enforces it. */
    words: z.int().positive(),
  })
  .meta({
    description:
      "One question of the twin interview (card TW9): the facet and key its answer is filed under, whether it takes one answer or a list (one entry per line), a hint and why it is asked.",
  });
export type InterviewQuestion = z.infer<typeof InterviewQuestion>;

/** The script: its id and version, the topics in order, the questions in order. */
export interface InterviewScript {
  id: string;
  version: number;
  topics: readonly InterviewTopic[];
  questions: readonly InterviewQuestion[];
}

const TOPICS: readonly InterviewTopic[] = [
  { id: "here", title: "Who you are here" },
  { id: "know", title: "What you know" },
  { id: "working-on", title: "What you are working on" },
  { id: "people", title: "Who you work with" },
  { id: "decide", title: "How you decide" },
  { id: "work-style", title: "How you like to work" },
  { id: "never", title: "What you will not do" },
  { id: "asked", title: "What people ask you" },
];

const QUESTIONS: readonly InterviewQuestion[] = [
  {
    id: "role",
    topic: "here",
    question: "What is your role here, and what do you own?",
    hint: "One or two sentences, as you would introduce yourself to a new colleague.",
    why: "Colleagues and their agents ask the twin who you are and what is yours.",
    facet: "identity",
    key: "role",
    answer: "one",
    words: 40,
  },
  {
    id: "team",
    topic: "here",
    question: "Which team are you on, and what does it do?",
    hint: "The team's name and its work in a sentence.",
    why: "A question about the team's work can be routed to you, or past you.",
    facet: "identity",
    key: "team",
    answer: "one",
    words: 30,
  },
  {
    id: "skills",
    topic: "know",
    question: "What do you know well enough that colleagues come to you for it?",
    hint: "One area per line: a skill, a system, a domain.",
    why: "The twin can say what you know before anyone has to ask you.",
    facet: "expertise",
    key: "work_skills",
    answer: "list",
    words: 15,
  },
  {
    id: "newcomers",
    topic: "know",
    question: "Where do capable newcomers to your work most often get it wrong?",
    hint: "One pitfall per line, with what to do instead if you can.",
    why: "Experts leave out what they do without thinking; this is what a successor needs most.",
    facet: "expertise",
    key: "newcomer_mistakes",
    answer: "list",
    words: 30,
  },
  {
    id: "current",
    topic: "working-on",
    question: "What are you working on now, and what state is each piece in?",
    hint: "One piece of work per line, with its state: starting, blocked, nearly done.",
    why: "A colleague can find out where a piece of work stands without interrupting you.",
    facet: "projects",
    key: "current",
    answer: "list",
    words: 25,
  },
  {
    id: "collaborators",
    topic: "people",
    question: "Who do you work with most, and on what?",
    hint: "One person per line: a name and what you do together.",
    why: "The twin can point a question to the right person instead of guessing.",
    facet: "people",
    key: "collaborators",
    answer: "list",
    words: 20,
  },
  {
    id: "decisions",
    topic: "decide",
    question:
      "Which decisions do you make that nobody else does, and what rule or threshold do you use?",
    hint: "One decision per line, with its rule: a number, a test, a principle.",
    why: "A stated rule lets others test a decision rather than copy it.",
    facet: "decisions",
    key: "principles",
    answer: "list",
    words: 40,
  },
  {
    id: "checks",
    topic: "decide",
    question: "What do you check first, and what makes you stop and look harder?",
    hint: "The first thing you look at, and the signs that worry you.",
    why: "These cues are what newcomers miss and what an agent should flag.",
    facet: "decisions",
    key: "first_checks",
    answer: "one",
    words: 50,
  },
  {
    id: "requests",
    topic: "work-style",
    question: "How do you like to receive a request, and what makes one easy for you to act on?",
    hint: "The channel, the detail you need, the timing that works.",
    why: "Colleagues and their agents can bring you work the way you can take it.",
    facet: "preferences",
    key: "communication",
    answer: "one",
    words: 50,
  },
  {
    id: "writing",
    topic: "work-style",
    question: "How do you write at work? Paste a line or two you actually sent, if that is easier.",
    hint: "Short or long, formal or plain, the sign-off you use; or real lines you wrote.",
    why: "A draft in your name should sound like you, and say that it is a draft.",
    facet: "tone",
    key: "register",
    answer: "one",
    words: 60,
  },
  {
    id: "never",
    topic: "never",
    question: "What should your twin never decide or answer without asking you first?",
    hint: "One line each: a decision, a topic, a kind of request.",
    why: "These become the lines the twin refers back to you.",
    facet: "boundaries",
    key: "ask_first",
    answer: "list",
    words: 20,
  },
  {
    id: "asked",
    topic: "asked",
    question: "What do people ask you most, and what is your usual answer?",
    hint: "One per line: the question, then your usual answer.",
    why: "The twin can give your usual answer, in your words, to whoever you share it with.",
    facet: "expertise",
    key: "asked_about",
    answer: "list",
    words: 50,
  },
];

/** The work interview (card TW9): eight topics, twelve questions, in the order they are asked. */
export const INTERVIEW: InterviewScript = {
  id: "engram.twin.interview.work",
  version: 1,
  topics: TOPICS,
  questions: QUESTIONS,
};

/** A question of the script by its id, or undefined. */
export const interviewQuestion = (id: string, script: InterviewScript = INTERVIEW) =>
  script.questions.find((q) => q.id === id);

/** What a typed answer comes to. */
export type AnswerOutcome =
  | { kind: "fact"; fact: ProfileFact }
  | { kind: "skip" }
  | { kind: "invalid"; problem: string };

/**
 * A typed answer as the fact it is filed as: the person's words verbatim.
 * The text is trimmed; a list answer is split on lines, each line trimmed and
 * blank lines dropped; nothing else is changed (no model, no rewording). A
 * one-line answer given as several lines keeps them, joined by a newline. An
 * answer with nothing in it is a skip. A fact the record's check refuses (too
 * long, too many entries) is invalid, with the check's problem.
 */
export function interviewFact(
  question: Pick<InterviewQuestion, "facet" | "key" | "answer">,
  typed: string | readonly string[],
): AnswerOutcome {
  const lines = (Array.isArray(typed) ? typed : [typed as string]).flatMap((t) =>
    String(t).split(/\r?\n/),
  );
  let value: string | string[];
  if (question.answer === "list") {
    value = lines.map((l) => l.trim()).filter((l) => l !== "");
    if (value.length === 0) return { kind: "skip" };
  } else {
    value = lines.join("\n").trim();
    if (value === "") return { kind: "skip" };
  }
  const checked = checkProfileFact({ facet: question.facet, key: question.key, value });
  return checked.ok
    ? { kind: "fact", fact: checked.fact }
    : { kind: "invalid", problem: checked.problem };
}

/** How the person's current answer to a question stands: their own, found in a store folder, or held. */
export const AnswerStanding = z.enum(["confirmed", "adopted", "waiting"]);
export type AnswerStanding = z.infer<typeof AnswerStanding>;

export const InterviewAnswer = z
  .strictObject({
    item_id: z.string(),
    version: z.int().positive(),
    scope: z.string(),
    kind: ProvenanceKind,
    /** confirmed (the person's own), adopted (found in a store folder), waiting (a held candidate). */
    standing: AnswerStanding,
    value: z.union([z.string(), z.array(z.string())]),
    valid_from: Timestamp,
  })
  .meta({ description: "An answer the profile holds for a question: the fact's item and value." });
export type InterviewAnswer = z.infer<typeof InterviewAnswer>;

export const InterviewGuess = z
  .strictObject({
    item_id: z.string(),
    version: z.int().positive(),
    kind: ProvenanceKind,
    value: z.union([z.string(), z.array(z.string())]),
  })
  .meta({
    description:
      "A guess the twin holds for a question: model or compaction content, which the person confirms by answering it themselves.",
  });
export type InterviewGuess = z.infer<typeof InterviewGuess>;

export const InterviewQuestionState = InterviewQuestion.extend({
  /** The person's current answer, the newest of its standing, or null when none is held. */
  current: InterviewAnswer.nullable(),
  /** The twin's guesses for the same facet and key, newest first. */
  guesses: z.array(InterviewGuess),
});
export type InterviewQuestionState = z.infer<typeof InterviewQuestionState>;

export const InterviewKnows = z
  .strictObject({
    /** Every fact the person's profile lists, of any standing. */
    facts: z.int().nonnegative(),
    /** The facets that hold at least one of them. */
    facets: z.int().nonnegative(),
    /** Facts per facet, the nine always present. */
    by_facet: z.record(Facet, z.int().nonnegative()),
  })
  .meta({ description: "What the person's twin knows, counted from the profile read." });
export type InterviewKnows = z.infer<typeof InterviewKnows>;

export const InterviewState = z
  .strictObject({
    /** The person interviewed: always the actor's own person scope. */
    person: z.string(),
    script: z.strictObject({ id: z.string(), version: z.int().positive() }),
    topics: z.array(InterviewTopic),
    questions: z.array(InterviewQuestionState),
    /** How many questions hold an answer (confirmed, adopted or waiting). */
    answered: z.int().nonnegative(),
    total: z.int().nonnegative(),
    knows: InterviewKnows,
    /** The finish line every surface shows, from `knows` (interviewFinish). */
    finish: z.string(),
    /** The profile read the state was made from; Plane.explain explains it. */
    read_id: z.string(),
    at: Timestamp,
  })
  .meta({
    description:
      "The work interview (card TW9) as it stands for the person: each question with the answer the profile already holds and the twin's guesses for it, and what the twin knows by facet, from one profile read as the person.",
  });
export type InterviewState = z.infer<typeof InterviewState>;

type FactEntry = TwinProfile["facets"]["identity"]["confirmed"][number];

const newestFirst = (a: { valid_from: string }, b: { valid_from: string }) =>
  compareTimestamps(b.valid_from, a.valid_from);

/**
 * The interview as the person's profile answers it, pure: each question with
 * its current answer (a confirmed fact before an adopted one before a held
 * candidate, the newest of each) and the twin's guesses for its facet and
 * key; how many questions are answered; and what the twin knows by facet.
 * The profile should be the person's own read (readTwinProfile as the
 * person), which lists the held candidates; any other reader's has none.
 */
export function interviewState(
  profile: TwinProfile,
  script: InterviewScript = INTERVIEW,
): InterviewState {
  const byFacet = Object.fromEntries(FACETS.map((f) => [f, 0])) as Record<Facet, number>;
  for (const f of FACETS) {
    const s = profile.facets[f];
    byFacet[f] = s.confirmed.length + s.adopted.length + s.guessed.length + s.external.length;
  }
  const facts = FACETS.reduce((n, f) => n + byFacet[f], 0);
  const questions = script.questions.map((q): InterviewQuestionState => {
    const section = profile.facets[q.facet];
    const mine = (entries: FactEntry[], standing: AnswerStanding): InterviewAnswer[] =>
      entries
        .filter((e) => e.key === q.key)
        .sort(newestFirst)
        .map((e) => ({
          item_id: e.item_id,
          version: e.version,
          scope: e.scope,
          kind: e.kind,
          standing,
          value: e.value,
          valid_from: e.valid_from,
        }));
    const waiting: InterviewAnswer[] = (profile.waiting ?? [])
      .flatMap((w) => {
        const fact = checkProfileFact(w.content);
        if (!fact.ok || fact.fact.facet !== q.facet || fact.fact.key !== q.key) return [];
        return [
          {
            item_id: w.item_id,
            version: w.version,
            scope: w.scope,
            kind: w.kind,
            standing: "waiting" as const,
            value: fact.fact.value,
            valid_from: w.valid_from,
          },
        ];
      })
      .sort(newestFirst);
    const current =
      [
        ...mine(section.confirmed, "confirmed"),
        ...mine(section.adopted, "adopted"),
        ...waiting,
      ][0] ?? null;
    const guesses = section.guessed
      .filter((e) => e.key === q.key)
      .sort(newestFirst)
      .map((e) => ({ item_id: e.item_id, version: e.version, kind: e.kind, value: e.value }));
    return { ...q, current, guesses };
  });
  const knows = { facts, facets: FACETS.filter((f) => byFacet[f] > 0).length, by_facet: byFacet };
  return {
    person: profile.person,
    script: { id: script.id, version: script.version },
    topics: [...script.topics],
    questions,
    answered: questions.filter((q) => q.current !== null).length,
    total: questions.length,
    knows,
    finish: interviewFinish(knows),
    read_id: profile.read_id,
    at: profile.at,
  };
}

/** The kind a write by `actor` is recorded at: its attested source, else the twin's guess. */
export const writerKind = (actor: Pick<Actor, "source">) => actor.source ?? "model";

/**
 * The earlier answer a re-answer replaces, as a new version of the same item,
 * or null for a new item. Only the writer's own kind of answer, in the
 * person's own scope, with the status the new answer lands with: the
 * person's typed answer replaces their earlier typed answer (an active one
 * when it lands active, a held one when it is held), and a model's answer
 * replaces the twin's earlier guess. A guess is never rewritten by the
 * person's answer, nor the person's answer by a guess: the item would then
 * have held model content, which a grant refuses for good (ADR 0021,
 * decision D4), or lose the person's words. Card TW7 will make keyed
 * supersession a rule in core; until then this is the interview's own.
 */
export function replaceTarget(
  question: InterviewQuestionState,
  kind: z.infer<typeof ProvenanceKind>,
  status: "active" | "candidate",
  person: string,
): { item_id: string; version: number } | null {
  if (kind === "model" || kind === "compaction") {
    const guess = question.guesses.find((g) => g.kind === kind);
    return guess ? { item_id: guess.item_id, version: guess.version } : null;
  }
  const standing: AnswerStanding = status === "candidate" ? "waiting" : "confirmed";
  const own = question.current;
  if (own === null || own.standing !== standing || own.kind !== kind || own.scope !== person)
    return null;
  return { item_id: own.item_id, version: own.version };
}

/**
 * The state after a write the plane allowed, pure: the question's answer is
 * the written item (or a guess, for model content), and what the twin knows
 * counts a new active fact. A held candidate is waiting, not yet a fact.
 */
export function withAnswer(
  state: InterviewState,
  questionId: string,
  written: MemoryItem,
  replaced: { item_id: string } | null,
): InterviewState {
  const fact = checkProfileFact(written.content);
  if (!fact.ok) return state;
  const kind = written.provenance.kind;
  const guessed = kind === "model" || kind === "compaction";
  const questions = state.questions.map((q) => {
    if (q.id !== questionId) return q;
    if (guessed)
      return {
        ...q,
        guesses: [
          { item_id: written.id, version: written.version, kind, value: fact.fact.value },
          ...q.guesses.filter((g) => g.item_id !== written.id),
        ],
      };
    return {
      ...q,
      current: {
        item_id: written.id,
        version: written.version,
        scope: written.scope,
        kind,
        standing: written.status === "active" ? ("confirmed" as const) : ("waiting" as const),
        value: fact.fact.value,
        valid_from: written.valid_from,
      },
    };
  });
  const counted = written.status === "active" && replaced === null;
  const byFacet = { ...state.knows.by_facet };
  if (counted) byFacet[fact.fact.facet] = (byFacet[fact.fact.facet] ?? 0) + 1;
  const knows = {
    facts: state.knows.facts + (counted ? 1 : 0),
    facets: FACETS.filter((f) => (byFacet[f] ?? 0) > 0).length,
    by_facet: byFacet,
  };
  return {
    ...state,
    questions,
    answered: questions.filter((q) => q.current !== null).length,
    knows,
    finish: interviewFinish(knows),
  };
}

/** The finish line every surface shows (card TW9). */
export function interviewFinish(knows: Pick<InterviewKnows, "facts" | "facets">): string {
  const things = knows.facts === 1 ? "thing" : "things";
  const facets = knows.facets === 1 ? "facet" : "facets";
  return `your twin now knows ${knows.facts} ${things} about you in ${knows.facets} ${facets}; nothing is shared until you grant it`;
}

/** Refuses an actor that is no person: the interview is always the actor's own. */
function personOf(actor: Actor, method: string): string {
  if (!actor.id.startsWith("person:"))
    throw new InvalidCallError(
      `${method}: the interview is a person's own, so its actor is a person scope, person:<id>; ${actor.id} is not one`,
    );
  return actor.id;
}

/** The interview state with the read that made it. */
export interface InterviewRead {
  state: InterviewState;
  /** The profile read's event, as its reader is shown it. */
  event: MemoryEvent;
}

/**
 * The interview as it stands for `actor`, a person: one profile read as the
 * person of their own profile (readTwinProfile, the largest budget so no
 * answer is left out), arranged by interviewState. An invalid actor or time
 * is refused with InvalidCallError before the log is touched.
 */
export async function readInterview(
  plane: Pick<Plane, "read">,
  actor: Actor,
  options: { at: string; script?: InterviewScript },
): Promise<InterviewRead> {
  checkCall(actor, options?.at, "twinInterview");
  const person = personOf(actor, "twinInterview");
  const read = await readTwinProfile(plane, actor, person, {
    at: options.at,
    budget: PROFILE_BUDGET_MAX,
  });
  return { state: interviewState(read.profile, options.script), event: read.event };
}

export interface AnswerOptions {
  at: string;
  /** The question's id in the script. */
  question: string;
  /** What the person typed: one text, or the lines of a list. */
  answer: string | readonly string[];
  /** Hold the answer as a candidate for the person to accept, instead of landing it active. */
  candidate?: boolean;
  /** The id of a new item; a re-answer of the writer's own earlier answer keeps that item's. */
  newId: () => string;
  script?: InterviewScript;
}

/** What answering a question did. */
export interface InterviewAnswered extends WriteResult {
  question: string;
  /** The fact the answer was filed as. */
  fact: ProfileFact;
  /** The earlier answer the write replaced by a new version of its item, or null for a new item. */
  replaced: { item_id: string; version: number } | null;
  /** The profile read that found the earlier answer. */
  read: MemoryEvent;
  /** The interview after the write: the question's answer and what the twin knows. */
  state: InterviewState;
}

/**
 * One answer of the interview, written: the typed answer as its fact
 * (interviewFact, verbatim), the profile read as the person to find the
 * writer's own earlier answer (replaceTarget), and one Plane.write of a
 * semantic item in the person's scope, owned by the person, at the actor's
 * source (the plane sets the provenance kind from it, decision D4): a
 * person's typed answer is `user` and lands active, so it stands confirmed;
 * an agent's is `model`, the twin's guess. With `candidate` it is held for
 * the person to accept (ADR 0049). The gate decides the write like any
 * other. An unknown question, an empty answer or one the record's check
 * refuses is refused with InvalidCallError before anything is read.
 */
export async function answerInterview(
  plane: Pick<Plane, "read" | "write">,
  actor: Actor,
  options: AnswerOptions,
): Promise<InterviewAnswered> {
  checkCall(actor, options?.at, "twinInterviewAnswer");
  const person = personOf(actor, "twinInterviewAnswer");
  const script = options.script ?? INTERVIEW;
  const question = interviewQuestion(options.question, script);
  if (question === undefined)
    throw new InvalidCallError(
      `twinInterviewAnswer: no question ${JSON.stringify(options.question)}; the questions are ${script.questions.map((q) => q.id).join(", ")}`,
    );
  const outcome = interviewFact(question, options.answer);
  if (outcome.kind === "skip")
    throw new InvalidCallError(
      `twinInterviewAnswer: the answer to ${question.id} is empty: nothing to write (skip the question instead)`,
    );
  if (outcome.kind === "invalid")
    throw new InvalidCallError(
      `twinInterviewAnswer: the answer to ${question.id} is not a profile fact: ${outcome.problem}`,
    );
  const { state, event: read } = await readInterview(plane, actor, { at: options.at, script });
  const qs = state.questions.find((q) => q.id === question.id) as InterviewQuestionState;
  const kind = writerKind(actor);
  const status = options.candidate === true ? "candidate" : "active";
  const replaced = replaceTarget(qs, kind, status, person);
  const item = {
    id: replaced?.item_id ?? options.newId(),
    class: "semantic",
    scope: person,
    owner: person,
    content: outcome.fact,
    // The plane sets the kind and actor from the actor's source (decision D4).
    provenance: {
      kind,
      ref: `engram:twin-interview/${question.id}`,
      hash: contentHash(outcome.fact),
      actor: actor.id,
    },
    confidence: 0.9,
    valid_from: options.at,
    valid_to: null,
    ttl: null,
    // A new answer is shared with no one until the person grants it; a grant
    // on an earlier answer was consent to its words, not these (decision D4).
    grants: [],
    version: (replaced?.version ?? 0) + 1,
    lineage: [],
    status,
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
  const written = await plane.write(actor, item, options.at);
  return {
    ...written,
    question: question.id,
    fact: outcome.fact,
    replaced,
    read,
    state: written.item === null ? state : withAnswer(state, question.id, written.item, replaced),
  };
}
