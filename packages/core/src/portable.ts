// What a memory bundle holds (card E9.8, docs/bundle.md): the items an actor
// may take out of the plane, each with the decision events that shaped it. A
// pure rule over the actor, the policy, the projection and the log, decided
// here so no surface picks the rows by hand (AGENTS.md rule 1).
//
// Which items: those in a scope the read matrix lets the actor read
// (`readableScope`: a member of it, at a level its own level may read), and
// either in the actor's own person scope (the scope whose id is the actor's
// id, whoever wrote each item there) or owned by the actor (`item.owner`) in
// another scope it reads. So a person takes out everything in their person
// scope and their own items in the role, team and org scopes they belong to,
// never another member's item in a shared scope. Every status is included: a
// retired version is the history a later version's lineage names, and the
// bundle carries the item's status as data (an import never trusts it,
// docs/bundle.md).
//
// Which events: every event naming the item's id that the actor may see
// (`eventVisibleTo`, visible.ts), in log order, each without its `item`
// state: the row carries the item as it stands, and an earlier state may
// hold content a later version took out.
//
// What an import makes of a row (decision item 55; review finding E9.8-1;
// card TW1): one write by the dedicated import actor `import:<importer>`,
// whose source is the least trusted of the kind the row claims, `import`,
// and the importer's own source, as adoption records a record it did not
// write (`adoptedItem`, plane/write.ts, card RV4). A row may claim `user`
// and is recorded `import`; a model, compaction or external row keeps its
// kind; and a row an agent imports (an importer of source `model`) is the
// agent's own content, `model`, whatever it claims. So the gate's rules for
// that kind (source rules, source isolation, no grants, no restating retired
// content) hold for it as for a direct write. The status is candidate, or
// retired for a retired row, never more; grants are dropped; the id is new
// and the version 1.
//
// Portability classes (card TW31, ADR 0063 decision 4, docs/bundle.md
// "Portability classes"): each row carries the class of its item, computed
// at export from what the plane recorded and never stored (no schema
// change), so a bundle never states its own class to an import, which
// ignores it. The class follows the provenance kind, and, for the kinds a
// person's own statement or an observation carries, who made the item's
// current content as the log records it (`contentMaker`):
//
// - `inferred`: a model's or a compaction's output (`model`, `compaction`),
//   whoever wrote it. Under card TW1 an agent's import is `model` content,
//   so its rows are inferred.
// - `external`: words another person wrote (`external`), and a `user` or
//   `import` statement whose content another principal made: it is that
//   principal's statement, not the person's (GDPR Article 20(4)).
// - `adopted`: content that came in by adoption from a store folder and that
//   the person never wrote through the plane or accepted (TW6's standing of
//   the same name): the plane cannot tell who wrote a record it found, and
//   adoption records the store's owner as its actor, so the kind alone
//   (`import`, adoption's cap) would call it provided.
// - `provided`: `user` and `import` content the person made: written by the
//   person, or by the person's import actor `import:<person>`, or adopted and
//   then written anew or accepted by the person.
// - `observed`: `document` and `tool` content, what a source or a tool
//   recorded of the person's work, which the guidance on Article 20 counts
//   with the provided (`docs/research/twin/04-products-and-governance.md`).
//
// A portable bundle (`--portable`) keeps the provided and observed rows and
// leaves out the inferred, external and adopted ones; the subject access
// export keeps every class. The mapping is a judgement, not the law's text.
import { z } from "zod";
import type { Actor } from "./actor.ts";
import { contentHash, strictContentHash } from "./content-hash.ts";
import type { Db } from "./db/db.ts";
import { allEvents, currentItems } from "./events.ts";
import { ADOPTION_PREFIX } from "./plane/commit.ts";
import { accessTime } from "./plane/read.ts";
import { grantMatches, readableScope, scopeLevel } from "./policy/evaluate.ts";
import { leastTrusted } from "./policy/promotion.ts";
import {
  type MemoryEvent,
  type MemoryItem,
  type Policy,
  type Provenance,
  ProvenanceKind,
} from "./schema.ts";
import { type EventView, eventVisibleTo, idShownTo } from "./visible.ts";

