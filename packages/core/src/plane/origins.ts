// How an item's current content came into the plane, read from the log (card
// TW6's review fix pass, ReadWithin.origins; card TW31's review fix pass):
// never from a field of the item, which a record in a store folder can forge
// (its provenance kind, actor or ref), only from the plane's own events. The
// one source of truth for "who made this content, and did the person accept
// it": the twin profile's standings (twin/profile.ts, standingOf) and the
// bundle's portability classes (portable.ts) are both read from it, so a
// profile's `confirmed` is exactly an export's `provided` or `observed`, its
// `guessed` an export's `inferred`, and `adopted` and `external` the same.
//
// For one item and one person (the item's owner unless a caller names the
// exporter), from the item's allowed events in log order:
//
// - The kind: the least trusted of the item's kind and the kind of the first
//   allowed event that carried the words it holds now (the words form,
//   `wordsContentHash`, as Plane.write's content floor reads them, card
//   TW61's review fix pass), so content a model first wrote stays `model`
//   however it was saved again under the same id (a re-save that raised the
//   recorded kind, as before card TW61, cannot lift it), while the person's
//   own words, saved again after her agent's no-op, are hers again; and of
//   the kind a mark an import wrote stands for (below).
// - The first event carrying the content since it last changed says how it
//   came in: an adoption from a store (`adopted`); a promotion that made the
//   id, which keeps the least trusted kind of its source (the first id its
//   lineage names) and, when someone other than the person promoted it,
//   whoever made the source, since a promotion copies content and never
//   writes it; or a write, the person's (`by_owner`) when its actor
//   is the person or the person's import actor `import:<person>`, whose id
//   names whom it imports for.
// - `accepted`: after that, an allowed write or promotion of the same content
//   by the person (or its import actor) that is not an adoption: the person
//   wrote it through the plane, or accepted it.
// - A mark an import wrote (card TW31's review fix pass): a version 2 bundle
//   row whose class was `inferred`, `external` or `adopted` is written with
//   its ref ending `#portability=<class>`, so it classes so again in the
//   workspace that imported it. A mark only ever lowers: `inferred` counts as
//   kind `model`, `external` as kind `external`, `adopted` as adopted with no
//   maker, until the person accepts it. Read from every event carrying the
//   content, so a later save does not wash it out; a forged mark lowers only
//   its own row.
//
// Pure over the events; one indexed lookup per item (events_item), made only
// for the items a narrowed read returned and asked origins for, or that an
// export classes, and one more for a promotion's source.
import { z } from "zod";
import { strictContentHash, wordsContentHash } from "../content-hash.ts";
import type { Db } from "../db/db.ts";
import { eventsByItem } from "../events.ts";
import { itemById } from "../items.ts";
import type { ItemOrigin } from "../plane.ts";
import { leastTrusted } from "../policy/promotion.ts";
import type { MemoryEvent, MemoryItem, Provenance } from "../schema.ts";
import { ADOPTION_PREFIX } from "./commit.ts";
import { confirmationIn } from "./confirm-link.ts";

type Kind = Provenance["kind"];

/** Whether an event is one of adoption's (every adoption reason starts with ADOPTION_PREFIX). */
export const isAdoptionEvent = (e: Pick<MemoryEvent, "reason">) =>
  e.reason.startsWith(ADOPTION_PREFIX);

/** A content's portability class (card TW31; docs/bundle.md "Portability classes"). */
export const PortabilityClass = z.enum(["provided", "observed", "inferred", "external", "adopted"]);
export type PortabilityClass = z.infer<typeof PortabilityClass>;
/** Every class, in the order a count lists them. */
export const PORTABILITY_CLASSES: readonly PortabilityClass[] = PortabilityClass.options;

/** The classes an import marks on the row it writes, each only ever lowering it. */
export type ImportMark = "inferred" | "external" | "adopted";
/** What a ref ends with when an import marked its row's class. */
export const PORTABILITY_MARK = "#portability=";

/** The mark an import wrote into `ref`, if any (see the module comment). */
export function importMark(ref: string): ImportMark | undefined {
  const at = ref.lastIndexOf(PORTABILITY_MARK);
  if (at < 0) return undefined;
  const mark = ref.slice(at + PORTABILITY_MARK.length);
  return mark === "inferred" || mark === "external" || mark === "adopted" ? mark : undefined;
}

/** `ref` with `mark` on it, or as given for a class an import does not mark. */
export function markedRef(ref: string, mark: PortabilityClass | undefined): string {
  return mark === "inferred" || mark === "external" || mark === "adopted"
    ? `${ref}${PORTABILITY_MARK}${mark}`
    : ref;
}

const MARK_KIND: Partial<Record<ImportMark, Kind>> = { inferred: "model", external: "external" };

