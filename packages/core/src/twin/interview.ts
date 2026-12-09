// The twin interview (card TW9, ADR 0021's promise, ADR 0063 decisions 4 and
// 12): a fixed, short work interview whose typed answers become the person's
// profile facts (./facets.ts), one question at a time. This module is the
// script as data and the pure rules every surface shares: how a typed answer
// becomes a fact (verbatim: trimmed, a list split on lines, nothing else),
// which question the person has answered (the class of each answer read from
// the log, plane/origins.ts, so a model's held answer is a guess and never the
// person's own), and which earlier answer a re-answer replaces.
// `readInterview` and `answerInterview` are the two entries the routes call:
// one narrowed read of the person's own semantic items (ReadQuery.within,
// with no budget, so no answer can be left out and asked again), and for an
// answer one Plane.write of the fact, unless it changes nothing or the
// earlier answer moved since the caller read it. No model is called anywhere here: a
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
import { classOf } from "../plane/origins.ts";
import type { Plane, ReadResult } from "../plane.ts";
import { type MemoryEvent, type MemoryItem, ProvenanceKind, Timestamp } from "../schema.ts";
import { compareTimestamps } from "../time.ts";
import { checkProfileFact, FACETS, Facet, factOf, type ProfileFact } from "./facets.ts";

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
    id: "title",
    topic: "here",
    question: "What is your job title, and who employs you?",
    hint: "As your contract names them; nothing about pay or terms.",
    why: "Colleagues outside your team know you by your title, and an agency or client says who to ask.",
    facet: "employment",
    key: "title",
    answer: "one",
    words: 20,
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
    hint: "One person per line: a name and what you do together. Names and the work you do together only: nothing personal about them.",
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
    hint: "Short or long, formal or plain, the sign-off you use; or lines you sent. Your own words only: do not paste other people's messages.",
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

/** The work interview (card TW9): eight topics, thirteen questions, in the order they are asked. */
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

const Value = z.union([z.string(), z.array(z.string())]);

export const InterviewAnswer = z
  .strictObject({
    item_id: z.string(),
    version: z.int().positive(),
    scope: z.string(),
    kind: ProvenanceKind,
    /** confirmed (the person's own), adopted (found in a store folder), waiting (a held candidate). */
    standing: AnswerStanding,
    value: Value,
    valid_from: Timestamp,
    /** How many principals read this answer through a live grant now: a new answer is shared with none of them. */
    grants: z.int().nonnegative(),
    /** Who they are: the interview is always its owner's, who may see them. */
    grantees: z.array(z.string()),
  })
  .meta({
    description:
      "An answer of the person's own for a question: the fact's item and value, and who reads it through a live grant now.",
  });
export type InterviewAnswer = z.infer<typeof InterviewAnswer>;

export const InterviewGuess = z
  .strictObject({
    item_id: z.string(),
    version: z.int().positive(),
    kind: ProvenanceKind,
    /** active, or held as a candidate. */
    status: z.enum(["active", "candidate"]),
    value: Value,
  })
  .meta({
    description:
      "A guess the twin holds for a question: content the log classes as inferred (a model's or a compaction's, active or held), which becomes the person's own when they answer the question, or when it is confirmed (card TW8; their agent may, on a plan, card TW62).",
  });
export type InterviewGuess = z.infer<typeof InterviewGuess>;

export const InterviewQuestionState = InterviewQuestion.extend({
  /** The person's current answer: their newest confirmed, else adopted, else held answer; null when none. */
  current: InterviewAnswer.nullable(),
  /** The person's own newest held answer, even beside a confirmed one: what a held re-answer replaces. */
  held: InterviewAnswer.nullable(),
  /** The twin's guesses for the same facet and key, newest first. */
  guesses: z.array(InterviewGuess),
});
export type InterviewQuestionState = z.infer<typeof InterviewQuestionState>;

