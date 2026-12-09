// The owner's record of what was told to whom, as every surface shows it
// (card TW14; ADR 0063, decision 10): `engram twin disclosures`'s lines and
// the inspector's lanes, one per reader, from POST /twin/disclosures's
// answer. Pure: it arranges and words what the plane decided the owner may
// see, and decides nothing (AGENTS.md rule 1). How a reader was verified is
// worded by card TW4's badge (attestationBadge), as the timeline words it.
import type { DisclosedItem, DisclosureEntry, DisclosureRecord } from "@engram/sdk";
import { type AttestationBadge, actChain, attestationBadge } from "./view.ts";

/** What the record holds and what it never holds, in the words every surface shows. */
export const DISCLOSURE_NOTE =
  "Each read by someone else that returned your items through a grant you gave, each ask of your twin, and each answer your twin gave, with who, how they were verified, when, what they were told and under which grant. Reads by members of a scope you share are not shown, and no reader's question is ever recorded.";

/**
 * What an empty record says: what it does not hold, never that nobody read
 * anything, since a member's read of a shared scope is not listed (review F2).
 */
export const DISCLOSURE_EMPTY =
  "No one read your items through a grant or asked your twin. Reads by members of a shared scope are not listed.";

/** The inspector's page for the record. */
export const DISCLOSURES_HASH = "#/told";

/**
 * How the reader of `entry` was verified, as card TW4's badge words it; never
 * by which credential. A token's act claim (card TW34) is told in the badge's
 * sentence, as the timeline tells it.
 */
export function disclosureBadge(entry: DisclosureEntry): AttestationBadge {
  const badge = attestationBadge({
    ...entry.verified,
    act: entry.verified.act ?? null,
    seq: 0,
    event_id: entry.read_id,
    requester: entry.verified.status === "attested" ? entry.reader : null,
    own: false,
    issuer: null,
    subject: null,
  });
  return badge as AttestationBadge;
}

/** An item's content in one short line. */
export function toldText(content: DisclosedItem["content"], max = 96): string {
  const text = (typeof content === "string" ? content : JSON.stringify(content))
    .replace(/\s+/g, " ")
    .trim();
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** Whether the grant that admitted an item holds now, in words. */
export function grantNowText(item: DisclosedItem): string {
  switch (item.grant_now) {
    case "held":
      return "still shared";
    case "ended":
      return "grant ended since";
    case "removed":
      return "grant removed since";
    default:
      return "";
  }
}

/** What admitted an item: the grant (to whom, until when) or the reader's membership of its scope. */
export function admittedText(item: DisclosedItem): string {
  // Membership admits with no grant; the field is drawn, never branched on
  // (the TUI's no-policy rule, packages/cli/test/tui/no-policy.test.ts).
  const g = item.grant;
  if (g === null) return `by ${item.admitted_by} of ${item.scope}`;
  return `by your grant to ${g.to}${g.expires === undefined ? "" : ` until ${g.expires}`}`;
}

/**
 * Who read or asked, in words: the reader, or, when the reader's token named
 * an acting agent (card TW34, its issuer's claim), that agent for the reader
 * ("agent:claude-code/sam, for person:sam"), so the owner sees whose agent it
 * was. A claim the view cannot draw safely names no agent (view.ts actChain).
 */
export function readerText(entry: DisclosureEntry): string {
  const chain = entry.verified.status === "attested" ? actChain(entry.verified.act ?? null) : null;
  return chain === null ? entry.reader : `${chain[0]}, for ${entry.reader},`;
}

/** One entry's headline: who did what, and how much of yours it was given. */
export function entryHeadline(entry: DisclosureEntry): string {
  const n = entry.items.length;
  const items = `${n} of your items`;
  const who = readerText(entry);
  if (entry.kind === "ask")
    return entry.outcome === "refused"
      ? `${who} asked your twin and was refused`
      : `${who} asked your twin and was given ${items}`;
  if (entry.kind === "answer")
    return entry.outcome === "refused"
      ? `your twin answered ${entry.reader} with its one refusal`
      : `your twin answered ${entry.reader} in prose, citing ${items}`;
  return `${who} read ${items}`;
}

/** One reader's lane: everything the record says that reader was told, the latest first. */
export interface DisclosureLane {
  reader: string;
  /** The reader's entries, the latest first. */
  entries: DisclosureEntry[];
  /** Each of the owner's items the reader was given, once, with the latest time and the latest way. */
  told: { item: DisclosedItem; at: string; times: number }[];
  reads: number;
  asks: number;
  refused: number;
  /** Card TW17: how many answers your twin gave this reader. */
  answers: number;
  first: string;
  last: string;
  /** The badge words of every way the reader was verified, once each. */
  verified: string[];
  /** Whether a grant the reader was told under still holds. */
  stillShared: boolean;
  /** Whom each grant the reader was told under names, once each (`person:sam`, or a pattern such as `person:*`). */
  grants: string[];
}

/** The record as lanes, one per reader, the most recent reader first (ties by id). */
export function disclosureLanes(record: Pick<DisclosureRecord, "entries">): DisclosureLane[] {
  const by = new Map<string, DisclosureEntry[]>();
  for (const e of record.entries) by.set(e.reader, [...(by.get(e.reader) ?? []), e]);
  const lanes = [...by].map(([reader, entries]): DisclosureLane => {
    const latest = [...entries].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
    const told = new Map<string, { item: DisclosedItem; at: string; times: number }>();
    for (const e of [...latest].reverse())
      for (const item of e.items) {
        const was = told.get(item.item_id);
        told.set(item.item_id, { item, at: e.at, times: (was?.times ?? 0) + 1 });
      }
    const asks = entries.filter((e) => e.kind === "ask");
    return {
      reader,
      entries: latest,
      told: [...told.values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)),
      reads: entries.filter((e) => e.kind === "read").length,
      asks: asks.length,
      refused: asks.filter((e) => e.outcome === "refused").length,
      answers: entries.filter((e) => e.kind === "answer").length,
      first: latest.at(-1)?.at ?? "",
      last: latest[0]?.at ?? "",
      verified: [...new Set(entries.map((e) => disclosureBadge(e).label))],
      stillShared: [...told.values()].some((t) => t.item.grant_now === "held"),
      grants: [
        ...new Set(
          [...told.values()].flatMap((t) => (t.item.grant === null ? [] : [t.item.grant.to])),
        ),
      ],
    };
  });
  return lanes.sort((a, b) =>
    a.last < b.last ? 1 : a.last > b.last ? -1 : a.reader < b.reader ? -1 : 1,
  );
}

