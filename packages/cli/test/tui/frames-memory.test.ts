// Snapshot frames of the memory and audit screens (card E8.15c,
// docs/design/tui.md 8.5 to 8.8, 8.16 to 8.19, 8.22, 8.26 and 13): each
// screen drawn by the real App on pi-tui, through a FakeTerminal into
// @xterm/headless, at 80x24 and 120x40, in the default, --no-color,
// --high-contrast and --ascii modes, against committed snapshots under
// __frames__/. Every screen shows fixed fixture content (its command's answer
// written here), so a preset's words or a log's ids elsewhere never move a
// frame. The same rules as the frame's own snapshots hold: no line wider
// than the terminal, colour on a status symbol only, none in --no-color or
// high contrast, no Unicode drawing in --ascii.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { MemoryEvent, MemoryItem } from "@engram/sdk";
import { describe, expect, it } from "vitest";
import { command } from "../../src/registry.ts";
import { visibleWidth } from "../../src/tui/layout.ts";
import type { RunResult } from "../../src/tui/runner.ts";
import type { Screen } from "../../src/tui/screen.ts";
import { EventsScreen, PolicyScreen } from "../../src/tui/screens/events.ts";
import { GrantsScreen } from "../../src/tui/screens/grants.ts";
import { ItemScreen } from "../../src/tui/screens/item.ts";
import { ExplainScreen, ReadScreen } from "../../src/tui/screens/read.ts";
import { ReviewScreen } from "../../src/tui/screens/review.ts";
import { SupersedeScreen, WhoScreen } from "../../src/tui/screens/who.ts";
import { WhyNotScreen } from "../../src/tui/screens/why-not.ts";
import { PromoteScreen, WriteScreen } from "../../src/tui/screens/write.ts";
import { tempDir } from "../helpers.ts";
import { type Cell, type Harness, startHarness } from "./harness.ts";

type Mode = "default" | "no-color" | "high-contrast" | "ascii";
const MODES: Mode[] = ["default", "no-color", "high-contrast", "ascii"];
const SIZES: [number, number][] = [
  [80, 24],
  [120, 40],
];
const ENV = { COLORFGBG: "15;0", COLORTERM: "truecolor" };
const GIVEN = { owner: "dana", db: "engram.db", root: "mem" };