/**
 * The bundle format's name and version (docs/bundle.md). Version 2 (card
 * TW31) adds each row's portability class and the header's counts; an
 * importer reads versions 1 and 2 and refuses any other.
 */
export const BUNDLE_FORMAT = "engram-bundle";
export const BUNDLE_VERSION = 2;
/** The bundle versions an importer reads. */
export const BUNDLE_VERSIONS_READ: readonly number[] = [1, 2];

/** A row's portability class (card TW31; see the module comment). */
export const PortabilityClass = z.enum(["provided", "observed", "inferred", "external", "adopted"]);
export type PortabilityClass = z.infer<typeof PortabilityClass>;
/** Every class, in the order a count lists them. */
export const PORTABILITY_CLASSES: readonly PortabilityClass[] = PortabilityClass.options;
/** How many rows of each class, every class named. */
export type ClassCounts = Record<PortabilityClass, number>;

/** Whether a class is kept by a portable bundle: the provided and the observed. */
export function isPortable(c: PortabilityClass): boolean {
  return c === "provided" || c === "observed";
}

/**
 * Who made an item's current content, as the log records it: `person`, the
 * exporter (or its import actor, or the exporter accepting it); `adopted`,
 * adoption from a store, never taken up by the person; `other`, any other
 * principal, or nothing the log can name.
 */
export type ContentMaker = "person" | "adopted" | "other";

/**
 * An item's portability class from its provenance kind and the maker of its
 * content (see the module comment). Pure: the mapping for every kind.
 */
export function portabilityClass(kind: Kind, maker: ContentMaker): PortabilityClass {
  if (kind === "model" || kind === "compaction") return "inferred";
  if (kind === "external") return "external";
  if (maker === "adopted") return "adopted";
  if (kind === "document" || kind === "tool") return "observed";
  return maker === "person" ? "provided" : "external";
}

const isAdoption = (e: Pick<MemoryEvent, "reason">) => e.reason.startsWith(ADOPTION_PREFIX);

/** Whether `actor` acts as `person`: the person, or the person's import actor. */
const actsAs = (person: string, actor: string) => actor === person || actor === `import:${person}`;

/**
 * The maker of each item's current content, as `person` is the exporter, from
 * the log's allowed events (see the module comment). Reading an item's
 * events in log order, the first allowed event that carries the content the
 * item holds now made it, since the content last changed:
 *
 * - an adoption (its reason starts ADOPTION_PREFIX): `adopted`, whatever
 *   actor adoption recorded (the store's owner, whoever read);
 * - a promotion that made the id (a new version in another scope or class):
 *   the person when the person promoted it, else the maker of its source
 *   (the first id its lineage names), so a reviewer's promotion does not
 *   change whose statement it is;
 * - anything else: the person when its actor acts as the person, else
 *   `other`.
 *
 * An adopted item becomes the person's by a later allowed write or
 * promotion of the same content by the person that is not an adoption: the
 * person wrote it through the plane, or accepted it. Unknown is `other`.
 */
