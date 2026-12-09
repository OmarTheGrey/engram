// Card TW62 on the CLI: `engram notices [list] | seen <id>`, each one call of
// the generated client in process. Dana and Sam each declare an opt-out at
// the terminal; each one's agent, on the MCP agent profile under delegated
// authority, withdraws it on its plan (the person act card TW62 opens). Each
// withdrawal is a notice to its person: `engram notices` lists Dana's with
// its act, time, plan and events and appends nothing, and her twin profile
// says she has one. `engram notices seen <id>` is her own act (source user,
// no plan, no delegation): one gate event, engram/notice/seen, its reason
// naming no agent; the notice is then gone from the list and the profile.
// Sam's notice id is refused to Dana exactly as an id never held. Usage
// errors name what to give. Temporary homes and folders only; no network,
// no model.
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { Actor } from "@engram/core";
import { afterEach, describe, expect, it } from "vitest";
import { type AgentWorkspace, agentClient } from "../../mcp/test/agent-helpers.ts";
import { connect } from "../src/connect.ts";
import type { Io } from "../src/run.ts";
import { cli, logEvents, NOW, REPO, tempDir, testId } from "./helpers.ts";

process.env.ENGRAM_OFFLINE = "1";
const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const DANA: Actor = { id: "person:dana", level: "person", memberships: ["person:dana"] };
const SAM: Actor = { id: "person:sam", level: "person", memberships: ["person:sam"] };

const open: { close(): void }[] = [];
afterEach(() => {
  for (const c of open.splice(0)) c.close();
});

let ids = 0;
const newId = () => `01990000-0000-7000-8000-${String(++ids).padStart(12, "0")}`;

/** A temporary home, project, log and store, and the CLI flags that name them. */
async function place() {
  const home = await tempDir();
  const project = await tempDir();
  const db = join(home, ".engram", "engram.db");
  const root = join(project, "mem");
  mkdirSync(join(home, ".engram"), { recursive: true });
  mkdirSync(root);
  const io: Io = {
    out: () => undefined,
    err: () => undefined,
    cwd: project,
    home,
    now: () => NOW,
    newId,
    env: { ENGRAM_OFFLINE: "1", HOME: home, USERPROFILE: home },
    nodeVersion: process.versions.node,
    repo: undefined,
  };
  const flags = ["--root", root, "--owner", "dana", "--db", db, "--policy", TWIN];
  return { home, project, db, root, io, flags };
}
type Place = Awaited<ReturnType<typeof place>>;

/** A person's own opt-out, declared at the terminal; its id. */
async function declare(p: Place, person: Actor) {
  const as = ["--as", person.id, "--member", person.id];
  const r = await cli(["consent", "declare", "--topic", "salary", ...p.flags, ...as]);
  expect(r.code, r.out + r.err).toBe(0);
  const id = new RegExp(`opt-out (\\S+) of ${person.id}:`).exec(r.out)?.[1];
  expect(id, r.out).toBeDefined();
  return id as string;
}

/**
 * Each person's agent, as `engram mcp --as <person> --policy twin.yaml`
 * (delegated authority), withdraws that person's opt-out on its plan; the
 * session is closed before the terminal opens the log again.
 */
async function agentsWithdraw(p: Place, optOuts: [Actor, string][]) {
  const flags = { db: p.db, root: p.root, owner: "dana", policy: TWIN };
  const conn = connect(
    p.io,
    flags,
    () => ({ ...flags, requireStore: false }),
    (ws) => ws.open(),
  );
  open.push(conn);
  const ws = { client: conn.client, newId } as AgentWorkspace;
  const plans: string[] = [];
  for (const [person, id] of optOuts) {
    const agent = await agentClient(ws, person);
    const done = await agent.act("memory_consent_withdraw", { id });
    expect(done.isError, done.text).toBe(false);
    expect(done.plan, done.text).toContain(id);
    plans.push(String(done.plan));
  }
  open.splice(open.indexOf(conn), 1);
  conn.close();
  return plans;
}

