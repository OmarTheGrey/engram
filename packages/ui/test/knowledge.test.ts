// The Knowledge screens (card E9.3) below the browser: on their fixture
// workspace (fixtures/workspaces/knowledge/, under the Knowledge profile with
// a scripted contradiction judge) through the generated client in process,
// a source's lineage and the open conflicts are what core gives each viewer:
// dana's reads and not sam's, sam's view without dana's own note, nothing for
// an outsider; a supersede is one write event in the plane's log, held for
// review by the profile, and the conflict leaves the list. And the view's
// pure logic (@engram/view's knowledge.ts).
import {
  conflictOutcome,
  conflictView,
  lineageRows,
  READS_NOTE,
  readCount,
  readLabel,
  retireFlaggedQuestion,
  shortHash,
  sourceLabel,
  supersedeQuestion,
  versionLabel,
} from "@engram/view";
import { describe, expect, it } from "vitest";
import type { Actor, LineageResponse, OpenConflict } from "../src/api/index.ts";
import {
  fetchConflicts,
  fetchLineage,
  fetchSources,
  supersedeConflict,
} from "../src/knowledge-data.ts";
import { knowledgeWorkspace } from "./workspace.ts";

const ID = (n: number) => `019b0000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [FRIDAY, THURSDAY, CHECKLIST, ON_CALL] = [ID(1), ID(2), ID(3), ID(4)];
const DOC = "docs/release-policy.md";
const H1 = `sha256:${"1".repeat(64)}`;
const H2 = `sha256:${"2".repeat(64)}`;

describe("the Knowledge screens' workspace", () => {
  it("lands dana's and sam's writes as candidates, approves each, and lints one contradiction", async () => {
    const { decisions, workspace } = await knowledgeWorkspace();
    expect(decisions).toEqual([
      `${FRIDAY} allow`,
      `${THURSDAY} allow`,
      `${CHECKLIST} allow`,
      `${ON_CALL} allow`,
      `${FRIDAY} allow profile.knowledge/promotion/review`,
      `${THURSDAY} allow profile.knowledge/promotion/review`,
      `${ON_CALL} allow profile.knowledge/promotion/review`,
      `${THURSDAY} lint contradiction`,
    ]);
    expect(workspace.policy).toMatchObject({ id: "profile.knowledge" });
  });
});

describe("a source's lineage through the client", () => {
  it("shows dana the document's items, their revisions and supersession, and her own read only", async () => {
    const { client, viewer, reads, workspace } = await knowledgeWorkspace();
    const logged = workspace.plane.events().length;
    expect(await fetchSources(client, viewer)).toEqual([
      {
        ref: "docs/on-call.md",
        kinds: ["document"],
        hashes: [`sha256:${"3".repeat(64)}`],
        items: 1,
      },
      { ref: DOC, kinds: ["document"], hashes: [H1, H2], items: 3 },
    ]);
    const lineage = await fetchLineage(client, viewer, DOC);
    expect(lineage.hashes).toEqual([H1, H2]);
    expect(lineage.items.map((i) => i.item.id)).toEqual([FRIDAY, THURSDAY, CHECKLIST]);
    const danaRead = reads.get("dana")?.event.id;
    const samRead = reads.get("sam")?.event.id;
    for (const i of lineage.items) expect(i.reads.map((r) => r.event_id)).toEqual([danaRead]);
    expect(JSON.stringify(lineage)).not.toContain(samRead);
    const of = (id: string) => lineage.items.find((i) => i.item.id === id);
    expect(of(THURSDAY)?.supersedes).toEqual([FRIDAY]);
    expect(of(FRIDAY)?.superseded_by).toEqual([THURSDAY]);
    // The version sam's approval made active. The candidate dana wrote is a
    // version the read filter never returned, so the timeline carries it
    // without its item and the lineage does not list it (visibleEvents).
    expect(of(FRIDAY)?.versions.map((v) => [v.op, v.version, v.status, v.actor])).toEqual([
      ["promote", 2, "active", "person:sam"],
    ]);
    expect(workspace.plane.events()).toHaveLength(logged);
  });

  it("shows sam the team's items and his own read, not dana's note or read; eve nothing", async () => {
    const { client, workload, reads } = await knowledgeWorkspace();
    const sam = workload.actors.sam as Actor;
    const lineage = await fetchLineage(client, sam, DOC);
    expect(lineage.items.map((i) => i.item.id)).toEqual([FRIDAY, THURSDAY]);
    const text = JSON.stringify(lineage);
    expect(text).not.toContain(CHECKLIST);
    expect(text).not.toContain("My checklist");
    expect(text).not.toContain(reads.get("dana")?.event.id);
    expect(lineage.items.flatMap((i) => i.reads.map((r) => r.event_id))).toEqual([
      reads.get("sam")?.event.id,
      reads.get("sam")?.event.id,
    ]);
    const eve = workload.actors.eve as Actor;
    expect(await fetchSources(client, eve)).toEqual([]);
    expect(await fetchLineage(client, eve, DOC)).toEqual({ ref: DOC, hashes: [], items: [] });
  });
});

describe("conflicts through the client", () => {
  it("lists the contradiction with both sides; a supersede is one write event, held for review", async () => {
    const { client, viewer, workload, workspace } = await knowledgeWorkspace();
    const { conflicts, policy } = await fetchConflicts(client, viewer);
    expect(policy).toBe("profile.knowledge v1");
    expect(conflicts.map((c) => [c.flagged.item_id, c.other.item_id, c.supersede?.action])).toEqual(
      [[THURSDAY, FRIDAY, "close"]],
    );
    expect((await fetchConflicts(client, workload.actors.eve as Actor)).conflicts).toEqual([]);
    const logged = workspace.plane.events().length;
    const answer = await supersedeConflict(client, viewer, conflicts[0]?.finding.id as string);
    const added = workspace.plane.events().slice(logged);
    expect(added.map((e) => [e.op, e.decision, e.actor, e.item_id])).toEqual([
      ["write", "allow", "person:dana", FRIDAY],
    ]);
    // The Knowledge profile holds every team write for review, the close included.
    expect(added[0]?.item).toMatchObject({
      version: 3,
      valid_to: "2026-11-10T00:00:00.000Z",
      status: "candidate",
    });
    // The held close keeps the item's provenance: dana's document, not her click (review finding E9.3-1).
    expect(added[0]?.item?.provenance).toMatchObject({ kind: "document", actor: "person:dana" });
    expect(added[0]?.reason).toContain("provenance kept as item");
    expect(answer.event.id).toBe(added[0]?.id);
    expect((await fetchConflicts(client, viewer)).conflicts).toEqual([]);
    // The held close is not read, so the lineage lists the later item only, naming the earlier by id.
    const lineage = await fetchLineage(client, viewer, DOC);
    expect(lineage.items.map((i) => i.item.id)).toEqual([THURSDAY, CHECKLIST]);
    expect(lineage.items[0]?.supersedes).toEqual([FRIDAY]);
  });
});

describe("the view's logic", () => {
  const item = (id: string, hash: string, lineage: string[] = []) =>
    ({
      id,
      class: "semantic",
      scope: "team:core",
      owner: "person:dana",
      content: `content of ${id}`,
      provenance: { kind: "document", ref: DOC, hash, actor: "person:dana" },
      confidence: 0.9,
      valid_from: "2026-11-01T00:00:00.000Z",
      valid_to: null,
      ttl: null,
      grants: [],
      version: 1,
      lineage,
      status: "active",
      store_ref: null,
      schema_version: 1,
    }) as LineageResponse["items"][number]["item"];
  const lineage: LineageResponse = {
    ref: DOC,
    hashes: [H1, H2],
    items: [
      {
        item: item(FRIDAY, H1),
        versions: [
          {
            event_id: "e1",
            seq: 4,
            ts: "2026-11-20T09:00:00.000Z",
            op: "write",
            actor: "person:dana",
            version: 1,
            status: "active",
            ref: DOC,
            hash: H1,
            valid_from: "2026-11-01T00:00:00.000Z",
            valid_to: null,
          },
        ],
        supersedes: [],
        superseded_by: [THURSDAY],
        reads: [{ event_id: "r1", seq: 9, ts: "2026-11-20T10:00:00.000Z", rank: 2, by_id: false }],
      },
      {
        item: item(THURSDAY, H2, [FRIDAY, ON_CALL]),
        versions: [],
        supersedes: [FRIDAY, ON_CALL],
        superseded_by: [],
        reads: [{ event_id: "r2", seq: 11, ts: "2026-11-20T10:02:00.000Z", rank: 1, by_id: true }],
      },
    ],
  };

  it("lineageRows: each item's revision, versions, links marked by whether the panel lists them, and reads", () => {
    const [first, second] = lineageRows(lineage);
    expect(first).toMatchObject({
      id: FRIDAY,
      revision: 1,
      revisions: 2,
      text: `content of ${FRIDAY}`,
    });
    expect(first?.supersededBy).toEqual([{ id: THURSDAY, listed: true }]);
    expect(second?.revision).toBe(2);
    expect(second?.supersedes).toEqual([
      { id: FRIDAY, listed: true },
      { id: ON_CALL, listed: false },
    ]);
    expect(first?.reads).toEqual([
      {
        eventId: "r1",
        label: "your read at 2026-11-20T10:00:00.000Z (event 9) returned it at rank 2",
        byId: false,
      },
    ]);
    expect(second?.reads[0]?.label).toContain("your read by id");
    expect(readCount(lineage)).toBe(2);
    expect(first?.versions[0]?.label).toBe(
      `v1, write by person:dana at 2026-11-20T09:00:00.000Z (event 4), active, from 2026-11-01T00:00:00.000Z, source ${shortHash(H1)}`,
    );
  });

  it("labels: a short hash, a source line, a read, a version; and the reads note", () => {
    expect(shortHash(H1)).toBe("sha256:111111111111...");
    expect(shortHash("abc")).toBe("abc");
    expect(sourceLabel({ ref: DOC, kinds: ["document"], hashes: [H1], items: 1 })).toBe(
      "1 item from 1 revision, cited as document",
    );
    expect(sourceLabel({ ref: DOC, kinds: ["document", "user"], hashes: [H1, H2], items: 3 })).toBe(
      "3 items from 2 revisions, cited as document, user",
    );
    expect(readLabel({ event_id: "r", seq: 1, ts: "t", rank: 1, by_id: false })).toBe(
      "your read at t (event 1) returned it at rank 1",
    );
    const version = lineage.items[0]
      ?.versions[0] as LineageResponse["items"][number]["versions"][number];
    expect(versionLabel(version, DOC)).toContain(`v1, write`);
    expect(versionLabel(version, DOC)).toContain(`source ${shortHash(H1)}`);
    // A version from before a change of provenance cites another ref, and says so (review finding E9.3-7).
    expect(versionLabel({ ...version, ref: "docs/old.md" }, DOC)).toContain(
      `cited docs/old.md at ${shortHash(H1)}`,
    );
    expect(READS_NOTE).toContain("Only your own reads are listed");
  });

  it("conflictView: both sides, the close it may write, the questions it asks, and the outcome", () => {
    const conflict = {
      finding: {
        id: "f1",
        seq: 10,
        ts: "t",
        lint_id: "contradiction",
        severity: "warn",
        message: `it contradicts ${FRIDAY}`,
        evidence: `contradicts ${FRIDAY}`,
        item_id: THURSDAY,
        scope: "team:core",
        linter: "person:dana",
        policy_id: "p",
        item: item(THURSDAY, H2),
      },
      flagged: { item_id: THURSDAY, item: item(THURSDAY, H2) },
      other: { item_id: FRIDAY, item: null },
      supersede: {
        item_id: FRIDAY,
        action: "close",
        relation: "overlaps",
        valid_to: "2026-11-10T00:00:00.000Z",
        reason: "r",
      },
    } as OpenConflict;
    const v = conflictView(conflict);
    expect(v).toMatchObject({
      findingId: "f1",
      scope: "team:core",
      canSupersede: true,
      closeAt: "2026-11-10T00:00:00.000Z",
      flagged: { id: THURSDAY, text: `content of ${THURSDAY}` },
      other: { id: FRIDAY, text: null, validity: null },
    });
    expect(supersedeQuestion(v)).toBe(
      `Supersede item ${FRIDAY} by item ${THURSDAY}? This writes ${FRIDAY}'s next version with its validity ending at 2026-11-10T00:00:00.000Z. It leaves everyone's reads now; where its scope requires review, the close then waits for a reviewer, and an approval keeps it closed.`,
    );
    expect(retireFlaggedQuestion(v)).toContain(`Retire item ${THURSDAY} and keep ${FRIDAY}?`);
    expect(
      conflictView({
        ...conflict,
        supersede: { ...conflict.supersede, action: "review", valid_to: null },
      } as OpenConflict),
    ).toMatchObject({
      canSupersede: false,
      closeAt: null,
    });
    expect(conflictView({ ...conflict, supersede: null }).canSupersede).toBe(false);
    const event = {
      id: "e9",
      seq: 12,
      ts: "t",
      op: "write",
      item_id: FRIDAY,
      actor: "person:dana",
      scope_from: null,
      scope_to: "team:core",
      decision: "allow",
      reason: "why",
      policy_id: "p/write/team",
      schema_version: 1,
    } as Parameters<typeof conflictOutcome>[2];
    expect(conflictOutcome("f1", "supersede", event)).toEqual({
      findingId: "f1",
      resolution: "supersede",
      decision: "allow",
      op: "write",
      itemId: FRIDAY,
      policyId: "p/write/team",
      reason: "why",
      eventId: "e9",
    });
  });
});