export function contentMakers(
  person: string,
  items: readonly MemoryItem[],
  events: readonly MemoryEvent[],
): (item: MemoryItem) => ContentMaker {
  const byId = new Map(items.map((i) => [i.id, i]));
  const eventsOf = new Map<string, MemoryEvent[]>();
  for (const e of events) {
    if (e.decision !== "allow" || e.item_id === null) continue;
    const list = eventsOf.get(e.item_id) ?? [];
    list.push(e);
    eventsOf.set(e.item_id, list);
  }
  const known = new Map<string, ContentMaker>();
  const makerOf = (item: MemoryItem, visiting: Set<string>): ContentMaker => {
    const held = known.get(item.id);
    if (held !== undefined) return held;
    if (visiting.has(item.id)) return "other";
    visiting.add(item.id);
    const current = strictContentHash(item.content);
    let maker: ContentMaker | undefined;
    for (const e of eventsOf.get(item.id) ?? []) {
      const carried = e.item ?? undefined;
      if (carried !== undefined && strictContentHash(carried.content) !== current) {
        maker = undefined;
        continue;
      }
      if (maker === undefined) {
        if (carried === undefined) continue;
        if (isAdoption(e)) maker = "adopted";
        else if (e.op === "promote" && !actsAs(person, e.actor)) {
          const source =
            carried.lineage[0] === undefined ? undefined : byId.get(carried.lineage[0]);
          maker = source === undefined ? "other" : makerOf(source, visiting);
        } else maker = actsAs(person, e.actor) ? "person" : "other";
        continue;
      }
      if (
        maker === "adopted" &&
        !isAdoption(e) &&
        actsAs(person, e.actor) &&
        (e.op === "write" || e.op === "promote")
      )
        maker = "person";
    }
    visiting.delete(item.id);
    const out = maker ?? "other";
    known.set(item.id, out);
    return out;
  };
  return (item) => makerOf(item, new Set());
}

/** A classifier of items for `person`'s export over the projection and the log. */
export function portabilityOf(
  person: string,
  items: readonly MemoryItem[],
  events: readonly MemoryEvent[],
): (item: MemoryItem) => PortabilityClass {
  const maker = contentMakers(person, items, events);
  return (item) => portabilityClass(item.provenance.kind, maker(item));
}

/** The rows of each class, every class named, in PORTABILITY_CLASSES order. */
export function classCounts(rows: readonly Pick<BundleRow, "portability">[]): ClassCounts {
  const out = Object.fromEntries(PORTABILITY_CLASSES.map((c) => [c, 0])) as ClassCounts;
  for (const r of rows) out[r.portability] += 1;
  return out;
}

/**
 * One row of a bundle: an item, the decision events on it without their item
 * state, and its portability class (version 2, card TW31).
 */
export interface BundleRow {
  item: MemoryItem;
  events: Omit<MemoryEvent, "item">[];
  portability: PortabilityClass;
}

/**
 * A row as an import reads it: version 1 rows carry no class, and an import
 * never reads one (card TW31).
 */
export type ImportRow = Pick<BundleRow, "item"> & Partial<Omit<BundleRow, "item">>;

/** What a bundle's rows choose: with `portable`, the provided and observed rows only. */
export interface BundleOptions {
  portable?: boolean;
}

/** Whether `item` belongs in `actor`'s bundle under `policy` (see the module comment). */
export function exportable(policy: Policy, actor: Actor, item: MemoryItem): boolean {
  if (!readableScope(policy, actor, item.scope)) return false;
  return item.scope === actor.id || item.owner === actor.id;
}

/**
 * The rows of `actor`'s bundle, ordered by item id (a UUIDv7, ADR 0003: the
 * order the plane minted them in, unless a caller chose an id), each with
 * its visible events in the order given (the log's seq order).
 */
export function bundleRows(
  policy: Policy,
  actor: Actor,
  items: readonly MemoryItem[],
  events: readonly MemoryEvent[],
  options: BundleOptions = {},
): BundleRow[] {
  const classOf = portabilityOf(actor.id, items, events);
  const chosen = items
    .filter((item) => exportable(policy, actor, item))
    .filter((item) => !options.portable || isPortable(classOf(item)))
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const byItem = new Map<string, Omit<MemoryEvent, "item">[]>(chosen.map((i) => [i.id, []]));
  for (const event of events) {
    const list = event.item_id === null ? undefined : byItem.get(event.item_id);
    if (list === undefined || !eventVisibleTo(actor, event, policy)) continue;
    const { item: _state, ...rest } = event;
    list.push(rest);
  }
  return chosen.map((item) => ({
    item,
    events: byItem.get(item.id) ?? [],
    portability: classOf(item),
  }));
}

type Kind = Provenance["kind"];

