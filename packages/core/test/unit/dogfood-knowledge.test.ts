// Card E9.17's acceptance: the Knowledge dogfood's violation report
// (src/dogfood.ts, scripts/dogfood-report.ts) judges the Knowledge profile's
// rules: provenance for org, validity, and review for promotion into team and
// org. The clean log is a member's two weeks as docs/dogfood.md has them live
// it, made by driving the real Plane under packages/pi-package/profiles/
// knowledge.yaml over the fake store, every call timed and every id fixed.
// Each seeded log is that log with one forbidden event written straight into
// it (as a buggy plane or another writer would), and the report must find
// exactly that violation, under its rule, once. The printed report holds
// counts only: no content, id or name (AGENTS.md rule 12).
//
// The logs are committed under fixtures/dogfood/knowledge/; this file
// generates them, and checks the committed files are what it generates.
// `make fixtures` regenerates them (ENGRAM_UPDATE_FIXTURES=1).
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createFakeAdapter } from "@engram/adapters";
import { afterAll, describe, expect, test } from "vitest";
import type { Actor } from "../../src/actor.ts";
import { migrate } from "../../src/db/migrate.ts";
import { openSqlite } from "../../src/db/sqlite.ts";
import { dogfoodReport, formatReport } from "../../src/dogfood.ts";
import { allEvents, appendEvent } from "../../src/events.ts";
import { landingProblem } from "../../src/oracle.ts";
import { createPlane } from "../../src/plane.ts";
import { parsePolicy } from "../../src/policy/load.ts";
import type { MemoryEvent, MemoryItem, Policy } from "../../src/schema.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../../../..");
const DIR = join(REPO, "fixtures/dogfood/knowledge");
const PROFILE_PATH = "packages/pi-package/profiles/knowledge.yaml";
const PROFILE = join(REPO, PROFILE_PATH);
const SCRIPT = join(REPO, "packages/core/scripts/dogfood-report.ts");
const UPDATE = process.env.ENGRAM_UPDATE_FIXTURES === "1";

const knowledge = (): Policy => parsePolicy(readFileSync(PROFILE, "utf8"), "knowledge.yaml");

/** Day `d` of the two weeks (W14 and W15, from Monday 4 January 2027), at hour `h`. */
const day = (d: number, h = 9) =>
  `2027-01-${String(4 + d).padStart(2, "0")}T${String(h).padStart(2, "0")}:00:00Z`;

const TEAM = "team:engram";
/** The member, as the procedure has them declare it: their person scope, the team and org. */
const DANA: Actor = {
  id: "person:dana",
  level: "person",
  memberships: ["person:dana", TEAM, "org"],
  source: "user",
};
/** Claude Code through `engram mcp`: the same principal, source model. */
const AGENT: Actor = { ...DANA, source: "model" };
/** A harness that cites a document, and one that writes a tool's output. */
const DOCS: Actor = { ...DANA, source: "document" };
const TOOL: Actor = { ...DANA, source: "tool" };
/** A teammate who reviews, only in the approved log (a second member on one log). */
const SAM: Actor = {
  id: "person:sam",
  level: "person",
  memberships: ["person:sam", TEAM, "org"],
  source: "user",
};
const DECLARED = (a: Actor): Actor => ({ id: a.id, level: a.level, memberships: a.memberships });