const id = (n: number) => `01940000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const AT = "2026-10-25T12:00:00.000Z";
const DANA = { id: "person:dana", level: "person", memberships: ["person:dana"], source: "user" };

function item(n: number, over: Partial<MemoryItem> = {}): MemoryItem {
  return {
    id: id(n),
    class: "semantic",
    scope: "person:dana",
    owner: "person:dana",
    content: `Fixture memory ${n}: the deploy key rotates every 90 days.`,
    provenance: {
      kind: "user",
      ref: "engram-cli",
      hash: `sha256:${"0".repeat(64)}`,
      actor: "person:dana",
    },
    confidence: 0.9,
    valid_from: "2026-10-01T00:00:00.000Z",
    valid_to: null,
    ttl: null,
    grants: [],
    version: 1,
    lineage: [],
    status: "active",
    store_ref: { adapter: "files", key: `${id(n)}.md` },
    schema_version: 1,
    ...over,
  } as MemoryItem;
}

function event(seq: number, over: Partial<MemoryEvent> = {}): MemoryEvent {
  return {
    id: id(500 + seq),
    seq,
    ts: AT,
    op: "write",
    decision: "allow",
    actor: "person:dana",
    item_id: id(1),
    item_ids: null,
    scope_from: null,
    scope_to: "person:dana",
    policy_id: "fixture/write/person",
    reason: "a fixture rule admits it",
    item: null,
    ...over,
  } as MemoryEvent;
}

/** A command's run with one call, as the runner records it. */
function ran(
  argv: string[],
  path: string,
  body: unknown,
  out: string,
  code = 0,
  request: unknown = { actor: DANA },
): RunResult {
  return {
    argv,
    code,
    out,
    err: "",
    other: `${JSON.stringify(body, null, 2)}\n`,
    calls: [{ method: "POST", path, status: 200, body, request }],
  };
}

const ITEMS = [
  item(1),
  item(2, {
    content: "Fixture memory 2: reviews are short.",
    provenance: {
      kind: "import",
      ref: "fixture/feedback.md",
      hash: `sha256:${"1".repeat(64)}`,
      actor: "person:dana",
    } as MemoryItem["provenance"],
  }),
];
const EXPLANATIONS = ITEMS.map((it, i) => ({
  item_id: it.id,
  rank: i + 1,
  score: { total: 1.9 - i / 10, components: { confidence: 0.9, recency: 1 - i / 10 } },
  policy_id: "fixture/read/person",
  grants_used: [],
  validity: { valid_from: it.valid_from, valid_to: null, at: AT },
}));
const READ_ID = id(900);
const READ_EVENT = event(9, {
  id: READ_ID,
  op: "read",
  item_id: null,
  item_ids: ITEMS.map((i) => i.id),
  scope_to: null,
  policy_id: "fixture/read/person",
  reason: "returned 2 of 2 candidates; 0 filtered",
});
const READ = ran(
  ["read", "deploy", "--owner", "dana", "--db", "engram.db", "--root", "mem"],
  "/api/v1/read",
  {
    items: ITEMS,
    explanations: EXPLANATIONS,
    filtered: 0,
    event: READ_EVENT,
    policy: "fixture.policy v1",
    sync: {
      store: { name: "files", root: "mem", scope: "person:dana" },
      retention: { expired: [], evicted: [], events: [] },
      adoption: {
        listed: 1,
        allowed: 1,
        denied: 0,
        unchanged: 0,
        refused: 0,
        refused_by_rule: {},
        deferred: 0,
        retired: 0,
        denials: [],
        refusals: [],
        refusals_more: 0,
        retirements: [],
        evictions: [],
      },
    },
  },
  `read ${READ_ID} at ${AT} as person:dana (person) under fixture.policy v1\n2 items returned, 0 filtered\nlog engram.db; engram explain ${READ_ID}\n`,
);
const DENY = event(10, {
  decision: "deny",
  scope_to: "team:lantern",
  item_id: id(3),
  policy_id: "fixture/write/team",
  reason: "a fixture rule refuses it: the writer is not a member of team:lantern",
});
const WRITE_DENIED = ran(
  [
    "write",
    "--content",
    "x",
    "--scope",
    "team:lantern",
    "--owner",
    "dana",
    "--db",
    "engram.db",
    "--root",
    "mem",
  ],
  "/api/v1/items",
  { event: DENY, item: null },
  `write ${DENY.id} at ${AT} by person:dana\ndeny: ${DENY.reason}\npolicy fixture/write/team\nlog engram.db\n`,
  1,
);
const PROMOTE_DENY = event(11, {
  op: "promote",
  decision: "deny",
  scope_from: "person:dana",
  scope_to: "team:lantern",
  policy_id: "fixture/promote/review",
  reason: "a fixture rule asks for a reviewer's approval",
});
const PROMOTED = ran(
  [
    "promote",
    id(1),
    "--to",
    "team:lantern",
    "--owner",
    "dana",
    "--db",
    "engram.db",
    "--root",
    "mem",
  ],
  "/api/v1/promote",
  { decision: "deny", event: PROMOTE_DENY, events: [PROMOTE_DENY], item: null },
  `promote ${PROMOTE_DENY.id} at ${AT} by person:dana\ndeny: ${PROMOTE_DENY.reason}\npolicy fixture/promote/review\nlog engram.db\n`,
  1,
);
// Card D5: a procedural candidate the procedure safety scan holds, as the
// gate event names it; the reason is the plane's, word for word
// (lint/procedural.ts, applySafetyScan, for this item and a medium-style
// replay), written out here so a frame never moves with a log. This is a
// core answer no surface produces yet: no surface carries a replay (ADR 0046,
// decision 7), so only an in-process Plane.promote reaches it; cards E8.8 and
// E2.19 build the surface. The frame offers no "Switch to a reviewer and
// approve", since a review alone only holds it again (reviewCouldLand).
const PROMOTE_HELD = event(13, {
  op: "gate",
  decision: "ask",
  scope_from: "person:dana",
  scope_to: "person:dana",
  policy_id: "engram/promote/safety-scan",
  reason:
    "held, not admitted: the procedure safety scan (procedures.safety_scan: hold) found 1 critical and 0 warning: critical shell-injection (fetch-pipe-shell) in body at 11 to 51; item 01940000-0000-7000-8000-000000000001 stays as it is until its owner, acting as user, or a user-sourced member of the scope who neither owns nor wrote it, presents it again with a reason to release it; the gate otherwise allowed it (preset.medium/promotion/procedural): item 01940000-0000-7000-8000-000000000001 becomes active in person:dana: the validation record 5 of 5 held-out tasks pass with the procedure (a mean reward of at least 2/3 over the seeds, and no lower than without it; 0 of 5 reach 2/3 without it) meets 4 of 5; replay sha256:36d96dacea3e498df56c0352d3488c6b787aa2558b8da0e4655648c3b3058bf6; procedural item from source model passes the person write rule",
});
const HELD = ran(
  [
    "promote",
    id(1),
    "--to",
    "person:dana",
    "--owner",
    "dana",
    "--db",
    "engram.db",
    "--root",
    "mem",
  ],
  "/api/v1/promote",
  { decision: "ask", event: PROMOTE_HELD, events: [PROMOTE_HELD], item: null },
  `gate ${PROMOTE_HELD.id} at ${AT} by person:dana\nask: ${PROMOTE_HELD.reason}\npolicy engram/promote/safety-scan\nlog engram.db\n`,
  1,
);
const GRANT = {
  to: "person:sam",
  class: "semantic",
  mode: "read",
  expires: "2026-12-01T00:00:00Z",
} as const;
const GRANT_EVENT = event(12, {
  op: "update",
  policy_id: "fixture/grant/change",
  reason: "a fixture rule lets the owner change grants",
});
const GRANTED = ran(
  [
    "grants",
    id(1),
    "--add",
    "person:sam,class=semantic,mode=read,expires=2026-12-01T00:00:00Z",
    "--owner",
    "dana",
    "--db",
    "engram.db",
    "--root",
    "mem",
  ],
  "/api/v1/grants",
  { decision: "allow", item: item(1, { grants: [GRANT] as never }), event: GRANT_EVENT },
  `update ${GRANT_EVENT.id} at ${AT} by person:dana\nallow: ${GRANT_EVENT.reason}\npolicy fixture/grant/change\nlog engram.db\n`,
);
// Card E2.21: a grant past the twin profile's cap, refused with core's reason.
const CAP_EVENT = event(14, {
  op: "update",
  decision: "deny",
  policy_id: "engram/write/grant-expiry-cap",
  reason:
    "add[0]: the grant to person:sam (class semantic, mode read, expires 2028-01-01T00:00:00Z) expires after 2027-10-25T12:00:00.000Z, the limit of 365 days (31,536,000 seconds) after this change at 2026-10-25T12:00:00.000Z; it is refused, not shortened",
});
const CAPPED = ran(
  [
    "grants",
    id(1),
    "--add",
    "person:sam,class=semantic,mode=read,expires=2028-01-01T00:00:00Z",
    "--owner",
    "dana",
    "--db",
    "engram.db",
    "--root",
    "mem",
  ],
  "/api/v1/grants",
  { decision: "deny", item: null, event: CAP_EVENT },
  `update ${CAP_EVENT.id} at ${AT} by person:dana\ndeny: ${CAP_EVENT.reason}\npolicy engram/write/grant-expiry-cap\nlog engram.db\n`,
  1,
);
const EVENTS = [
  event(1),
  event(2, { item_id: id(2), op: "write" }),
  DENY,
  PROMOTE_DENY,
  { ...READ_EVENT, seq: 13 },
];
/** Whose act each event was (card TW4): her key, her agent's content and governance acts, two unattested. */
const attestation = (seq: number, over: Record<string, unknown>) => ({
  seq,
  event_id: id(500 + seq),
  status: "attested",
  surface: "http",
  method: "api_key",
  delegated: false,
  requester: "person:dana",
  own: true,
  issuer: null,
  subject: "1a2b3c4d5e6f",
  source: null,
  source_basis: null,
  ...over,
});
const UNATTESTED = {
  status: "unattested",
  surface: null,
  method: null,
  requester: null,
  own: false,
  subject: null,
};
const ATTESTATIONS = [
  attestation(1, { source: "user", source_basis: "provenance" }),
  attestation(2, {
    method: "delegated",
    delegated: true,
    subject: "6f5e4d3c2b1a",
    source: "model",
    source_basis: "provenance",
  }),
  attestation(10, { ...UNATTESTED, source: "user", source_basis: "provenance" }),
  attestation(11, {
    method: "delegated",
    delegated: true,
    surface: "mcp_stdio",
    subject: null,
    source: null,
    source_basis: null,
  }),
  // The read shown again at seq 13 keeps its own id, as an answer would (attestations join by id, card GV31).
  attestation(13, { ...UNATTESTED, event_id: READ_ID }),
];
const EVENTS_ONLY = ran(
  ["events", "--attestations", "--owner", "dana", "--db", "engram.db"],
  "/api/v1/events",
  { events: EVENTS },
  "events person:dana may see: 5 events\n",
);
const EVENTS_RUN: RunResult = {
  ...EVENTS_ONLY,
  calls: [
    ...EVENTS_ONLY.calls,
    {
      method: "POST",
      path: "/api/v1/events/attestations",
      status: 200,
      body: { attestations: ATTESTATIONS },
      request: { actor: DANA },
    },
  ],
};
const POLICY_RUN = ran(
  ["policy"],
  "/api/v1/policy",
  {
    label: "fixture.policy v1",
    policy: {
      id: "fixture.policy",
      version: 1,
      write: {
        person: { sources: ["user", "import"], confidence_floor: 0 },
        team: { sources: ["user"], forbidden_classes: ["episodic"], confidence_floor: 0.7 },
      },
      read: { honour_grants: true },
      lints: { enabled: ["duplicate", "expired-validity"] },
    },
  },
  "# fixture.policy v1: the policy the workspace decides with\n",
  0,
  undefined,
);
const WHO_RUN = ran(
  ["who-can-read", id(1), "--owner", "dana", "--db", "engram.db", "--root", "mem"],
  "/api/v1/who-can-read/item",
  {
    target: `item ${id(1)}`,
    at: AT,
    answered: true,
    reason: "the fixture answers the item's owner",
    closed: null,
    readers: [
      { kind: "members", scope: "person:dana", level: "person", policy_id: "fixture/read/person" },
      {
        kind: "grant",
        to: "person:sam",
        grant: "person:sam: semantic, read",
        grant_detail: GRANT,
        policy_id: "fixture/read/grant",
      },
    ],
    dormant: [],
    grants_shown: "all",
  },
  `who can read item ${id(1)} at ${AT} as person:dana: answered\n`,
);
const PLAN_RUN = ran(
  ["supersede", id(2), "--owner", "dana", "--db", "engram.db", "--root", "mem"],
  "/api/v1/supersede",
  {
    item_id: id(2),
    head: { ok: true, head_id: id(2), chain: [id(1), id(2)] },
    proposals: [
      {
        item_id: id(1),
        action: "close",
        relation: "supersedes",
        valid_to: "2026-10-15T00:00:00Z",
        reason: "the fixture's newer version starts then",
      },
      {
        item_id: id(4),
        action: "review",
        relation: null,
        valid_to: null,
        reason: "the fixture flags this one for review",
      },
    ],
    applied: [],
    stopped: null,
  },
  `head ${id(2)}, chain ${id(1)} -> ${id(2)}\n`,
);
const EXPLAIN_RUN = ran(
  ["explain", READ_ID, "--owner", "dana", "--db", "engram.db"],
  `/api/v1/explain/${READ_ID}`,
  {
    explanations: EXPLANATIONS,
    counts: {
      returned: 2,
      candidates: 2,
      filtered: 0,
      outside_validity: 0,
      not_active: 0,
      expired: 0,
      excluded: 0,
      // No out_of_reach: the explain route never gives a reader that count (card RD2).
    },
  },
  `read ${READ_ID}: 2 explanations\n`,
);
/** Why not this item (card E2.17): the plane's answer for an item a read leaves out. */
const WHY_NOT_RUN = ran(
  ["explain", "--absent", id(3), "deploy", "--owner", "dana", "--db", "engram.db"],
  "/api/v1/explain-absent",
  {
    answered: true,
    item_id: id(3),
    at: AT,
    valid_at: AT,
    absent: true,
    stage: "status",
    policy_id: "engram/read/status",
    reason:
      "absent at the status stage: the read filter admits only active items, and it is not active",
  },
  `why not ${id(3)} in a read at ${AT} with query "deploy" as person:dana: absent at status