/**
 * The dedicated import actor (decision item 55): `import:<importer>`, at the
 * importer's level, a member of exactly the importer's scopes, with `source`
 * (the kind the plane records, importedWrite's choice). Its id names who it
 * imports for, so the log tells every imported row from the importer's own
 * writes, and the importer, who owns the rows, cannot approve their
 * promotion (ADR 0026: the owner never approves).
 */
export function importActor(importer: Actor, source: Kind): Actor {
  return {
    id: `import:${importer.id}`,
    level: importer.level,
    memberships: [...importer.memberships],
    source,
  };
}

/** What an imported row says of itself: a bundle row's item, or a pasted memory. */
export interface ImportSource {
  class: MemoryItem["class"];
  content: MemoryItem["content"];
  confidence: number;
  valid_from: string;
  valid_to: string | null;
  ttl: number | null;
  status: MemoryItem["status"];
  /** The provenance the row claims; only its kind and model are read. */
  provenance: Pick<Provenance, "kind" | "model">;
  /** Where the row came from, recorded as the provenance ref. */
  ref: string;
}

/**
 * A bundle row as an import source (see the module comment). Its class, if
 * any, is never read: the plane classes the imported item from what it
 * records (card TW31).
 */
export function bundleSource(row: ImportRow): ImportSource {
  const { item } = row;
  return {
    class: item.class,
    content: item.content,
    confidence: item.confidence,
    valid_from: item.valid_from,
    valid_to: item.valid_to,
    ttl: item.ttl,
    status: item.status,
    provenance: item.provenance,
    ref: `engram-bundle:${item.id}`,
  };
}

const RECORDS_MODEL: ReadonlySet<Kind> = new Set(["model", "compaction"]);

/** An importer: an actor that names its source, which the import keeps (card TW1). */
export type Importer = Actor & { source: Kind };

/**
 * The kind an import records for a row that claims `claimed`, imported by
 * an importer of source `importer`: never more trusted than `import`, nor
 * than the importer's own source (card TW1), so an agent's import is the
 * agent's content. An importer that names no source fails closed: it counts
 * as `model` (review of card TW1), so a surface that forgets its source can
 * never import above an agent's content.
 */
export function importKind(claimed: Kind, importer: Kind | undefined): Kind {
  return leastTrusted([claimed, "import", importer ?? "model"]);
}

/** The ceiling a row sets for itself: the least trusted of its claim and `import`. */
const rowCeiling = (claimed: Kind): Kind => leastTrusted([claimed, "import"]);

/** The principal an import actor acts for: its id without the `import:` prefix. */
export function importerOf(actor: Actor): string {
  return actor.id.startsWith("import:") ? actor.id.slice("import:".length) : actor.id;
}

/**
 * A served write by an `import`-sourced actor, mapped as an imported row
 * (the lead's decisions of 2026-11-22 on card E9.8, findings E9.8-8 and the
 * one before it). A credential's source replaces the one a client sends
 * (ADR 0042), so the route cannot rely on the client to cap anything; this
 * applies the whole mapping instead:
 *
 * - the actor's source, so the kind the plane records, is the least trusted
 *   of the kind the item claims, the kind the plane holds for its id when it
 *   holds one (`held`), and `import`, as adoption's `adoptedItem` (card
 *   RV4): a rewrite never raises an agent's `model` item to `import`;
 * - status candidate, or retired for a retired row;
 * - no grants;
 * - owner the importer (`importerOf`).
 *
 * Any other actor, and a body that is not an object (the plane's schema
 * rule denies it), are returned unchanged. Plane.write, adoption and the
 * oracle are untouched; the item is still judged whole by the gate.
 */