/** Whether `actor` acts as `person`: the person, or the person's import actor. */
export const actsAs = (person: string, actor: string) =>
  actor === person || actor === `import:${person}`;

/** Where an origin's events and a promotion's source are read from. */
export interface OriginLookup {
  /** The events naming an item's id, in log order. */
  events(id: string): readonly MemoryEvent[];
  /** The projection's item of an id, if any. */
  item(id: string): MemoryItem | undefined;
}

/**
 * The origin of `item`'s current content for `person` (the item's owner
 * unless named), from the log through `lookup` (see the module comment).
 */
export function contentOrigin(
  item: MemoryItem,
  lookup: OriginLookup,
  person: string = item.owner,
  visiting: Set<string> = new Set(),
): ItemOrigin {
  const current = strictContentHash(item.content);
  const words = wordsContentHash(item.content);
  // Card TW61's review fix pass: the kind of the first event that carried
  // these words, whoever saved them since.
  let firstKind: Kind | undefined;
  let firstKindSeq: number | null = null;
  let mark: ImportMark | undefined = importMark(item.provenance.ref);
  let kindSeq: number | null = null;
  let markSeq: number | null = null;
  let first: MemoryEvent | undefined;
  let acceptedSeq: number | null = null;
  let source: ItemOrigin | undefined;
  visiting.add(item.id);
  for (const e of lookup.events(item.id)) {
    if (e.decision !== "allow") continue;
    const carried = e.item ?? undefined;
    if (carried === undefined) continue;
    if (firstKind === undefined && wordsContentHash(carried.content) === words) {
      firstKind = carried.provenance.kind;
      firstKindSeq = e.seq;
    }
    if (strictContentHash(carried.content) !== current) {
      first = undefined;
      acceptedSeq = null;
      source = undefined;
      continue;
    }
    // Every save of this content: any mark on it.
    if (importMark(carried.provenance.ref) !== undefined) markSeq ??= e.seq;
    mark = lowerMark(mark, importMark(carried.provenance.ref));
    if (first === undefined) {
      first = e;
      // A promotion that made the id copies its source: the source's kinds
      // count whoever promoted, and its maker when someone else did.
      if (
        e.op === "promote" &&
        !isAdoptionEvent(e) &&
        carried.lineage[0] !== undefined &&
        !visiting.has(carried.lineage[0])
      ) {
        const from = lookup.item(carried.lineage[0]);
        source = from === undefined ? undefined : contentOrigin(from, lookup, person, visiting);
      }
      continue;
    }
    if (!isAdoptionEvent(e) && actsAs(person, e.actor) && (e.op === "write" || e.op === "promote"))
      acceptedSeq ??= e.seq;
  }
  visiting.delete(item.id);
  const adoptedHere = first !== undefined && isAdoptionEvent(first);
  const promoted = first !== undefined && first.op === "promote" && !actsAs(person, first.actor);
  const markKind = mark === undefined ? undefined : MARK_KIND[mark];
  const kinds: Kind[] = [item.provenance.kind, ...(firstKind === undefined ? [] : [firstKind])];
  if (leastTrusted(kinds) !== item.provenance.kind) kindSeq = firstKindSeq;
  const kind = leastTrusted([
    ...kinds,
    ...(markKind === undefined ? [] : [markKind]),
    ...(source?.kind === undefined ? [] : [source.kind]),
  ]);
  // A kind lowered by the mark or the source is dated by the mark's event, or none.
  if (leastTrusted(kinds) !== kind) kindSeq = markSeq;
  const adopted = mark === "adopted" || adoptedHere || (promoted && source?.adopted === true);
  const byOwner =
    first !== undefined &&
    mark !== "adopted" &&
    !adoptedHere &&
    (promoted
      ? source !== undefined && (source.by_owner || source.accepted)
      : actsAs(person, first.actor));
  // Card TW8: the guess this content's first write states as its person's
  // own, when that write was a confirmation (the ref and the reason only
  // Plane.confirm writes; a ref alone is none, its review's finding 2).
  const link = first === undefined ? undefined : confirmationIn(first);
  return {
    adopted,
    by_owner: byOwner,
    accepted: acceptedSeq !== null,
    kind,
    ...(link === undefined || link.person !== item.owner ? {} : { confirms: link.proposal_id }),
    basis: {
      first_seq: first?.seq ?? null,
      by:
        first === undefined
          ? "unknown"
          : adoptedHere
            ? "adoption"
            : promoted
              ? "promotion"
              : first.actor === person
                ? "person"
                : actsAs(person, first.actor)
                  ? "import"
                  : "other",
      kind_seq: kindSeq,
      accepted_seq: acceptedSeq,
      mark: mark ?? null,
    },
  };
}