/**
 * The person's agent marks a notice seen through twin_notices (delegated
 * authority, on its plan), then lists them; the list's text.
 */
async function agentSees(p: Place, person: Actor, id: string) {
  const flags = { db: p.db, root: p.root, owner: "dana", policy: TWIN };
  const conn = connect(
    p.io,
    flags,
    () => ({ ...flags, requireStore: false }),
    (ws) => ws.open(),
  );
  open.push(conn);
  const ws = { client: conn.client, newId } as AgentWorkspace;
  const agent = await agentClient(ws, person);
  const seen = await agent.act("twin_notices", { seen: id });
  expect(seen.isError, seen.text).toBe(false);
  const listed = await agent.call("twin_notices", {});
  expect(listed.isError, listed.text).toBe(false);
  open.splice(open.indexOf(conn), 1);
  conn.close();
  return listed.text;
}

/** The notice ids a text list names, with their acts. */
const listed = (out: string) =>
  [...out.matchAll(/^ {2}(\S+) {2}(\S+) at /gm)].map((m) => ({ id: m[1], act: m[2] }));

describe("engram notices (card TW62)", () => {
  it("lists the agent's act as a notice, marks it seen as the person's own act, and refuses another's id as one never held", async () => {
    const p = await place();
    const asDana = [...p.flags, "--as", DANA.id, "--member", DANA.id];
    const asSam = [...p.flags, "--as", SAM.id, "--member", SAM.id];
    const danaOptOut = await declare(p, DANA);
    const samOptOut = await declare(p, SAM);
    // Nothing yet: the person's own declarations raise no notice.
    const none = await cli(["notices", ...asDana]);
    expect(none.code, none.out + none.err).toBe(0);
    expect(none.out).toContain(
      "person:dana: 0 acts your agent made for you under your delegated authority, not yet seen by you",
    );
    expect(none.out).toContain("  no notices: you have seen every act your agent made for you");

    const [danaPlan] = await agentsWithdraw(p, [
      [DANA, danaOptOut],
      [SAM, samOptOut],
    ]);
    const plan = (danaPlan as string).split(" (resolved: ")[0] as string;
    expect(plan).toMatch(
      new RegExp(`^withdraw opt-out ${danaOptOut} of person:dana, declared at seq \\d+$`),
    );

    // The list: one notice, the act, when, the plan and its events; nothing appended.
    const before = logEvents(p.db).length;
    const list = await cli(["notices", "list", ...asDana]);
    expect(list.code, list.out + list.err).toBe(0);
    expect(list.out).toContain(
      "person:dana: 1 act your agent made for you under your delegated authority, not yet seen by you",
    );
    const [notice] = listed(list.out);
    expect(listed(list.out)).toHaveLength(1);
    expect(notice?.act).toBe("consent-withdraw");
    expect(list.out).toContain(
      `  ${notice?.id}  consent-withdraw at ${NOW}; on the plan ${JSON.stringify(plan)}; 1 event`,
    );
    expect(list.out).toContain("  mark one seen: engram notices seen <id>");
    expect(list.out).not.toContain(samOptOut);
    expect(logEvents(p.db).length).toBe(before);
    const asJson = JSON.parse((await cli(["notices", ...asDana, "--json"])).out);
    expect(asJson).toMatchObject({
      answered: true,
      person: DANA.id,
      notices: [
        { id: notice?.id, act: "consent-withdraw", plan, at: NOW, events: 1, asked: false },
      ],
    });
    // The notice's first event is the agent's withdrawal.
    const first = logEvents(p.db).find((e) => e.id === notice?.id);
    expect(first).toMatchObject({ policy_id: "engram/consent/withdraw", actor: DANA.id });

    // The person's twin profile says so.
    const profile = await cli(["twin", "profile", ...asDana]);
    expect(profile.code, profile.out + profile.err).toBe(0);
    expect(profile.out).toContain(
      "notice: 1 act your agent made for you under your delegated authority, not yet seen by you (engram notices)",
    );

    // Sam's notice, and an id never held: each refused to Dana alike.
    const samList = await cli(["notices", ...asSam]);
    const [samNotice] = listed(samList.out);
    expect(samNotice?.act).toBe("consent-withdraw");
    const others = await cli(["notices", "seen", samNotice?.id as string, ...asDana]);
    const never = await cli(["notices", "seen", testId(9999), ...asDana]);
    for (const r of [others, never]) {
      expect(r.code).toBe(1);
      expect(r.out).toContain("policy engram/notice/unknown");
    }
    const neutral = (out: string, asked: string) =>
      out.replaceAll(asked, "<id>").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "<event>");
    expect(neutral(others.out, samNotice?.id as string)).toBe(neutral(never.out, testId(9999)));
    expect(listed((await cli(["notices", ...asSam])).out)).toHaveLength(1);

    // Card TW62's review, finding 3: her agent's mark keeps it listed, as seen by her agent,
    // on the list, the twin_notices tool and her profile, until her own mark.
    const byAgent = await agentSees(p, DANA, notice?.id as string);
    // Card TW62's second review, finding E: twin_notices says so in words.
    expect(byAgent).toContain("seen by your agent");
    const half = await cli(["notices", ...asDana]);
    expect(half.out).toContain(
      "person:dana: 1 act your agent made for you under your delegated authority, not yet seen by you (1 marked seen by your agent)",
    );
    expect(half.out).toMatch(
      new RegExp(`^ {2}${notice?.id} .*; seen by your agent at \\S+, not yet by you$`, "m"),
    );
    expect((await cli(["twin", "profile", ...asDana])).out).toContain(
      "notice: 1 act your agent made for you under your delegated authority, not yet seen by you (1 seen by your agent) (engram notices)",
    );

    // Dana marks hers seen: her own act, one event, no plan and no agent named.
    const seen = await cli(["notices", "seen", notice?.id as string, ...asDana]);
    expect(seen.code, seen.out + seen.err).toBe(0);
    expect(seen.out).toContain("policy engram/notice/seen");
    expect(seen.out).toContain(`seen: ${notice?.id}  consent-withdraw at ${NOW}`);
    const mark = logEvents(p.db).at(-1);
    expect(mark).toMatchObject({
      policy_id: "engram/notice/seen",
      decision: "allow",
      actor: DANA.id,
      op: "gate",
    });
    expect(mark?.reason).toContain(`marked notice ${notice?.id} seen`);
    expect(mark?.reason).not.toContain("delegated authority");

    const after = await cli(["notices", ...asDana]);
    expect(after.out).toContain("person:dana: 0 acts your agent made for you");
    expect(listed(after.out)).toEqual([]);
    expect((await cli(["twin", "profile", ...asDana])).out).not.toContain("engram notices");
    // A second mark of the same id is refused: it names no notice now.
    const again = await cli(["notices", "seen", notice?.id as string, ...asDana]);
    expect(again.code).toBe(1);
    expect(again.out).toContain("policy engram/notice/unknown");
    // Sam's is still his.
    expect(listed((await cli(["notices", ...asSam])).out)).toHaveLength(1);
  });

  it("refuses an unknown subcommand, a stray positional and a seen mark with no id", async () => {
    const flags = ["--owner", "dana", "--db", join(await tempDir(), "engram.db")];
    const bogus = await cli(["notices", "clear", ...flags]);
    expect(bogus.code).toBe(2);
    expect(bogus.err).toContain("give a subcommand: engram notices [list] | seen <id>");
    const stray = await cli(["notices", "list", testId(1), ...flags]);
    expect(stray.code).toBe(2);
    expect(stray.err).toContain("engram notices list takes no positional argument");
    for (const args of [
      ["notices", "seen"],
      ["notices", "seen", "not-an-id"],
    ]) {
      const r = await cli([...args, ...flags]);
      expect(r.code).toBe(2);
      expect(r.err).toContain(
        "give exactly one notice id, as engram notices list names it: engram notices seen <id>",
      );
    }
  });
});