export const InterviewKnows = z
  .strictObject({
    /** Every active fact the person owns, of any class. */
    facts: z.int().nonnegative(),
    /** The facets that hold at least one of them. */
    facets: z.int().nonnegative(),
    /** Facts per facet, the nine always present. */
    by_facet: z.record(Facet, z.int().nonnegative()),
  })
  .meta({ description: "What the person's twin knows, counted from the interview's read." });
export type InterviewKnows = z.infer<typeof InterviewKnows>;

/** How long the suggested grant of the finish line lasts, in days. */
export const SHARE_DAYS = 90;

export const InterviewShare = z
  .strictObject({
    item_id: z.string(),
    facet: Facet,
    key: z.string(),
    class: z.literal("semantic"),
    /** The interview's time plus SHARE_DAYS. */
    expires: Timestamp,
  })
  .meta({
    description:
      "One of the person's own answers to suggest sharing at the end: the first confirmed answer in the script's order, with the class and an expiry a grant of it takes.",
  });
export type InterviewShare = z.infer<typeof InterviewShare>;

export const InterviewState = z
  .strictObject({
    /** The person interviewed: always the actor's own person scope. */
    person: z.string(),
    script: z.strictObject({ id: z.string(), version: z.int().positive() }),
    topics: z.array(InterviewTopic),
    questions: z.array(InterviewQuestionState),
    /** How many questions hold an answer of the person's own (confirmed, adopted or waiting). */
    answered: z.int().nonnegative(),
    total: z.int().nonnegative(),
    knows: InterviewKnows,
    /** The finish line every surface shows, from `knows` (interviewFinish). */
    finish: z.string(),
    /** An answer to suggest sharing, or null when none is confirmed. */
    share: InterviewShare.nullable(),
    /** The read the state was made from; Plane.explain explains it. */
    read_id: z.string(),
    at: Timestamp,
  })
  .meta({
    description:
      "The work interview (card TW9) as it stands for the person: each question with the person's own answer, their held one and the twin's guesses for it, what the twin knows by facet, and an answer to suggest sharing, from one narrowed read as the person.",
  });
export type InterviewState = z.infer<typeof InterviewState>;

const newestFirst = (a: { valid_from: string }, b: { valid_from: string }) =>
  compareTimestamps(b.valid_from, a.valid_from);

/** The grants of `item` live at `at`: unexpired. */
const liveGrants = (item: MemoryItem, at: string) =>
  item.grants.filter(
    (g) => g.expires === undefined || g.expires === null || compareTimestamps(g.expires, at) > 0,
  );

const sameValue = (a: string | readonly string[], b: string | readonly string[]) =>
  JSON.stringify(a) === JSON.stringify(b);

/** The first confirmed answer in the script's order, as a grant of it would be made. */
function shareOf(questions: readonly InterviewQuestionState[], at: string): InterviewShare | null {
  const q = questions.find((x) => x.current?.standing === "confirmed");
  if (q === undefined || q.current === null) return null;
  return {
    item_id: q.current.item_id,
    facet: q.facet,
    key: q.key,
    class: "semantic",
    expires: new Date(Date.parse(at) + SHARE_DAYS * 86_400_000).toISOString(),
  };
}

/** What the interview's state is made from: a narrowed read's items, held candidates and origins. */
export type InterviewSource = Pick<ReadResult, "items" | "held" | "origins" | "event">;

/**
 * The interview as the person's own read answers it, pure. Each fact the
 * person owns is placed by its class (plane/origins.ts, classOf, as the
 * profile's standings are): `provided` or `observed` is the person's
 * confirmed answer, `adopted` an adopted one, `inferred` (a model's or a
 * compaction's, active or held) a guess, `external` nobody's answer. A held
 * fact of the person's own is waiting. The current answer is the newest
 * confirmed, else adopted, else waiting; so a model's held answer never
 * stands for the person's, and the question is still asked. What the twin
 * knows counts every active fact the person owns. The read should be
 * readInterview's (narrowed, with origins and held candidates); an item whose
 * origin it does not give is placed as `external`, never as the person's.
 */