export function servedImport(
  actor: Actor,
  item: unknown,
  held: (id: string) => MemoryItem | undefined,
): { actor: Actor; item: unknown } {
  if (actor.source !== "import") return { actor, item };
  if (typeof item !== "object" || item === null || Array.isArray(item)) return { actor, item };
  const record = item as Record<string, unknown>;
  const provenance = record.provenance;
  const claimed = ProvenanceKind.safeParse(
    typeof provenance === "object" && provenance !== null
      ? (provenance as { kind?: unknown }).kind
      : undefined,
  );
  const known = typeof record.id === "string" ? held(record.id) : undefined;
  const kind = leastTrusted([
    ...(claimed.success ? [claimed.data] : []),
    ...(known ? [known.provenance.kind] : []),
    "import",
  ]);
  return {
    actor: { ...actor, source: kind },
    item: {
      ...record,
      owner: importerOf(actor),
      status: record.status === "retired" ? "retired" : "candidate",
      grants: [],
    },
  };
}

/**
 * The write an import makes of one row, and the actor that makes it (see
 * the module comment): the actor's source, so the kind the plane records,
 * the least trusted of the row's claim, `import` and the importer's source
 * (card TW1); the item claims the row's own ceiling (its claim and
 * `import`), so the plane's reason can say when the importer's source set
 * the kind; owner the importer, status candidate (retired for a retired
 * row), no grants, version 1, the id, scope and mapped lineage given.
 */
export function importedWrite(
  importer: Importer,
  row: ImportRow | ImportSource,
  at: { id: string; scope: string; lineage: string[] },
): { actor: Actor; item: MemoryItem } {
  const source = "item" in row ? bundleSource(row) : row;
  const claimed = rowCeiling(source.provenance.kind);
  const kind = importKind(source.provenance.kind, importer.source);
  const actor = importActor(importer, kind);
  const model = RECORDS_MODEL.has(kind) ? source.provenance.model : undefined;
  const item = {
    id: at.id,
    class: source.class,
    scope: at.scope,
    owner: importer.id,
    content: source.content,
    provenance: {
      kind: claimed,
      ref: source.ref,
      hash: contentHash(source.content),
      actor: actor.id,
      ...(model === undefined ? {} : { model }),
    },
    confidence: source.confidence,
    valid_from: source.valid_from,
    valid_to: source.valid_to,
    ttl: source.ttl,
    grants: [],
    version: 1,
    lineage: at.lineage,
    status: source.status === "retired" ? "retired" : "candidate",
    store_ref: null,
    schema_version: 1,
  } as MemoryItem;
  return { actor, item };
}

/**
 * The order an import writes rows in: as given, except that a row comes
 * after every row its lineage names, so a pointer to a row in the bundle
 * always finds that row's new id. A lineage cycle, which no plane writes, is
 * broken at the row met first.
 */
export function importOrder<T extends { from: string; lineage: readonly string[] }>(
  rows: readonly T[],
): T[] {
  const byId = new Map(rows.map((r) => [r.from, r]));
  const placed = new Set<string>();
  const visiting = new Set<string>();
  const out: T[] = [];
  const place = (row: T) => {
    if (placed.has(row.from) || visiting.has(row.from)) return;
    visiting.add(row.from);
    for (const id of row.lineage) {
      const ancestor = byId.get(id);
      if (ancestor !== undefined) place(ancestor);
    }
    visiting.delete(row.from);
    placed.add(row.from);
    out.push(row);
  };
  for (const row of rows) place(row);
  return out;
}

/**
 * A lineage mapped onto the ids an import minted so far: a pointer to a row
 * already imported takes its new id; any other (a version the bundle does
 * not hold, a row the gate denied) is dropped and counted, so no imported
 * item names an id the workspace does not hold.
 */
export function mapLineage(
  lineage: readonly string[],
  ids: ReadonlyMap<string, string>,
): { lineage: string[]; dropped: number } {
  const kept = lineage.flatMap((id) => {
    const to = ids.get(id);
    return to === undefined ? [] : [to];
  });
  return { lineage: kept, dropped: lineage.length - kept.length };
}