/** The lower of two marks: external below inferred below adopted. */
function lowerMark(a: ImportMark | undefined, b: ImportMark | undefined): ImportMark | undefined {
  const rank = (m: ImportMark | undefined) =>
    m === "external" ? 3 : m === "inferred" ? 2 : m === "adopted" ? 1 : 0;
  return rank(b) > rank(a) ? b : a;
}

/**
 * The origin of `item`'s current content from its own events in log order
 * (card TW6's form): with no lookup for a promotion's source, a promotion by
 * anyone but the owner is not the owner's. `contentOrigin` is the full form.
 */
export function originOf(item: MemoryItem, events: readonly MemoryEvent[]): ItemOrigin {
  return contentOrigin(item, {
    events: (id) => (id === item.id ? events : []),
    item: () => undefined,
  });
}

/** The origin of each item, by id, from the log `db`, each for its owner. */
export function itemOrigins(db: Db, items: readonly MemoryItem[]): Record<string, ItemOrigin> {
  const lookup: OriginLookup = {
    events: (id) => eventsByItem(db, id),
    item: (id) => itemById(db, id),
  };
  return Object.fromEntries(items.map((i) => [i.id, contentOrigin(i, lookup)]));
}

/**
 * Who made content, as a class needs it: `person` (made by the person, or
 * accepted by the person since), `adopted` (adoption found it, or an import
 * marked it so, and the person never took it up), `other` (anyone else, or
 * nothing the log can name).
 */
export type ContentMaker = "person" | "adopted" | "other";

/** The maker an origin records (see ContentMaker); no origin is `other`. */
export function makerOf(origin: ItemOrigin | undefined): ContentMaker {
  if (origin === undefined) return "other";
  if (origin.accepted || origin.by_owner) return "person";
  if (origin.adopted) return "adopted";
  return "other";
}

/**
 * A content's portability class from a provenance kind and its maker. Pure:
 * the mapping for every kind. `model` and `compaction` are inferred and
 * `external` external whoever made them; any other kind is adopted when
 * adoption found it and the person never took it up, the person's own
 * (`provided` for `user` and `import`, `observed` for `document` and
 * `tool`) when the person made or accepted it, and another principal's
 * words, `external`, otherwise.
 */
export function portabilityClass(kind: Kind, maker: ContentMaker): PortabilityClass {
  if (kind === "model" || kind === "compaction") return "inferred";
  if (kind === "external") return "external";
  if (maker === "adopted") return "adopted";
  if (maker === "other") return "external";
  return kind === "document" || kind === "tool" ? "observed" : "provided";
}

/**
 * The class of content of kind `kind` with origin `origin`: the least
 * trusted of the kind and the origin's recorded kind, with the origin's
 * maker. Card TW6's standingOf is this, renamed.
 */
export function classOf(kind: Kind, origin: ItemOrigin | undefined): PortabilityClass {
  const least = origin?.kind === undefined ? kind : leastTrusted([kind, origin.kind]);
  return portabilityClass(least, makerOf(origin));
}

/**
 * Why content has its class, in words and without content: the kind the
 * class rests on, how the log says the content came in, and the sequence
 * numbers of the events that say so (see the module comment).
 */
export function classReason(kind: Kind, origin: ItemOrigin | undefined, person: string): string {
  const c = classOf(kind, origin);
  const least = origin?.kind === undefined ? kind : leastTrusted([kind, origin.kind]);
  const b = origin?.basis;
  const at = (seq: number | null | undefined) =>
    seq === null || seq === undefined ? "" : ` at seq ${seq}`;
  const how =
    b === undefined || b.by === "unknown"
      ? "no allowed event in the log carries this content"
      : b.by === "adoption"
        ? `found in a store by adoption${at(b.first_seq)}`
        : b.by === "promotion"
          ? `promoted${at(b.first_seq)} from content ${origin?.by_owner ? `${person} made` : origin?.adopted ? "adoption found" : "another principal made"}`
          : b.by === "person"
            ? `written through the plane by ${person}${at(b.first_seq)}`
            : b.by === "import"
              ? `imported by import:${person}${at(b.first_seq)}`
              : `written by another principal${at(b.first_seq)}`;
  const accepted =
    b?.accepted_seq === null || b?.accepted_seq === undefined
      ? ""
      : `; taken up by ${person}${at(b.accepted_seq)}`;
  const marked = b?.mark ? `; marked ${b.mark} by the import that wrote it` : "";
  const lowered =
    least !== kind ? `; kind ${least} recorded for the same content${at(b?.kind_seq)}` : "";
  return `${c}: kind ${kind}${lowered}; ${how}${accepted}${marked}`;
}