export function interviewStateOf(
  read: InterviewSource,
  person: string,
  script: InterviewScript = INTERVIEW,
): InterviewState {
  const at = read.event.ts;
  const byFacet = Object.fromEntries(FACETS.map((f) => [f, 0])) as Record<Facet, number>;
  type Placed = { item: MemoryItem; fact: ProfileFact; cls: ReturnType<typeof classOf> };
  const place = (item: MemoryItem): Placed | null => {
    if (item.owner !== person) return null;
    const fact = factOf(item);
    if (!fact.ok) return null;
    return { item, fact: fact.fact, cls: classOf(item.provenance.kind, read.origins?.[item.id]) };
  };
  const active = read.items.map(place).filter((p): p is Placed => p !== null);
  const held = (read.held ?? []).map(place).filter((p): p is Placed => p !== null);
  for (const p of active) byFacet[p.fact.facet] += 1;
  const answer = (p: Placed, standing: AnswerStanding): InterviewAnswer => {
    const live = liveGrants(p.item, at);
    return {
      item_id: p.item.id,
      version: p.item.version,
      scope: p.item.scope,
      kind: p.item.provenance.kind,
      standing,
      value: p.fact.value,
      valid_from: p.item.valid_from,
      grants: live.length,
      grantees: [...new Set(live.map((g) => g.to))].sort(),
    };
  };
  const questions = script.questions.map((q): InterviewQuestionState => {
    const mine = (ps: Placed[]) =>
      ps
        .filter((p) => p.fact.facet === q.facet && p.fact.key === q.key)
        .sort((a, b) => newestFirst(a.item, b.item));
    const own = (ps: Placed[], classes: readonly string[]) =>
      mine(ps).filter((p) => classes.includes(p.cls));
    const confirmed = own(active, ["provided", "observed"]).map((p) => answer(p, "confirmed"));
    const adopted = own(active, ["adopted"]).map((p) => answer(p, "adopted"));
    const waiting = own(held, ["provided", "observed", "adopted"]).map((p) => answer(p, "waiting"));
    const guesses = [...mine(active), ...mine(held)]
      .filter((p) => p.cls === "inferred")
      .sort((a, b) => newestFirst(a.item, b.item))
      .map((p) => ({
        item_id: p.item.id,
        version: p.item.version,
        kind: p.item.provenance.kind,
        status: p.item.status === "candidate" ? ("candidate" as const) : ("active" as const),
        value: p.fact.value,
      }));
    return {
      ...q,
      current: confirmed[0] ?? adopted[0] ?? waiting[0] ?? null,
      held: waiting[0] ?? null,
      guesses,
    };
  });
  const facts = FACETS.reduce((n, f) => n + byFacet[f], 0);
  const knows = { facts, facets: FACETS.filter((f) => byFacet[f] > 0).length, by_facet: byFacet };
  return {
    person,
    script: { id: script.id, version: script.version },
    topics: [...script.topics],
    questions,
    answered: questions.filter((q) => q.current !== null).length,
    total: questions.length,
    knows,
    finish: interviewFinish(knows),
    share: shareOf(questions, at),
    read_id: read.event.id,
    at,
  };
}

/** The kind a write by `actor` is recorded at: its attested source, else the twin's guess. */
export const writerKind = (actor: Pick<Actor, "source">) => actor.source ?? "model";

/** The earlier answer a re-answer replaces: its item, version and value, and its live grants. */
export interface ReplaceTarget {
  item_id: string;
  version: number;
  value: string | string[];
  grants: number;
  grantees: string[];
}

/**
 * The earlier answer a re-answer replaces, as a new version of the same item,
 * or null for a new item. Only the writer's own kind of answer, in the
 * person's own scope, with the status the new answer lands with: the
 * person's typed answer replaces their earlier confirmed answer when it lands
 * active, and their earlier held answer when it is held, even beside a
 * confirmed one, so there is one held answer per question and writer; a
 * model's answer replaces the twin's earlier guess of the same status. A
 * guess is never rewritten by the person's answer, nor the person's answer by
 * a guess: the item would then have held model content, which a grant refuses
 * for good (ADR 0021, decision D4), or lose the person's words. Card TW7 will
 * make keyed supersession a rule in core; until then this is the
 * interview's own.
 */