// The subject access export (card E9.16): a person's own bundle, as above,
// and a closure report of the items derived from it in other scopes. It
// gives evidence a controller can use for GDPR Articles 15 and 20; it is not
// a certification that a request was answered in full (docs/compliance/).
//
// Who: the subject is a person principal (`person:<id>`) and the export goes
// only to that subject, so the exporter's id must be the subject
// (`subjectRefusal`), at the person level. Nobody exports another person's
// bundle through it, an operator included: the bundle holds content
// (AGENTS.md rule 12). The identity is the actor the caller names; on the
// CLI that is --as, asserted on this machine and not authenticated.
//
// Beside the closure the report accounts, by the same by-id rule, for the
// subject's own items in scopes the export did not read and for items with
// a grant naming the subject, and counts the subject's own events the bundle
// does not carry. It lists the scopes it read. The closure and these lists
// are part of the export's answer, decided by the rule visible.ts applies to
// a lineage pointer, and covered by the export's one event, as RD1's
// narrowing of an answer is (docs/log/2026-11-28-e9-16-decision-closure-rule.md).
//
// The closure: an item is derived from the bundle when its lineage names a
// bundle row's id, or names an item already derived, transitively (a
// promotion's new version in a team or org scope, a supersede's successor
// there, and whatever was derived from those). A derived item already in the
// bundle is not repeated. Each derived item is named only when ADR 0047's
// by-id rule lets the subject ask for it (`idShownTo`, visible.ts, as a
// lineage pointer is shown); every other one is counted, never named, with
// no scope, class or time, so the count is the only thing the report says of
// items out of the subject's reach.

/** The subject access report's format; a reader refuses any other. */
export const SUBJECT_ACCESS_FORMAT = "engram-subject-access/1";

/**
 * Why `actor` may not take `subject`'s access export, or undefined when it
 * may: the subject is a person, and the export goes only to the subject.
 */
export function subjectRefusal(actor: Actor, subject: string): string | undefined {
  if (!/^person:[A-Za-z0-9._\-/]+$/.test(subject))
    return `a subject is a person principal, person:<id>, not ${JSON.stringify(subject)}`;
  if (actor.id !== subject)
    return `a subject access export goes only to the subject: it is exported as ${subject} itself, not as ${actor.id}`;
  if (actor.level !== "person")
    return `a subject access export is taken at the person level, as the subject reads, not at the ${actor.level} level`;
  return undefined;
}

/**
 * One derived item the subject may be shown: its id, the ids it derives from
 * that the subject may see, and its portability class as the subject's own
 * export would class it (card TW31).
 */
export interface DerivedShown {
  id: string;
  from: string[];
  portability: PortabilityClass;
}

/** The derived items of a bundle: named where the subject may see them, a count otherwise. */
export interface SubjectClosure {
  shown: DerivedShown[];
  withheld: number;
}

const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The closure of `bundleIds` over `items` (the projection), as `subject` is
 * shown it at `view.at` (see the comment above). Shown items are ordered by
 * id, each with its `from` ids sorted, only those the subject may see, and
 * its class from `events` (the log).
 */
export function subjectClosure(
  subject: Actor,
  items: readonly MemoryItem[],
  bundleIds: readonly string[],
  view: EventView,
  events: readonly MemoryEvent[] = [],
): SubjectClosure {
  const classOf = portabilityOf(subject.id, items, events);
  const derived = derivedFrom(items, bundleIds);
  const reached = new Set([...bundleIds, ...derived.map((i) => i.id)]);
  const visible = new Set<string>(bundleIds);
  for (const item of derived) if (idShownTo(subject, item.id, view)) visible.add(item.id);
  const shown: DerivedShown[] = [];
  let withheld = 0;
  for (const item of derived.sort(byId)) {
    if (!visible.has(item.id)) {
      withheld += 1;
      continue;
    }
    const from = [...new Set(item.lineage.filter((id) => reached.has(id) && visible.has(id)))];
    shown.push({ id: item.id, from: from.sort(), portability: classOf(item) });
  }
  return { shown, withheld };
}