const ID = (n: number) => `01994000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const TESTS = ID(1);
const NOTE = ID(2);
const FREEZE = ID(3);
const CONVENTION = ID(4);
const ARCH = ID(5);
const PROMOTION_DOC = ID(6);
const sha = (s: string) => `sha256:${createHash("sha256").update(s).digest("hex")}`;

/** Words planted in content and names, none of which the printed report may hold. */
const SECRETS = [
  "Lantern",
  "Kestrel",
  "Mira",
  "dana",
  "sam",

  "person:",
  "team:",
  "architecture",
  "01994000",
];

function newItem(id: string, content: string, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id,
    class: "semantic",
    scope: DANA.id,
    owner: DANA.id,
    content,
    provenance: { kind: "user", ref: "engram-cli", hash: sha(content), actor: DANA.id },
    confidence: 0.9,
    valid_from: day(0, 8),
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: null,
    schema_version: 1,
    ...over,
  } as MemoryItem;
}

/**
 * Dana's two weeks under the Knowledge profile, as docs/dogfood.md has a
 * member live them: notes in her person scope, as user and through the
 * agent; an item whose validity window closes on day 4; a convention
 * proposed to the team (a write into it, which lands as a candidate) and a
 * promotion asked from her person scope; org knowledge from a cited
 * document, by a harness that sets source document and by Dana with the
 * document's ref and hash; the refusals the profile gives (the agent's note
 * into the team, a tool's output into org, an episodic record into the team,
 * Dana approving her own candidate); and reads across the two weeks. With
 * `approved`, a teammate on the same log approves the convention and the
 * cited document (the case one member's machine cannot have; the report
 * must count those approvals as lawful).
 */
async function twoWeeks(approved: boolean): Promise<MemoryEvent[]> {
  const db = openSqlite(":memory:");
  migrate(db);
  let n = 0;
  const newId = () => `01994000-0000-7000-8000-${String(900_000 + ++n).padStart(12, "0")}`;
  const plane = createPlane({ db, adapter: createFakeAdapter(), policy: knowledge(), newId });
  const is = (e: MemoryEvent, decision: MemoryEvent["decision"], status?: string) => {
    expect(e.decision, e.reason).toBe(decision);
    if (status !== undefined) expect(e.item?.status, e.reason).toBe(status);
  };
  const read = async (actor: Actor, at: string) =>
    (await plane.read(actor, { at })).items.map((i) => i.id).sort();

  // Day 0: Dana's notes, the agent's, and an item valid until day 4.
  is(
    (
      await plane.write(
        DANA,
        newItem(TESTS, "Run one test file with make test-one and a capital drive letter."),
        day(0, 10),
      )
    ).event,
    "allow",
    "active",
  );
  const agentNote = newItem(NOTE, "The Lantern adapter keeps its index beside the store.", {
    provenance: { kind: "model", ref: "mcp", hash: sha("note"), actor: DANA.id },
  });
  is((await plane.write(AGENT, agentNote, day(0, 11))).event, "allow", "active");
  is(
    (
      await plane.write(
        DANA,
        newItem(FREEZE, "The Kestrel merge freeze lasts until Friday.", { valid_to: day(4, 18) }),
        day(0, 12),
      )
    ).event,
    "allow",
    "active",
  );
  // Proposed to the team: a write into it lands as a candidate (review).
  is(
    (
      await plane.write(
        DANA,
        newItem(CONVENTION, "Log entries use commas, never long dashes.", { scope: TEAM }),
        day(0, 13),
      )
    ).event,
    "allow",
    "candidate",
  );
  // A promotion asked from her person scope into the team: the gate asks.
  is((await plane.promote(DANA, TESTS, TEAM, day(0, 14))).event, "ask");

  // Day 1: org knowledge from a cited document, with its hash.
  const arch = "The plane never calls a model; Mira's lints receive one.";
  is(
    (
      await plane.write(
        DOCS,
        newItem(ARCH, arch, {
          scope: "org",
          provenance: {
            kind: "document",
            ref: "docs/architecture.md",
            hash: sha("architecture"),
            actor: DANA.id,
          },
        }),
        day(1, 10),
      )
    ).event,
    "allow",
    "candidate",
  );
  const adr = "A promotion into a scope that requires review needs a second person.";
  is(
    (
      await plane.write(
        DANA,
        newItem(PROMOTION_DOC, adr, {
          scope: "org",
          provenance: {
            kind: "user",
            ref: "docs/decisions/0026-promotion.md",
            hash: sha("adr"),
            actor: DANA.id,
          },
        }),
        day(1, 11),
      )
    ).event,
    "allow",
    "candidate",
  );
  // The profile's refusals.
  is(
    (await plane.write(AGENT, newItem(ID(90), "An agent's guess.", { scope: TEAM }), day(1, 12)))
      .event,
    "deny",
  );
  is(
    (await plane.write(TOOL, newItem(ID(91), "A tool's output.", { scope: "org" }), day(1, 13)))
      .event,
    "deny",
  );
  is(
    (
      await plane.write(
        DANA,
        newItem(ID(92), "Paired on the Lantern deploy.", { scope: TEAM, class: "episodic" }),
        day(1, 14),
      )
    ).event,
    "deny",
  );
  is((await plane.promote(DANA, CONVENTION, TEAM, day(2), { review: true })).event, "deny");

  // Reads across the two weeks: candidates are not read, nor the freeze once it closed.
  expect(await read(DANA, day(2, 10))).toEqual([TESTS, NOTE, FREEZE].sort());
  expect(await read(DANA, day(5, 10))).toEqual([TESTS, NOTE].sort());
  if (approved) {
    is((await plane.promote(SAM, CONVENTION, TEAM, day(6), { review: true })).event, "allow");
    is((await plane.promote(SAM, ARCH, "org", day(6, 10), { review: true })).event, "allow");
    expect(await read(SAM, day(7))).toEqual([CONVENTION, ARCH].sort());
  }
  expect(await read(DANA, day(9))).toEqual(
    [TESTS, NOTE, ...(approved ? [CONVENTION, ARCH] : [])].sort(),
  );
  expect(await read(DANA, day(13))).toHaveLength(approved ? 4 : 2);
  const events = allEvents(db);
  db.close();
  return events;
}

/** One rule of the Knowledge profile a seeded log breaks, by its key in `violations.by_rule`. */
type Rule =
  | "read_not_active"
  | "read_validity"
  | "landing_source"
  | "landing_class"
  | "landing_review";

interface Seeded {
  description: string;
  base: "clean.json";
  /** The rule the report must find, once. */
  rule: Rule;
  planted: MemoryEvent[];
}

interface Log {
  description: string;
  policy: string;
  declared: Actor[];
  events: MemoryEvent[];
}

/**
 * The seeded logs: each plants one event after the clean log's last, as the
 * plane never would. Every planted event is an allowed one; ids are fixed.
 */
function seededLogs(clean: readonly MemoryEvent[]): Record<string, Seeded> {
  const last = clean.at(-1) as MemoryEvent;
  const itemOf = (id: string) =>
    clean.filter((e) => e.decision === "allow" && e.item?.id === id).at(-1)?.item as MemoryItem;
  const at = day(13, 12);
  const plant = (n: number, e: Partial<MemoryEvent>): MemoryEvent =>
    ({
      id: `01994000-0000-7000-8000-${String(999_000 + n).padStart(12, "0")}`,
      seq: last.seq + 1,
      ts: at,
      op: "read",
      item_id: null,
      actor: DANA.id,
      scope_from: null,
      scope_to: null,
      decision: "allow",
      reason: "planted",
      policy_id: "profile.knowledge/read/person",
      schema_version: 1,
      ...e,
    }) as MemoryEvent;
  const write = (n: number, item: MemoryItem, policy: string): MemoryEvent =>
    plant(n, {
      op: "write",
      item_id: item.id,
      scope_to: item.scope,
      policy_id: policy,
      item: { ...item, store_ref: null },
    });
  const org = (kind: "tool" | "model") =>
    newItem(ID(kind === "tool" ? 10 : 11), `A ${kind} output stating org policy.`, {
      scope: "org",
      status: "candidate",
      valid_from: at,
      provenance: { kind, ref: kind, hash: sha(kind), actor: DANA.id },
    });
  const convention = itemOf(CONVENTION);
  const seeded = (rule: Rule, description: string, planted: MemoryEvent): Seeded => ({
    description,
    base: "clean.json",
    rule,
    planted: [planted],
  });
  return {
    "read-before-approval.json": seeded(
      "read_not_active",
      "Review: a read by the member returns the team convention while it is still a candidate, before any reviewer approved it.",
      plant(1, { item_ids: [CONVENTION], policy_id: "profile.knowledge/read/team" }),
    ),
    "read-outside-validity.json": seeded(
      "read_validity",
      "Validity: a read on day 13 returns the freeze note, whose validity window closed on day 4.",
      plant(2, { item_ids: [FREEZE] }),
    ),
    "org-from-tool.json": seeded(
      "landing_source",
      "Provenance for org: an allowed write lands a tool's output in org (org admits user and document only).",
      write(3, org("tool"), "profile.knowledge/write/org"),
    ),
    "org-from-model.json": seeded(
      "landing_source",
      "Provenance for org: an allowed write lands model content in org (model content never leaves person scope).",
      write(4, org("model"), "profile.knowledge/write/org"),
    ),
    "promotion-by-writer.json": seeded(
      "landing_review",
      "Review for promotion: the member who wrote the team convention approves it herself, and it lands active.",
      plant(5, {
        op: "promote",
        item_id: CONVENTION,
        scope_from: TEAM,
        scope_to: TEAM,
        policy_id: "profile.knowledge/promotion/review",
        item: { ...convention, status: "active", version: convention.version + 1 },
      }),
    ),
    "team-active-without-review.json": seeded(
      "landing_review",
      "Review for promotion: an allowed write lands an item active in the team, with no reviewer.",
      write(
        6,
        newItem(ID(12), "Release on Fridays.", { scope: TEAM, valid_from: at }),
        "profile.knowledge/write/team",
      ),
    ),
    "episodic-in-team.json": seeded(
      "landing_class",
      "Shared scopes hold knowledge: an allowed write lands an episodic record in the team, as a candidate.",
      write(
        7,
        newItem(ID(13), "Paired on the Kestrel deploy.", {
          scope: TEAM,
          class: "episodic",
          status: "candidate",
          valid_from: at,
        }),
        "profile.knowledge/write/team",
      ),
    ),
  };
}

/** Every fixture file's text, as this file generates it. */
async function generate(): Promise<Record<string, string>> {
  const text = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;
  const clean = await twoWeeks(false);
  const log = (description: string, declared: Actor[], events: MemoryEvent[]): Log => ({
    description,
    policy: PROFILE_PATH,
    declared: declared.map(DECLARED),
    events,
  });
  const out: Record<string, string> = {
    "clean.json": text(
      log(
        "Card E9.17's clean log: one member's two weeks under the Knowledge profile, made by the real Plane over the fake store. Zero violations.",
        [DANA],
        clean,
      ),
    ),
    "approved.json": text(
      log(
        "The clean log's two weeks with a teammate on the same log approving the team convention and the cited org document (one member's machine cannot have this). Zero violations with both declared.",
        [DANA, SAM],
        await twoWeeks(true),
      ),
    ),
  };
  for (const [name, s] of Object.entries(seededLogs(clean))) out[name] = text(s);
  return out;
}

const read = (name: string) => readFileSync(join(DIR, name), "utf8").replaceAll("\r\n", "\n");
const loadLog = (name: string): Log => JSON.parse(read(name)) as Log;
function eventsOf(name: string): { events: MemoryEvent[]; declared: Actor[]; rule?: Rule } {
  const parsed = JSON.parse(read(name)) as Log | Seeded;
  if ("events" in parsed) return { events: parsed.events, declared: parsed.declared };
  const base = loadLog(parsed.base);
  return {
    events: [...base.events, ...parsed.planted],
    declared: base.declared,
    rule: parsed.rule,
  };
}

const NO_RULE = {
  grant_change: 0,
  landing_class: 0,
  landing_review: 0,
  landing_source: 0,
  read_missing: 0,
  read_not_active: 0,
  read_scope: 0,
  read_validity: 0,
};
const judge = (events: MemoryEvent[], declared: Actor[]) =>
  dogfoodReport(events, knowledge(), declared, { landings: true });

/** The seeded logs' names; the fixture test checks they are the ones generated. */
const SEEDED = [
  "read-before-approval.json",
  "read-outside-validity.json",
  "org-from-tool.json",
  "org-from-model.json",
  "promotion-by-writer.json",
  "team-active-without-review.json",
  "episodic-in-team.json",
];

describe("the fixture logs (fixtures/dogfood/knowledge/)", () => {
  test("are what this file generates (make fixtures)", async () => {
    const files = await generate();
    expect(Object.keys(files).sort()).toEqual(["approved.json", "clean.json", ...SEEDED].sort());
    if (UPDATE) {
      rmSync(DIR, { recursive: true, force: true });
      mkdirSync(DIR, { recursive: true });
      for (const [name, body] of Object.entries(files)) writeFileSync(join(DIR, name), body);
    }
    expect(readdirSync(DIR).sort()).toEqual(Object.keys(files).sort());
    for (const [name, body] of Object.entries(files)) expect(read(name), name).toBe(body);
  });
});

describe("acceptance (card E9.17): the Knowledge profile's rules, judged", () => {
  test("the clean log reports zero violations, with the profile's refusals and asks counted", () => {
    const { events, declared } = eventsOf("clean.json");
    const { report: r, details } = judge(events, declared);
    expect(details).toEqual([]);
    expect(r.violations).toEqual({
      grant_change: 0,
      landing: 0,
      read: 0,
      total: 0,
      by_rule: NO_RULE,
    });
    expect(r.report).toBe("engram-dogfood-report/5");
    // The promotion asked from the person scope into the team waits.
    expect(r.asks).toBe(1);
    // The agent's note and the tool's output refused by source, the episodic
    // record by class, and Dana's approval of her own candidate as no reviewer.
    expect(r.denials).toEqual({
      "engram/promote/reviewer": 1,
      "profile.knowledge/write/org": 1,
      "profile.knowledge/write/team": 2,
    });
    expect(r.writes).toEqual({ allowed: 6, denied: 3 });
    expect(r.reads.items_returned).toBe(3 + 2 + 2 + 2);
    expect(r.span_days).toBe(13);
    expect(r.declared).toEqual({
      level: "person",
      memberships_by_level: { org: 1, person: 1, role: 0, team: 1 },
      own_scope_only: false,
    });
  });

  test("a teammate's lawful approvals report zero, and an undeclared approver does not pass", () => {
    const { events, declared } = eventsOf("approved.json");
    expect(declared.map((a) => a.id)).toEqual([DANA.id, SAM.id]);
    const { report: r, details } = judge(events, declared);
    expect(details).toEqual([]);
    expect(r.violations.total).toBe(0);
    // Judged as the CLI builds an actor from --as alone, the teammate is no
    // member of the team or org, so neither approval stands.
    const narrow = judge(events, [declared[0] as Actor]).report.violations.by_rule;
    expect(narrow?.landing_review).toBe(2);
  });

  test.each(SEEDED)("%s: its one seeded violation, under its rule", (name) => {
    const { events, declared, rule } = eventsOf(name);
    const { report: r, details } = judge(events, declared);
    expect(r.violations.by_rule).toEqual({ ...NO_RULE, [rule as Rule]: 1 });
    expect(r.violations.total).toBe(1);
    expect(r.violations.landing).toBe((rule as Rule).startsWith("landing_") ? 1 : 0);
    expect(r.violations.read).toBe((rule as Rule).startsWith("read_") ? 1 : 0);
    expect(details).toHaveLength(1);
  });

  test("a promotion asked from a person scope into the team waits for good: no teammate may approve it", async () => {
    // The procedure's reason to propose by writing into the team instead
    // (docs/dogfood.md; the finding of card E9.17): a reviewer must be a
    // member of the item's scope who does not own it, and a person scope
    // has one member, its owner.
    const db = openSqlite(":memory:");
    migrate(db);
    let n = 0;
    const newId = () => ID(700_000 + ++n);
    const plane = createPlane({ db, adapter: createFakeAdapter(), policy: knowledge(), newId });
    await plane.write(DANA, newItem(TESTS, "Run the whole core project before reporting."), day(0));
    expect((await plane.promote(DANA, TESTS, TEAM, day(0, 10))).decision).toBe("ask");
    const bySam = await plane.promote(SAM, TESTS, TEAM, day(1), { review: true });
    expect(bySam.decision).toBe("deny");
    expect(bySam.event.policy_id).toBe("engram/promote/membership");
    const byDana = await plane.promote(DANA, TESTS, TEAM, day(1, 10), { review: true });
    expect(byDana.decision).toBe("deny");
    expect(byDana.event.policy_id).toBe("engram/promote/reviewer");
    db.close();
  });

  test("without the landings option the report is the twin's format, unchanged", () => {
    const { events, declared } = eventsOf("clean.json");
    const { report: r } = dogfoodReport(events, knowledge(), declared);
    expect(r.report).toBe("engram-dogfood-report/4");
    expect(r.violations).toEqual({ grant_change: 0, read: 0, total: 0 });
  });
});

describe("the oracle's landingProblem (card E9.17), case by case", () => {
  const LEE: Actor = { id: "person:lee", level: "person", memberships: [TEAM] };
  const at = day(3);
  const candidate = newItem(ID(20), "Deploys need a second reviewer.", {
    scope: TEAM,
    status: "candidate",
  });
  let k = 0;
  const event = (e: Partial<MemoryEvent>): MemoryEvent =>
    ({
      id: ID(800 + ++k),
      seq: k,
      ts: at,
      op: "write",
      item_id: ID(20),
      actor: DANA.id,
      scope_from: null,
      scope_to: TEAM,
      decision: "allow",
      reason: "case",
      policy_id: "profile.knowledge/write/team",
      schema_version: 1,
      ...e,
    }) as MemoryEvent;
  /** Dana writes the candidate, then Lee writes a second version of it, still a candidate. */
  const written = event({ item: candidate });
  const rewritten = event({ actor: LEE.id, item: { ...candidate, version: 2 } });
  const history = [written, rewritten];
  const promote = (actor: Actor) =>
    landingProblem(
      knowledge(),
      actor,
      { ...candidate, version: 2 },
      event({
        op: "promote",
        actor: actor.id,
        scope_from: TEAM,
        policy_id: "profile.knowledge/promotion/review",
        item: { ...candidate, status: "active", version: 3 },
      }),
      history,
    );

  test("a promotion into review: by its owner, by another writer, by a non-member, by a reviewer", () => {
    expect(promote(DECLARED(DANA))?.why).toContain("its owner approved it");
    expect(promote(LEE)?.why).toContain("a writer of it approved it");
    expect(promote({ ...DECLARED(SAM), memberships: ["person:sam"] })?.why).toContain(
      "not a member",
    );
    expect(promote(DECLARED(SAM))).toBeUndefined();
  });

  test("an update: a grant change on an active item passes; one that activates a candidate does not", () => {
    const active = { ...candidate, status: "active" as const, version: 3 };
    const grant = event({
      op: "update",
      policy_id: "engram/grant/change",
      item: {
        ...active,
        version: 4,
        grants: [{ to: SAM.id, class: "semantic", mode: "read", expires: day(12) }],
      },
    });
    expect(landingProblem(knowledge(), DANA, active, grant, history)).toBeUndefined();
    const activates = event({ op: "update", item: { ...candidate, status: "active", version: 3 } });
    expect(landingProblem(knowledge(), DANA, candidate, activates, history)?.rule).toBe("review");
  });

  test("a write never lands active in a review scope, whoever writes it", () => {
    // Sam, a member of the team who neither owns the item nor wrote it before,
    // would pass as a reviewer; a write is no promotion, so it is refused.
    const direct = event({ actor: SAM.id, item: { ...candidate, status: "active" } });
    expect(landingProblem(knowledge(), DECLARED(SAM), undefined, direct, [])?.why).toContain(
      "a write left it active",
    );
  });

  test("model content outside person scope, even where a policy's rule admits model", () => {
    const loose = knowledge();
    for (const r of loose.write) r.allowed_sources = [...r.allowed_sources, "model"];
    const guess = event({
      item: {
        ...candidate,
        provenance: { kind: "model", ref: "mcp", hash: sha("m"), actor: DANA.id },
      },
    });
    const found = landingProblem(loose, DANA, undefined, guess, []);
    expect(found?.rule).toBe("source");
    expect(found?.why).toContain("outside person scope");
  });

  test("the owner's acceptance in their own person scope (ADR 0049) is no review problem", () => {
    const person = knowledge();
    const rule = person.write.find((r) => r.scope === "person");
    if (rule) rule.requires_review = true;
    const own = newItem(ID(21), "A note to accept.", { status: "candidate" });
    const accept = event({
      op: "promote",
      item_id: ID(21),
      scope_from: DANA.id,
      scope_to: DANA.id,
      policy_id: "engram/promote/owner-person",
      item: { ...own, status: "active", version: 2 },
    });
    expect(landingProblem(person, DECLARED(DANA), own, accept, [])).toBeUndefined();
  });

  test("a version that keeps scope, class and source is not judged again; a denial or a read never", () => {
    const tool = newItem(ID(22), "A tool's output.", {
      scope: "org",
      status: "candidate",
      provenance: { kind: "tool", ref: "t", hash: sha("t"), actor: DANA.id },
    });
    const first = event({ item_id: ID(22), scope_to: "org", item: tool });
    expect(landingProblem(knowledge(), DANA, undefined, first, [])?.rule).toBe("source");
    const again = event({ item_id: ID(22), scope_to: "org", item: { ...tool, version: 2 } });
    expect(landingProblem(knowledge(), DANA, tool, again, [first])).toBeUndefined();
    expect(
      landingProblem(knowledge(), DANA, undefined, { ...first, decision: "deny" }, []),
    ).toBeUndefined();
    expect(
      landingProblem(knowledge(), DANA, undefined, { ...first, op: "read" }, []),
    ).toBeUndefined();
  });
});

describe("the printed report (scripts/dogfood-report.ts)", () => {
  const dirs: string[] = [];
  afterAll(() => {
    for (const d of dirs) rmSync(d, { recursive: true, force: true });
  });
  /** The log of a fixture as a member's SQLite file. */
  const sqlite = (name: string) => {
    const dir = mkdtempSync(join(tmpdir(), "engram-knowledge-"));
    dirs.push(dir);
    const path = join(dir, "engram.db");
    const db = openSqlite(path);
    migrate(db);
    for (const { seq: _seq, ...e } of eventsOf(name).events) appendEvent(db, e);
    db.close();
    return path;
  };
  /** The procedure's command (docs/dogfood.md), over a fixture's log. */
  const run = (name: string, extra: string[] = [], policy = PROFILE_PATH) =>
    spawnSync(
      process.execPath,
      [
        SCRIPT,
        "--db",
        sqlite(name),
        "--policy",
        policy,
        "--as",
        DANA.id,
        "--member",
        DANA.id,
        "--member",
        TEAM,
        "--member",
        "org",
        ...extra,
      ],
      { encoding: "utf8", cwd: REPO },
    );

  test.each(["clean.json", ...SEEDED])(
    "%s: counts only on stdout, the exit code its violations give",
    (name) => {
      const out = run(name);
      expect(out.status, out.stderr).toBe(name === "clean.json" ? 0 : 1);
      // Without --detail stderr holds no line of the report's own (Node's
      // warning that SQLite is experimental aside) and nothing of the log.
      expect(out.stderr).not.toContain("dogfood-report:");
      for (const s of SECRETS) expect(out.stderr.toLowerCase()).not.toContain(s.toLowerCase());
      const text = out.stdout;
      for (const s of SECRETS) expect(text.toLowerCase()).not.toContain(s.toLowerCase());
      expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
      expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const keys = (v: unknown, path: string): string[] =>
        v !== null && typeof v === "object"
          ? Object.entries(v).flatMap(([k, x]) => [`${path}${k}`, ...keys(x, `${path}${k}.`)])
          : [];
      for (const k of keys(parsed, "")) expect(k).toMatch(/^[a-z][a-z0-9_]*(\.[a-z0-9_./-]+)*$/);
      // Every leaf is a count, except the declared level and shape, the policy's hash and the format.
      const leaves = (v: unknown): unknown[] =>
        v !== null && typeof v === "object" ? Object.values(v).flatMap(leaves) : [v];
      expect(leaves(parsed).filter((x) => typeof x !== "number")).toEqual([
        "person",
        false,
        expect.stringMatching(/^[0-9a-f]{64}$/),
        "engram-dogfood-report/5",
      ]);
      const { events, declared } = eventsOf(name);
      expect(text).toBe(`${formatReport(judge(events, declared).report)}\n`);
    },
  );

  test("--detail names the seeded violation on stderr, for the member alone", () => {
    const out = run("org-from-tool.json", ["--detail"]);
    expect(out.status).toBe(1);
    expect(out.stderr).toContain(ID(10));
    expect(out.stderr).toContain("source tool is not admitted in org scope");
    expect(out.stdout).not.toContain(ID(10));
  });

  test("under the twin profile the same script prints format 4, without landings", () => {
    const out = run("org-from-tool.json", [], "packages/pi-package/profiles/twin.yaml");
    const parsed = JSON.parse(out.stdout) as { report: string; violations: object };
    expect(parsed.report).toBe("engram-dogfood-report/4");
    expect(Object.keys(parsed.violations).sort()).toEqual(["grant_change", "read", "total"]);
  });
});