export function replaceTarget(
  question: InterviewQuestionState,
  kind: z.infer<typeof ProvenanceKind>,
  status: "active" | "candidate",
  person: string,
): ReplaceTarget | null {
  if (kind === "model" || kind === "compaction") {
    const guess = question.guesses.find((g) => g.kind === kind && g.status === status);
    return guess === undefined
      ? null
      : {
          item_id: guess.item_id,
          version: guess.version,
          value: guess.value,
          grants: 0,
          grantees: [],
        };
  }
  const own = status === "candidate" ? question.held : question.current;
  const standing: AnswerStanding = status === "candidate" ? "waiting" : "confirmed";
  if (own === null || own.standing !== standing || own.kind !== kind || own.scope !== person)
    return null;
  return {
    item_id: own.item_id,
    version: own.version,
    value: own.value,
    grants: own.grants,
    grantees: own.grantees,
  };
}

/**
 * The state after a write the plane allowed, pure: the question's answer is
 * the written item (its current or held answer, or a guess for inferred
 * content), and what the twin knows counts a new active fact. A held
 * candidate is waiting, not yet a fact.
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
  const status = written.status === "candidate" ? ("candidate" as const) : ("active" as const);
  const questions = state.questions.map((q) => {
    if (q.id !== questionId) return q;
    if (guessed)
      return {
        ...q,
        guesses: [
          { item_id: written.id, version: written.version, kind, status, value: fact.fact.value },
          ...q.guesses.filter((g) => g.item_id !== written.id),
        ],
      };
    const live = liveGrants(written, state.at);
    const answer: InterviewAnswer = {
      item_id: written.id,
      version: written.version,
      scope: written.scope,
      kind,
      standing: status === "active" ? "confirmed" : "waiting",
      value: fact.fact.value,
      valid_from: written.valid_from,
      grants: live.length,
      grantees: [...new Set(live.map((g) => g.to))].sort(),
    };
    if (status === "active") return { ...q, current: answer };
    const keep = q.current !== null && q.current.standing !== "waiting";
    return { ...q, held: answer, current: keep ? q.current : answer };
  });
  const byFacet = { ...state.knows.by_facet };
  if (status === "active" && replaced === null)
    byFacet[fact.fact.facet] = (byFacet[fact.fact.facet] ?? 0) + 1;
  const knows = {
    facts: FACETS.reduce((n, f) => n + (byFacet[f] ?? 0), 0),
    facets: FACETS.filter((f) => (byFacet[f] ?? 0) > 0).length,
    by_facet: byFacet,
  };
  return {
    ...state,
    questions,
    answered: questions.filter((q) => q.current !== null).length,
    knows,
    finish: interviewFinish(knows),
    share: shareOf(questions, state.at),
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

/**
 * The narrowing of the interview's read (ReadQuery.within): the person's own
 * scope and the person's own items elsewhere, semantic only, with each item's
 * origin and the person's held candidates. No budget applies: every answer
 * the person holds is in it, so none is asked again for being left out.
 */
export const interviewWithin = (person: string) => ({
  scopes: [person],
  owner: person,
  classes: ["semantic" as const],
  origins: true,
  held: true,
});

/** The interview state with the read that made it. */
export interface InterviewRead {
  state: InterviewState;
  /** The read's event, as its reader is shown it. */
  event: MemoryEvent;
}

/**
 * The interview as it stands for `actor`, a person: one narrowed read as the
 * person of their own semantic items (interviewWithin), arranged by
 * interviewStateOf. An invalid actor or time is refused with
 * InvalidCallError before the log is touched.
 */