/**
 * The items outside `bundleIds` whose lineage names a bundle id or an item
 * already derived, transitively, in id order.
 */
function derivedFrom(items: readonly MemoryItem[], bundleIds: readonly string[]): MemoryItem[] {
  const inBundle = new Set(bundleIds);
  const reached = new Set(bundleIds);
  const derived: MemoryItem[] = [];
  const rest = items.filter((i) => !inBundle.has(i.id)).sort(byId);
  // A fixpoint: each pass adds the items whose lineage names one reached.
  for (let grew = true; grew; ) {
    grew = false;
    for (const item of rest) {
      if (reached.has(item.id) || !item.lineage.some((id) => reached.has(id))) continue;
      reached.add(item.id);
      derived.push(item);
      grew = true;
    }
  }
  return derived.sort(byId);
}

/** What a subject access export tells its subject beside the bundle (card E9.16). */
/** Items outside the bundle that the report accounts for: named by the by-id rule, counted otherwise. */
export interface Accounted {
  shown: string[];
  withheld: number;
}

export interface SubjectAccessReport {
  format: typeof SUBJECT_ACCESS_FORMAT;
  subject: string;
  at: string;
  policy: { id: string; version: number };
  /**
   * The scopes the export read: the subject's memberships at a level the
   * read matrix lets it read; and how many memberships it named that the
   * matrix does not let it read. Membership is as the caller asserts it.
   */
  scopes: { read: string[]; not_read: number };
  /** The bundle's items, counted by status, class, scope level and portability class (card TW31). */
  items: {
    total: number;
    by_status: Record<string, number>;
    by_class: Record<string, number>;
    by_level: Record<string, number>;
    by_portability: ClassCounts;
  };
  /** The decisions on them the bundle carries, counted by operation and decision. */
  decisions: { total: number; by_op: Record<string, Record<string, number>> };
  derived: SubjectClosure;
  /** Items the subject owns in scopes the export did not read (not a member, or not named). */
  owned_elsewhere: Accounted;
  /** Items outside the bundle with a grant naming the subject. */
  granted: Accounted;
  /** Events the subject made that the bundle does not carry, counted by operation and decision. */
  own_events_elsewhere: { total: number; by_op: Record<string, Record<string, number>> };
  notes: string[];
}

const tally = (keys: readonly string[]): Record<string, number> => {
  const out: Record<string, number> = {};
  for (const k of [...keys].sort()) out[k] = (out[k] ?? 0) + 1;
  return out;
};

const byOpOf = (events: readonly Pick<MemoryEvent, "op" | "decision">[]) => {
  const byOp: Record<string, Record<string, number>> = {};
  for (const e of events) {
    const op = byOp[e.op] ?? {};
    byOp[e.op] = op;
    op[e.decision] = (op[e.decision] ?? 0) + 1;
  }
  const sorted: Record<string, Record<string, number>> = {};
  for (const op of Object.keys(byOp).sort()) {
    const d = byOp[op] as Record<string, number>;
    sorted[op] = Object.fromEntries(
      Object.keys(d)
        .sort()
        .map((k) => [k, d[k] as number]),
    );
  }
  return { total: events.length, by_op: sorted };
};

/** The notes every subject access report carries. */
export const SUBJECT_ACCESS_NOTES = [
  "evidence for a controller answering GDPR Articles 15 and 20, not a certification that the request was answered in full",
  "the subject is the actor the caller names (on the CLI, --as as this machine asserts it, not authenticated), and the scopes read are the memberships the caller names",
  "the bundle holds the subject's person scope and the subject's own items in the other scopes read, of every status, each with the decisions on it the subject may see",
  "each row carries its portability class (provided, observed, inferred, external, adopted), computed from what the plane recorded; the subject access export keeps every class, and engram export --portable keeps the provided and observed only (card TW31)",
  "items outside the bundle (derived from it, owned in scopes not read, granted to the subject) are named only where the subject may ask for them by id, and counted otherwise, a retire reason naming a successor included (card RD2)",
  "items other people wrote about the subject in scopes the subject does not own are not found: the plane does not know whom an item is about",
] as const;

