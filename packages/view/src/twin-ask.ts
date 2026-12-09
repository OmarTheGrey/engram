// Ask a twin, the colleague's side (card TW43; ADR 0063, decisions 6 to 9):
// what the inspector's Ask a twin page and the terminal interface's twin ask
// screen show of a twin's answer, from POST /twin/ask's answer alone. Pure:
// it arranges what the route returned and decides nothing (AGENTS.md rule 1).
//
// The label is card TW15's, never composed here. The route does not carry it
// yet (card TW17 owns that change), and this package imports only the
// generated client's types, so each surface injects TW15's own functions
// from @engram/tag (`TwinLabelling`: twinEvidenceAnswer, TRUST_WORDS and
// twinName), which build the label and the stamp from the same answer. When
// the route carries a labelled answer of its own (an `answer` field in TW15's
// shape), that one is shown and nothing is built.
//
// Prose (a responder's composed answer, card TW17) is shown only through the
// seam twinProseOf: a labelled answer of path `answer` the route carries for
// this read, with its label. Without one the screen shows evidence alone, and
// never prose without its label.
//
// The one refusal (decision 8) is laid out the same whatever its reason: the
// same rows (none), the same lines and the same offer to ask the person (card
// TW16), so a screen cannot tell what the route does not tell.
import type { TwinAskResponse, TwinEvidence, TwinEvidenceItem } from "@engram/sdk";
import { contentText } from "./view.ts";

/** The inspector's page for asking a twin. */
export const ASK_HASH = "#/ask";

/** What every surface says under the question box: whose read it is, and what is never kept. */
export const TWIN_ASK_NOTE =
  "The twin is read as you, never as the person: only what they shared with you, or what a membership of yours admits, can come back. Your question is never recorded.";

/** The page of Ask a twin, for `person` when given. */
export function askHref(person?: string): string {
  return person === undefined ? ASK_HASH : `${ASK_HASH}/${encodeURIComponent(person)}`;
}

/** The person a hash of Ask a twin names (null when none, or one that does not decode); null for another page. */
export function parseAskRoute(hash: string): { person: string | null } | null {
  if (hash === ASK_HASH) return { person: null };
  if (!hash.startsWith(`${ASK_HASH}/`)) return null;
  try {
    const person = decodeURIComponent(hash.slice(ASK_HASH.length + 1));
    return { person: person === "" ? null : person };
  } catch {
    return { person: null };
  }
}

/** Card TW15's stamp, as its builder returns it (@engram/tag's TwinStamp): the parts shown. */
export interface TwinStampShape {
  format: string;
  path: string;
  generated: boolean;
  model: string | null;
  on_behalf_of: string;
  audience: string;
  read_id: string | null;
  cited_item_ids: string[];
  owner_reviewed: boolean;
  labelled: boolean;
  /** An agent released it under the person's delegated authority (card TW18's fix pass). */
  review_by?: "agent";
}

/** Card TW15's labelled answer, as its builders return it (@engram/tag's TwinAnswer): the parts shown. */
export interface TwinLabelled {
  path: string;
  /** Null only when the owner hid it on an answer to the owner alone: never shown so here. */
  label: string | null;
  body: string;
  citations: { item_id: string; trust: string | null }[];
  stamp: TwinStampShape;
}

/** Card TW15's functions, injected by each surface from @engram/tag. */
export interface TwinLabelling {
  /** The labelled answer of a packet: @engram/tag's twinEvidenceAnswer. */
  answer(evidence: TwinEvidence): TwinLabelled;
  /** Each trust label in words, `{name}` the person's name: @engram/tag's TRUST_WORDS. */
  trustWords: Readonly<Record<string, string>>;
  /** The person's name as the label shows it: @engram/tag's twinName. */
  name(person: string): string;
}

/** One cited item as a screen shows it. */
export interface TwinAskRow {
  itemId: string;
  version: number;
  rank: number;
  scope: string;
  class: string;
  kind: string;
  standing: string;
  /** Card TW15's trust label: stated, observed, guessed, unconfirmed or external. */
  trust: string;
  /** The trust label in TW15's words, naming the person. */
  trustWords: string;
  /** A profile fact's facet and key, or null for a note. */
  fact: string | null;
  /** The item's words: a fact's value, else its content as text. */
  content: string;
  validity: string;
  /** The membership or grant that admitted the item, in words. */
  admitted: string;
  /** The rule that admitted it, as the route gave it. */
  policy_id: string;
}

/** A piece of prose: its words, or a citation of one of the answer's evidence rows (by its id and rank). */
export type ProsePart = { text: string } | { cite: string; rank: number };

/** A responder's prose (card TW17), shown only under its own label. */
export interface TwinAskProse {
  label: string;
  body: string;
  cited: string[];
  model: string | null;
  /** The body as text and citations, each citation a link to its evidence row (proseParts). */
  parts: ProsePart[];
}