export async function readInterview(
  plane: Pick<Plane, "read">,
  actor: Actor,
  options: { at: string; script?: InterviewScript },
): Promise<InterviewRead> {
  checkCall(actor, options?.at, "twinInterview");
  const person = personOf(actor, "twinInterview");
  const read = await plane.read(actor, { at: options.at, within: interviewWithin(person) });
  return { state: interviewStateOf(read, person, options.script), event: read.event };
}

export interface AnswerOptions {
  at: string;
  /** The question's id in the script. */
  question: string;
  /** What the person typed: one text, or the lines of a list. */
  answer: string | readonly string[];
  /** Hold the answer as a candidate for the person to accept, instead of landing it active. */
  candidate?: boolean;
  /**
   * The earlier answer the caller saw this answer would replace (its item id
   * and version), or null when it saw none. Given, the answer is written
   * only when that is still so: an answer another session wrote meanwhile is
   * never overwritten unseen. Absent, nothing is checked.
   */
  seen?: { item_id: string; version: number } | null;
  /** The id of a new item; a re-answer of the writer's own earlier answer keeps that item's. */
  newId: () => string;
  script?: InterviewScript;
}

/** What answering a question did: written, unchanged (the same words), or a conflict (it moved). */
export const AnswerOutcomeKind = z.enum(["written", "unchanged", "conflict"]);
export type AnswerOutcomeKind = z.infer<typeof AnswerOutcomeKind>;

/** What answering a question did. */
export interface InterviewAnswered {
  outcome: AnswerOutcomeKind;
  /** What happened, in words: why nothing was written, or what the write dropped. */
  message: string;
  /** The item as stored; null when nothing was written or the write was denied. */
  item: MemoryItem | null;
  /** The write's event; null when nothing was written. */
  event: MemoryEvent | null;
  retention: MemoryEvent[];
  question: string;
  /** The fact the answer was filed as. */
  fact: ProfileFact;
  /** The earlier answer the write replaced by a new version of its item, or null for a new item. */
  replaced: { item_id: string; version: number } | null;
  /** The live grants of the replaced answer the new version does not carry, and who held them (the owner's to see). */
  dropped: { grants: number; grantees: string[] };
  /** The read that found the earlier answer. */
  read: MemoryEvent;
  /** The interview after the call. */
  state: InterviewState;
}

/** One person's answers, one at a time in this process: a second waits for the first's write. */
const queues = new WeakMap<object, Map<string, Promise<unknown>>>();
async function oneAtATime<T>(plane: object, person: string, run: () => Promise<T>): Promise<T> {
  let byPerson = queues.get(plane);
  if (byPerson === undefined) {
    byPerson = new Map();
    queues.set(plane, byPerson);
  }
  const before = byPerson.get(person) ?? Promise.resolve();
  const mine = before.then(run, run);
  const settled = mine.then(
    () => undefined,
    () => undefined,
  );
  byPerson.set(person, settled);
  try {
    return await mine;
  } finally {
    if (byPerson.get(person) === settled) byPerson.delete(person);
  }
}

const wordsOf = (v: string | readonly string[]) => (typeof v === "string" ? v : v.join("; "));

/** The message of a write: what it replaced, and the grants it did not carry and why. */
function writtenMessage(
  written: { item: MemoryItem | null; event: MemoryEvent },
  target: ReplaceTarget | null,
  dropped: number,
): string {
  if (written.item === null || written.event.decision !== "allow")
    return `not written: ${written.event.reason}`;
  const what =
    target === null
      ? "written: a new fact"
      : `written: version ${written.item.version}, replacing version ${target.version}`;
  if (dropped === 0) return what;
  return `${what}; the earlier answer's ${dropped === 1 ? "grant was" : `${dropped} grants were`} not carried: a grant was consent to the old wording, so ${dropped === 1 ? "its reader no longer reads" : "its readers no longer read"} your answer; grant the new one to share it again`;
}