/** The items of `pick` outside `inBundle`, named by the by-id rule and counted otherwise, ordered by id. */
function accounted(
  subject: Actor,
  items: readonly MemoryItem[],
  inBundle: ReadonlySet<string>,
  pick: (item: MemoryItem) => boolean,
  view: EventView,
): Accounted {
  const out: Accounted = { shown: [], withheld: 0 };
  for (const item of [...items].sort(byId)) {
    if (inBundle.has(item.id) || !pick(item)) continue;
    if (idShownTo(subject, item.id, view)) out.shown.push(item.id);
    else out.withheld += 1;
  }
  return out;
}

/**
 * The report of `subject`'s export of `rows`, with the closure over `items`
 * (see the comments above) and, from `events` (the log), the subject's own
 * events the bundle does not carry.
 */
export function subjectAccessReport(
  policy: Policy,
  subject: Actor,
  rows: readonly BundleRow[],
  items: readonly MemoryItem[],
  view: EventView,
  at: string = view.at,
  events: readonly MemoryEvent[] = [],
): SubjectAccessReport {
  const refusal = subjectRefusal(subject, subject.id);
  if (refusal !== undefined) throw new Error(refusal);
  const inBundle = new Set(rows.map((r) => r.item.id));
  // A derived item is accounted for once, in the closure, not again below.
  const accountedFor = new Set([
    ...inBundle,
    ...derivedFrom(items, [...inBundle]).map((i) => i.id),
  ]);
  const carried = new Set(rows.flatMap((r) => r.events.map((e) => e.id)));
  const read = subject.memberships.filter((s) => readableScope(policy, subject, s));
  return {
    format: SUBJECT_ACCESS_FORMAT,
    subject: subject.id,
    at,
    policy: { id: policy.id, version: policy.version },
    scopes: {
      read: [...new Set(read)].sort(),
      not_read: new Set(subject.memberships).size - new Set(read).size,
    },
    items: {
      total: rows.length,
      by_status: tally(rows.map((r) => r.item.status)),
      by_class: tally(rows.map((r) => r.item.class)),
      by_level: tally(rows.map((r) => scopeLevel(r.item.scope))),
      by_portability: classCounts(rows),
    },
    decisions: byOpOf(rows.flatMap((r) => r.events)),
    derived: subjectClosure(subject, items, [...inBundle], view, events),
    owned_elsewhere: accounted(subject, items, accountedFor, (i) => i.owner === subject.id, view),
    granted: accounted(
      subject,
      items,
      accountedFor,
      (i) => i.owner !== subject.id && i.grants.some((g) => grantMatches(g.to, subject.id)),
      view,
    ),
    own_events_elsewhere: byOpOf(
      // Exports are left out (Plane.export's own event, plane/export.ts's
      // isExportEvent, inlined to keep this module free of the plane), so
      // the report is the same for the same log whatever exports came before.
      events.filter(
        (e) =>
          e.actor === subject.id &&
          !carried.has(e.id) &&
          !(e.op === "read" && e.item_id === null && e.reason.startsWith("exported ")),
      ),
    ),
    notes: [...SUBJECT_ACCESS_NOTES],
  };
}

/**
 * The subject access report of an export's `rows`, from the log `db` under
 * `policy` at `at` (the export's own time): the projection and the events
 * read once, and the by-id rule judged at the log's access time, as
 * Plane.export judges it.
 */
export function subjectAccessOf(
  db: Db,
  policy: Policy,
  subject: Actor,
  rows: readonly BundleRow[],
  at: string,
): SubjectAccessReport {
  const items = currentItems(db);
  const projected = new Map(items.map((i) => [i.id, i]));
  const view: EventView = {
    policy,
    at: accessTime(db, at),
    current: (id) => projected.get(id),
  };
  return subjectAccessReport(policy, subject, rows, items, view, at, allEvents(db));
}