`,
);
/** Card E8.8: the approval queue as an approver sees it: one request to decide, one approved, one expired. */
const request = (n: number, over: Record<string, unknown> = {}) => ({
  item_id: id(n),
  version: 1,
  scope: "team:lantern",
  target: "team:lantern",
  opened_by: id(600 + n),
  opened_at: AT,
  requester: "person:sam",
  route: "team",
  approvers: ["role:lead"],
  expires_at: "2026-10-25T13:00:00.000Z",
  restore: false,
  state: "pending",
  due: false,
  closed_by: null,
  closed_at: null,
  closed_under: null,
  closer: null,
  may_decide: true,
  ...over,
});
const QUEUE_RUN = ran(
  ["review", "list", "--owner", "dana", "--db", "engram.db"],
  "/api/v1/approvals",
  {
    requests: [
      request(7),
      request(8, {
        state: "approved",
        closed_by: id(708),
        closed_at: AT,
        closed_under: "fixture/promotion/review",
        closer: "person:lee",
        may_decide: false,
      }),
      request(9, {
        state: "expired",
        closed_by: id(709),
        closed_at: "2026-10-25T13:05:00.000Z",
        closed_under: "fixture/approval/expired",
        closer: "person:lee",
        may_decide: false,
      }),
    ],
    policy: "fixture.review v1",
  },
  "approval queue as person:dana: 3 requests, 1 pending\n",
);
const REJECT_RUN = ran(
  ["review", "reject", id(10), "--note", "not ours", "--to", "team:lantern"],
  "/api/v1/approvals/refuse",
  {
    decision: "allow",
    item: null,
    event: event(9, { op: "retire", item_id: id(10), policy_id: "fixture/approval/refused" }),
    events: [],
  },
  `retire ${id(509)} at ${AT} by person:dana