/**
 * One answer of the interview: the typed answer as its fact (interviewFact,
 * verbatim), the person's own read to find the writer's own earlier answer
 * (replaceTarget), then one Plane.write of a semantic item in the person's
 * scope, owned by the person, at the actor's source (the plane sets the
 * provenance kind from it, decision D4): a person's typed answer is `user`
 * and lands active, so it stands confirmed; an agent's is `model`, the
 * twin's guess. With `candidate` it is held for the person to accept (ADR
 * 0049). The gate decides the write like any other. Nothing is written when
 * the answer is the earlier answer's words (`unchanged`), or when `seen` no
 * longer names the earlier answer (`conflict`: another session answered
 * meanwhile; read the interview again). A new version carries none of the
 * earlier answer's grants, since a grant was consent to the old wording; the
 * answer says how many were dropped, and the write's reason says so too
 * (plane/write.ts). One person's answers are taken one at a time in a
 * process. An unknown question, an empty answer or one the record's check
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
  const fact = outcome.fact;
  return oneAtATime(plane, person, async (): Promise<InterviewAnswered> => {
    const { state, event: read } = await readInterview(plane, actor, { at: options.at, script });
    const qs = state.questions.find((q) => q.id === question.id) as InterviewQuestionState;
    const kind = writerKind(actor);
    const status = options.candidate === true ? "candidate" : "active";
    const target = replaceTarget(qs, kind, status, person);
    const none = { grants: 0, grantees: [] as string[] };
    const base = {
      item: null,
      event: null,
      retention: [],
      question: question.id,
      fact,
      replaced: null,
      dropped: none,
      read,
      state,
    };
    if (options.seen !== undefined) {
      const now = target === null ? null : { item_id: target.item_id, version: target.version };
      const seen = options.seen;
      if (JSON.stringify(seen) !== JSON.stringify(now))
        return {
          ...base,
          outcome: "conflict",
          message:
            now === null
              ? `your earlier answer to ${question.id} is no longer there: read the interview again, then answer; nothing was written`
              : seen === null
                ? `${question.id} was answered in another session since you read the interview (version ${now.version}): read the interview again, then answer; nothing was written`
                : `your answer to ${question.id} changed in another session since you read the interview (version ${seen.version} then, ${now.version} now): read the interview again, then answer; nothing was written`,
        };
    }
    if (target !== null && sameValue(target.value, fact.value))
      return {
        ...base,
        outcome: "unchanged",
        message: `unchanged: your answer to ${question.id} is already "${wordsOf(fact.value)}"; nothing was written${target.grants === 0 ? "" : target.grants === 1 ? ", and its grant stands" : `, and its ${target.grants} grants stand`}`,
      };
    const item = {
      id: target?.item_id ?? options.newId(),
      class: "semantic",
      scope: person,
      owner: person,
      content: fact,
      // The plane sets the kind and actor from the actor's source (decision D4).
      provenance: {
        kind,
        ref: `engram:twin-interview/${question.id}`,
        hash: contentHash(fact),
        actor: actor.id,
      },
      confidence: 0.9,
      valid_from: options.at,
      valid_to: null,
      ttl: null,
      // A new answer is shared with no one until the person grants it; a grant
      // on an earlier answer was consent to its words, not these (decision D4).
      grants: [],
      version: (target?.version ?? 0) + 1,
      lineage: [],
      status,
      store_ref: null,
      schema_version: 1,
    } as MemoryItem;
    const written = await plane.write(actor, item, options.at);
    const allowed = written.item !== null && written.event.decision === "allow";
    const dropped =
      allowed && target !== null && target.grants > 0
        ? { grants: target.grants, grantees: target.grantees }
        : none;
    return {
      ...written,
      outcome: "written",
      message: writtenMessage(written, target, dropped.grants),
      question: question.id,
      fact,
      replaced: target === null ? null : { item_id: target.item_id, version: target.version },
      dropped,
      read,
      state: written.item === null ? state : withAnswer(state, question.id, written.item, target),
    };
  });
}