/** A twin's answer, laid out for the colleague who asked. */
export interface TwinAskView {
  outcome: "evidence" | "refused";
  person: string;
  asker: string;
  readId: string;
  /** Card TW15's label, first on every surface. */
  label: string;
  heading: string;
  /** The disclosure line under an evidence answer; null on the refusal. */
  disclosure: string | null;
  rows: TwinAskRow[];
  /** The one refusal, word for word; null with evidence. */
  refusal: string | null;
  /** The stamp in one line. */
  stamp: string;
  prose: TwinAskProse | null;
  /** On the refusal, the offer to send the question to the person (card TW16). */
  askPerson: { person: string; question: string } | null;
}

/** A labelled answer in TW15's shape, when `value` is one. */
function labelledOf(value: unknown): TwinLabelled | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const v = value as Partial<TwinLabelled>;
  return typeof v.path === "string" &&
    typeof v.body === "string" &&
    Array.isArray(v.citations) &&
    typeof v.stamp === "object" &&
    v.stamp !== null
    ? (v as TwinLabelled)
    : undefined;
}

/**
 * The seam card TW17's responder fills: a labelled answer of path `answer`
 * (prose a model composed from this read's evidence, under TW15's label) the
 * route carries as `prose`, or as `answer` when that is prose. Undefined when
 * the route carries none, as it does not before TW17.
 */
export function twinProseOf(response: TwinAskResponse): TwinLabelled | undefined {
  const carried = response as TwinAskResponse & { prose?: unknown; answer?: unknown };
  for (const value of [carried.prose, carried.answer]) {
    const l = labelledOf(value);
    if (l?.path === "answer") return l;
  }
  return undefined;
}

/** The labelled evidence answer the route carries (card TW17), when it carries one. */
function carriedAnswer(response: TwinAskResponse): TwinLabelled | undefined {
  const l = labelledOf((response as TwinAskResponse & { answer?: unknown }).answer);
  return l !== undefined && l.path !== "answer" ? l : undefined;
}

/**
 * Why `l` is not the label of the answer `e` (null when it is): a label is
 * shown only on the read it was stamped for, on the path of its outcome, on
 * behalf of this person, addressed to this asker, citing only items this
 * read returned (card TW43's review, finding 3).
 */
function bindingProblem(l: TwinLabelled, e: TwinEvidence, path: string): string | null {
  const s = l.stamp;
  if (s.read_id !== e.read_id) return `it was made for read ${s.read_id}, not ${e.read_id}`;
  if (s.path !== path || l.path !== path) return `its path is ${s.path}, not ${path}`;
  if (s.on_behalf_of !== e.person)
    return `it speaks on behalf of ${s.on_behalf_of}, not ${e.person}`;
  if (s.audience !== e.asker) return `it is addressed to ${s.audience}, not ${e.asker}`;
  const returned = new Set(e.outcome === "evidence" ? e.items.map((i) => i.item_id) : []);
  const stray = [...s.cited_item_ids, ...l.citations.map((c) => c.item_id)].find(
    (id) => !returned.has(id),
  );
  return stray === undefined ? null : `it cites ${stray}, which this read did not return`;
}

/**
 * The labelled answer every surface shows for the route's answer: the one
 * the route carries (card TW17), else card TW15's, built by `labelling`.
 * Throws when it has no label or is not this answer's (bindingProblem):
 * no surface shows a twin's answer without its own label.
 */
export function twinAnswerOf(response: TwinAskResponse, labelling: TwinLabelling): TwinLabelled {
  const e = response.evidence;
  const labelled = carriedAnswer(response) ?? labelling.answer(e);
  if (labelled.label === null || labelled.label === "")
    throw new Error("a twin's answer is shown only with its label, and this one has none");
  const problem = bindingProblem(labelled, e, e.outcome === "evidence" ? "evidence" : "refusal");
  if (problem !== null) throw new Error(`the label is not this answer's: ${problem}`);
  return labelled;
}

/** A bracketed group: `[<id>]`, or several ids split by commas, semicolons or spaces (as card TW15 reads them). */
const BRACKET = /\[([^[\]\n]{1,800})\]/g;

/**
 * Prose as text and citations: each bracketed group whose every part is the
 * id of one of `rows` becomes those citations, in order, each with its row's
 * rank; anything else (an unknown id, a word such as `[sic]`) stays text.
 */