/** The mark core's citation check begins an uncited sentence with (card TW15's INFERENCE_MARK). */
export const INFERENCE_WORDS = "[inference]";

/** One run of a twin's answer: its words, and whether it is a sentence no evidence item supports. */
export interface SaidPart {
  text: string;
  inference: boolean;
}

/**
 * A twin's answer as runs to draw (card TW17's review): each line's
 * sentences, a sentence that begins with the inference mark flagged so a
 * surface can highlight it, the newlines kept as runs of their own.
 */
export function inferenceParts(text: string): SaidPart[] {
  const out: SaidPart[] = [];
  text.split("\n").forEach((line, i) => {
    if (i > 0) out.push({ text: "\n", inference: false });
    const sentences = line.split(/(?<=[.!?])\s+/);
    sentences.forEach((s, j) => {
      const part = j < sentences.length - 1 ? `${s} ` : s;
      if (part === "") return;
      out.push({ text: part, inference: s.startsWith(INFERENCE_WORDS) });
    });
  });
  return out;
}

/**
 * What a twin's answer said (card TW17), its lines indented under its entry:
 * plain text, its AI label first, each control character dropped. A surface
 * that renders it as HTML escapes it (React's text nodes do), as card TW15's
 * rendering is plain text, not markup.
 */
export function answerLines(entry: DisclosureEntry, indent = "    "): string[] {
  if (entry.answer === undefined) return [];
  const head = `${indent}said (${entry.answer.path === "answer" ? `prose by ${entry.answer.model ?? "a model"}` : "the one refusal"}; record ${entry.answer.item_id}):`;
  const body = entry.answer.text
    .replace(/[\p{Cc}\u2028\u2029]/gu, (c) => (c === "\n" ? "\n" : " "))
    .split("\n")
    .map((l) => `${indent}  ${l}`.trimEnd());
  // Card TW17's review: the evidence beside the answer is its entry's items; an inference is named.
  const legend = entry.answer.text.includes(INFERENCE_WORDS)
    ? [`${indent}  (${INFERENCE_WORDS} marks a sentence no item of the evidence supports)`]
    : [];
  return [head, ...body, ...legend];
}

/** The record as the CLI prints it: its line, the note, then each entry with its items. */
export function disclosureLines(record: DisclosureRecord): string[] {
  if (!record.answered) return [record.reason];
  const entries = record.entries.flatMap((e) => [
    `  ${e.at}  ${entryHeadline(e)} (${disclosureBadge(e).label}; ${e.kind} ${e.read_id})`,
    ...answerLines(e),
    ...e.items.map(
      (i) =>
        `    ${i.item_id} v${i.version} ${i.scope} ${i.class}, ${admittedText(i)}${i.grant_now === null ? "" : `, ${grantNowText(i)}`}: ${toldText(i.content)}`,
    ),
  ]);
  return [
    record.reason,
    `  ${DISCLOSURE_NOTE}`,
    ...(record.entries.length === 0 ? [`  ${DISCLOSURE_EMPTY}`] : entries),
  ];
}