allow: refused by person:dana: not ours
policy fixture/approval/refused
`,
);
/** The item page: v2 of an item whose v1 the viewer saw written, and the events naming it. */
const V2 = item(1, {
  version: 2,
  content: "Fixture memory 1: the deploy key rotates every 60 days.",
  lineage: [],
});
const PAGE_READ = ran(
  ["read", "--item", id(1), "--owner", "dana", "--db", "engram.db", "--root", "mem"],
  `/api/v1/read/${id(1)}`,
  {
    items: [V2],
    explanations: [EXPLANATIONS[0]],
    filtered: 0,
    event: READ_EVENT,
    policy: "fixture.policy v1",
    sync: null,
  },
  "read\n",
);
const PAGE_EVENTS = ran(
  ["events", "--owner", "dana", "--db", "engram.db"],
  "/api/v1/events",
  {
    events: [
      event(1, { item: item(1) }),
      event(5, { op: "write", reason: "a fixture rule admits the new version", item: V2 }),
      PROMOTE_DENY,
    ],
  },
  "events\n",
);

/**
 * Card D4: the item page of a procedure drift retired. Its read returns
 * nothing (only active items are read), so its state is the admission's,
 * retired by the retire event after it, whose rule and reason the detail shows.
 */
const PROCEDURE = item(3, {
  class: "procedural",
  version: 2,
  content: { body: "Edit the file, then read it back to check the edit.", tools: ["edit", "read"] },
  provenance: {
    kind: "model",
    ref: "distill:awm:d1-01,d1-02",
    hash: `sha256:${"2".repeat(64)}`,
    actor: "person:dana",
    model: "scripted/d2-induce",
  } as MemoryItem["provenance"],
} as Partial<MemoryItem>);
const RETIRED_READ = ran(
  ["read", "--item", id(3), "--owner", "dana", "--db", "engram.db", "--root", "mem"],
  `/api/v1/read/${id(3)}`,
  {
    items: [],
    explanations: [],
    filtered: 1,
    event: READ_EVENT,
    policy: "fixture.policy v1",
    sync: null,
  },
  "read\n",
);
const RETIRED_EVENTS = ran(
  ["events", "--owner", "dana", "--db", "engram.db"],
  "/api/v1/events",
  {
    events: [
      event(1, {
        item_id: id(3),
        item: { ...PROCEDURE, version: 1, status: "candidate" } as MemoryItem,
      }),
      event(2, {
        op: "promote",
        item_id: id(3),
        scope_from: "person:dana",
        policy_id: "fixture.drift/promotion/procedural",
        reason: "the validation record 4 of 5 held-out tasks pass with the procedure meets 4 of 5",
        item: PROCEDURE,
      }),
      event(3, {
        op: "retire",
        item_id: id(3),
        scope_from: "person:dana",
        policy_id: "fixture.drift/drift/environment-changed",
        reason:
          "re-validation on environment-changed: a success rate of 0.533 (8 of 15 trials with the procedure), below the success floor 0.700 after at least 10 trials, so the procedure is retired; the retired version stays in the store and the log",
      }),
    ],
  },
  "events\n",
);

type Build = (h: Harness) => Screen | Promise<Screen>;
const spec = (name: string) => command(name) as never;
const set = <T extends object>(s: T, fields: Record<string, unknown>) => Object.assign(s, fields);

const SCREENS: Record<string, Build> = {
  read: (h) => set(new ReadScreen(spec("read"), h.app, {}, ["deploy"]), { result: READ, focus: 2 }),
  explain: (h) =>
    set(
      new ExplainScreen(spec("explain"), h.app, {}, [READ_ID], {
        event: READ_EVENT,
        contents: new Map(ITEMS.map((i) => [i.id, String(i.content)])),
      }),
      {
        result: EXPLAIN_RUN,
        focus: 1,
      },
    ),
  "write-preview": (h) => {
    const s = new WriteScreen(spec("write"), h.app, { content: "x", scope: "team:lantern" });
    return set(s, {
      preview: ran(
        ["check"],
        "/api/v1/items/check",
        { decision: "deny", reason: DENY.reason, policy_id: "fixture/write/team" },
        "",
      ),
      focus: 8,
    });
  },
  "write-denied": (h) =>
    set(new WriteScreen(spec("write"), h.app, { content: "x", scope: "team:lantern" }), {
      result: WRITE_DENIED,
    }),
  promote: (h) =>
    set(new PromoteScreen(spec("promote"), h.app, { to: "team:lantern" }, [id(1)]), {
      result: PROMOTED,
      focus: 4,
    }),
  "promote-held": (h) =>
    set(new PromoteScreen(spec("promote"), h.app, { to: "person:dana" }, [id(1)]), {
      result: HELD,
      focus: 4,
    }),
  grants: (h) => {
    h.app.results.push(READ);
    return set(new GrantsScreen(spec("grants"), h.app, {}, [id(1)]), {
      result: GRANTED,
      last: {
        item: id(1),
        changes: [
          { op: "add", spec: "person:sam,class=semantic,mode=read,expires=2026-12-01T00:00:00Z" },
        ],
      },
      focus: 1,
    });
  },
  "grants-capped": (h) => {
    h.app.results.push(READ);
    return set(new GrantsScreen(spec("grants"), h.app, {}, [id(1)]), {
      result: CAPPED,
      focus: 1,
    });
  },
  events: (h) =>
    set(new EventsScreen(spec("events"), h.app), { result: EVENTS_RUN, focus: 5, selected: 2 }),
  policy: (h) => {
    const s = set(
      new PolicyScreen(spec("policy"), h.app, {}, [], { policy_id: "fixture/write/team" }),
      {
        result: POLICY_RUN,
        // The tree, after the find field and card E2.20's two buttons.
        focus: 3,
      },
    );
    (s as unknown as { open: Set<string> }).open.add("write");
    return s;
  },
  // Card E2.20: the policy's test and diff, reached from the policy screen.
  "policy-buttons": (h) =>
    set(new PolicyScreen(spec("policy"), h.app), { result: POLICY_RUN, focus: 1 }),
  who: (h) =>
    set(new WhoScreen(spec("who-can-read"), h.app, {}, [id(1)]), { result: WHO_RUN, focus: 3 }),
  supersede: (h) => {
    const s = set(new SupersedeScreen(spec("supersede"), h.app, {}, [id(2)]), {
      result: PLAN_RUN,
      plan: PLAN_RUN,
      focus: 1,
    });
    (s as unknown as { chosen: Set<string> }).chosen.add(id(1));
    return s;
  },
  "why-not": (h) =>
    set(new WhyNotScreen(spec("explain --absent"), h.app, {}, [id(3), "deploy"]), {
      result: WHY_NOT_RUN,
      focus: 4,
    }),
  // Card E8.8: the queue, the pending request selected; then after a refusal, its decision below.
  review: (h) => set(new ReviewScreen(spec("review list"), h.app), { result: QUEUE_RUN, focus: 0 }),
  "review-decided": (h) => {
    const s = set(new ReviewScreen(spec("review list"), h.app), {
      result: QUEUE_RUN,
      focus: 0,
      selected: 2,
    });
    return set(s, { decided: { spec: spec("review reject"), result: REJECT_RUN } });
  },
  item: (h) => {
    h.app.results.push(PAGE_READ);
    return set(new ItemScreen(spec("read --item"), h.app, {}, [id(1)]), {
      events: PAGE_EVENTS,
      result: PAGE_EVENTS,
      focus: 1,
    });
  },
  "item-retired": (h) =>
    set(new ItemScreen(spec("read --item"), h.app, {}, [id(3)]), {
      readById: RETIRED_READ,
      events: RETIRED_EVENTS,
      result: RETIRED_EVENTS,
      focus: 3,
      sel: { provenance: 0, versions: 0, events: 2 },
      detail: true,
    }),
};

function styleRuns(cells: Cell[]): string[] {
  const key = (c: Cell) =>
    [
      c.fg === "default" ? "" : `fg ${c.fg}`,
      c.bold ? "bold" : "",
      c.underline ? "underline" : "",
      c.inverse ? "inverse" : "",
      c.dim ? "dim" : "",
    ]
      .filter((x) => x !== "")
      .join(" ");
  const out: string[] = [];
  let run: { row: number; from: number; to: number; style: string } | undefined;
  for (const c of cells) {
    const style = key(c);
    if (run !== undefined && run.row === c.row && run.to === c.col - 1 && run.style === style)
      run.to = c.col;
    else {
      if (run !== undefined) out.push(`r${run.row} c${run.from}-${run.to} ${run.style}`);
      run = { row: c.row, from: c.col, to: c.col, style };
    }
  }
  if (run !== undefined) out.push(`r${run.row} c${run.from}-${run.to} ${run.style}`);
  return out;
}

const STATUS_SYMBOLS = new Set(["✓", "✗", "◆", "▲", "●", "ℹ", "+", "x", "?", "!", "*", "i"]);
const UNICODE_DRAWING = /[┌┐└┘─│▸▾✓✗◆▲·●ℹ█…]/;

describe("snapshot frames of the memory and audit screens", () => {
  for (const name of Object.keys(SCREENS))
    for (const [columns, rows] of SIZES)
      for (const mode of MODES)
        it(`${name} at ${columns}x${rows}, ${mode}`, async () => {
          const cwd = await tempDir();
          mkdirSync(join(cwd, "mem"));
          const h = await startHarness({
            cwd,
            home: cwd,
            env: ENV,
            given: GIVEN,
            options: {
              noColor: mode === "no-color",
              highContrast: mode === "high-contrast",
              ascii: mode === "ascii",
            },
            columns,
            rows,
          });
          const screen = await (SCREENS[name] as Build)(h);
          // Pushed as built: its answer is the fixture's, so opening runs nothing.
          (h.app as unknown as { stack: Screen[] }).stack.push(screen);
          const frame = await h.frame();
          const cells = await h.cells();
          const drawn = h.app.render(columns);
          await h.quit();
          expect(h.ran()).toEqual([]);
          expect(drawn).toHaveLength(rows);
          for (const line of drawn) expect(visibleWidth(line)).toBeLessThanOrEqual(columns);
          const coloured = cells.filter((c) => c.fg !== "default");
          if (mode === "no-color" || mode === "high-contrast") expect(coloured).toEqual([]);
          for (const c of coloured)
            expect(STATUS_SYMBOLS, `${name} r${c.row} c${c.col}`).toContain(c.char);
          if (mode === "ascii") expect(frame.join("\n")).not.toMatch(UNICODE_DRAWING);
          const text = `${frame.map((l) => l.replace(/\s+$/, "")).join("\n")}\n--- styles\n${styleRuns(cells).join("\n")}\n`;
          await expect(text).toMatchFileSnapshot(
            `__frames__/memory-${name}-${columns}x${rows}-${mode}.txt`,
          );
        });
});

// Card GV54, item 20: what the store holds and the policy refused is told after
// a read by its counts, three names and how many more, none of them raw.
describe("refused store records on the read screen", () => {
  for (const [columns, rows] of SIZES)
    it(`are counted and named at ${columns}x${rows}`, async () => {
      const cwd = await tempDir();
      mkdirSync(join(cwd, "mem"));
      const h = await startHarness({ cwd, home: cwd, env: ENV, given: GIVEN, columns, rows });
      const answer = structuredClone(READ) as typeof READ;
      const body = answer.calls[0]?.body as { sync: { adoption: Record<string, unknown> } };
      const refusals = ["a\u001b[2J.md", "b\u202e.md", "c.md", "d.md"].map((key) => ({
        ...{ item_id: id(5), key, reason: "r", policy_id: "fixture/secret" },
      }));
      Object.assign(body.sync.adoption, {
        ...{ refused: 60, refused_by_rule: { "fixture/secret": 60 }, refusals, refusals_more: 56 },
      });
      const screen = new ReadScreen(spec("read"), h.app, {}, ["deploy"]);
      Object.assign(screen, { result: answer, focus: 2 });
      (h.app as unknown as { stack: Screen[] }).stack.push(screen);
      const frame = (await h.frame()).join("\n").replace(/\s+/g, " ");
      const drawn = h.app.render(columns).join("\n");
      await h.quit();
      expect(drawn).not.toContain("\u001b[2J");
      expect(drawn).not.toContain("\u202e");
      if (columns < 100) expect(frame).toContain("60 refused when last judged");
      else {
        expect(frame).toContain("60 records of the memory store were refused when last judged");
        expect(frame).toContain("a.md, b.md, c.md and 57 more");
      }
    });
});

// Fix pass of PR #298: a token's act claim read back from a row edited in
// the database never drives the terminal, in the event's line or its detail.
describe("a tampered act claim on the events screen", () => {
  const TAMPERED = '{"sub":"agent:sam\\u001b]0;pwned\\u0007"}';
  const BIDI = '{"client_id":"x\u202eevil"}';
  const run = (act: string): RunResult => ({
    ...EVENTS_RUN,
    calls: [
      ...EVENTS_ONLY.calls,
      {
        method: "POST",
        path: "/api/v1/events/attestations",
        status: 200,
        body: {
          attestations: ATTESTATIONS.map((a) =>
            a.seq === 1 ? { ...a, method: "jwt", own: false, requester: "person:dana", act } : a,
          ),
        },
        request: { actor: DANA },
      },
    ],
  });
  for (const [name, act] of [
    ["an escaped control sequence", TAMPERED],
    ["a raw bidi override", BIDI],
  ] as const)
    for (const detail of [false, true])
      it(`${name}, ${detail ? "detail" : "line"}`, async () => {
        const cwd = await tempDir();
        mkdirSync(join(cwd, "mem"));
        const h = await startHarness({
          cwd,
          home: cwd,
          env: ENV,
          given: GIVEN,
          options: { noColor: true, highContrast: false, ascii: false },
          columns: 120,
          rows: 40,
        });
        const screen = set(new EventsScreen(spec("events"), h.app), {
          result: run(act),
          focus: 5,
          selected: 0,
          detail,
        });
        (h.app as unknown as { stack: Screen[] }).stack.push(screen);
        const drawn = h.app.render(120);
        await h.quit();
        const text = drawn.join("\n");
        expect(text).not.toContain("pwned");
        for (const bad of ["\u0007", "\u202e", "\u001b]"]) expect(text).not.toContain(bad);
        // The line shows the badge's first row only; the detail tells the claim whole.
        if (detail) expect(text).toContain("an act claim that cannot be shown");
        else expect(text).toContain("whose act  token");
      });
});