export function proseParts(
  body: string,
  rows: readonly { itemId: string; rank: number }[],
): ProsePart[] {
  const rank = new Map(rows.map((r) => [r.itemId, r.rank]));
  const out: ProsePart[] = [];
  /** Text joins the text before it, so a part of text is never followed by another. */
  const text = (t: string) => {
    const last = out.at(-1);
    if (last !== undefined && "text" in last) last.text += t;
    else out.push({ text: t });
  };
  let at = 0;
  for (const m of body.matchAll(BRACKET)) {
    const ids = (m[1] ?? "").split(/\s*[,;]\s*|\s+/).filter((x) => x !== "");
    const start = m.index ?? 0;
    if (start > at) text(body.slice(at, start));
    if (ids.length > 0 && ids.every((id) => rank.has(id)))
      for (const id of ids) out.push({ cite: id, rank: rank.get(id) ?? 0 });
    else text(m[0]);
    at = start + m[0].length;
  }
  if (at < body.length) text(body.slice(at));
  return out;
}

/** An item's words: a profile fact's value when it is text, else its content as text. */
const contentOf = (i: TwinEvidenceItem): string => {
  const content = i.content;
  if (typeof content !== "string" && i.fact !== null && typeof content.value === "string")
    return content.value;
  return contentText({ content });
};

const validityOf = (i: TwinEvidenceItem) =>
  `valid from ${i.valid_from}${i.valid_to === null ? ", no end" : ` to ${i.valid_to}`}`;

/**
 * What admitted an item: the person's grant (to whom, until when) or the
 * reader's membership of its scope. Worded from the grant alone (an item
 * with no grant was admitted by membership, as the client's schema has it),
 * so no admitting rule is read here (packages/cli/test/tui/no-policy.test.ts).
 */
function admittedOf(grant: TwinEvidenceItem["grant"], scope: string, person: string): string {
  if (grant === null) return `by membership of ${scope}`;
  return `by ${person}'s grant to ${grant.to}${grant.expires === undefined ? "" : ` until ${grant.expires}`}`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The stamp in one line: its format, path, read, what it cites, the model and the review. */
function stampLine(s: TwinStampShape): string {
  return `stamp ${s.format}: ${s.path}, read ${s.read_id ?? "none"}, cites ${plural(s.cited_item_ids.length, "item")}, ${s.generated ? `written by ${s.model ?? "a model"}` : "no model"}, ${s.review_by === "agent" ? `released by ${s.on_behalf_of}'s agent under delegated authority, not reviewed` : s.owner_reviewed ? "reviewed" : "not reviewed"} by ${s.on_behalf_of}`;
}

/**
 * The answer to `question` as a screen lays it out, from the route's answer
 * and card TW15's functions. Throws when the label is missing or is not this
 * answer's (twinAnswerOf): a screen shows no twin's answer without its own
 * label. Prose is shown only when it is bound to this answer as its label
 * is, on the path `answer`.
 */
export function twinAskView(
  response: TwinAskResponse,
  labelling: TwinLabelling,
  question: string,
): TwinAskView {
  const e = response.evidence;
  const labelled = twinAnswerOf(response, labelling);
  const label = labelled.label ?? "";
  const name = labelling.name(e.person);
  const trusts = new Map(labelled.citations.map((c) => [c.item_id, c.trust ?? ""]));
  const evidence = e.outcome === "evidence";
  const rows = (evidence ? e.items : []).map((i): TwinAskRow => {
    const trust = trusts.get(i.item_id) ?? "";
    return {
      itemId: i.item_id,
      version: i.version,
      rank: i.rank,
      scope: i.scope,
      class: i.class,
      kind: i.kind,
      standing: i.standing,
      trust,
      trustWords: (labelling.trustWords[trust] ?? "").replaceAll("{name}", name),
      fact: i.fact === null ? null : `${i.fact.facet} / ${i.fact.key}`,
      content: contentOf(i),
      validity: validityOf(i),
      admitted: admittedOf(i.grant, i.scope, e.person),
      policy_id: i.policy_id,
    };
  });
  const prose = evidence ? twinProseOf(response) : undefined;
  const shownProse =
    prose !== undefined &&
    prose.label !== null &&
    prose.label !== "" &&
    bindingProblem(prose, e, "answer") === null
      ? {
          label: prose.label,
          body: prose.body,
          cited: [...prose.stamp.cited_item_ids],
          model: prose.stamp.model,
          parts: proseParts(prose.body, rows),
        }
      : null;
  return {
    outcome: evidence ? "evidence" : "refused",
    person: e.person,
    asker: e.asker,
    readId: e.read_id,
    label,
    heading: `${e.person}'s twin, asked as ${e.asker}: ${evidence ? `${plural(rows.length, "item")} of evidence` : "refused"}`,
    disclosure: evidence ? e.disclosure : null,
    rows,
    refusal: evidence ? null : (e.refusal ?? labelled.body),
    stamp: stampLine(labelled.stamp),
    prose: shownProse,
    askPerson: evidence ? null : { person: e.person, question },
  };
}
