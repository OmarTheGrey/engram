// The subject access export and the record of processing (card E9.16). The
// acceptance: `engram export --subject` round-trips (its bundle imports into
// an empty workspace and exports again with the same content), and `engram
// audit ropa` over the fixture log matches the record kept in
// docs/compliance/ropa-medium.txt. Around them: the export goes only to the
// subject, a derived item out of the subject's reach is counted and never
// named, and the record holds no content, id or scope. Synthetic content
// only (AGENTS.md rule 12).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { MemoryItem } from "@engram/core";
import { describe, expect, it } from "vitest";
import { confirmLinkLine, subjectText } from "../src/commands.ts";
import { cli, fixtureCopy, REPO, tempDir } from "./helpers.ts";

const DANA = ["--as", "person:dana", "--member", "person:dana", "--member", "team:platform"];
/** sam reviews in dana's scope and belongs to team:ops, which dana does not. */
const SAM = [
  ...["--as", "person:sam", "--member", "person:dana"],
  ...["--member", "team:platform", "--member", "team:ops"],
];
const OUT_OF_REACH = "CANARY-e916 the ops runbook";
const RECORD = join(REPO, "docs/compliance/ropa-medium.txt");

async function workspace() {
  const root = await tempDir();
  const db = join(await tempDir(), "engram.db");
  return { root, db, store: ["--store", "files", "--root", root, "--owner", "dana", "--db", db] };
}

/** dana's items, one promoted into her team and one into a team she is no member of. */
async function populate(store: string[]) {
  const write = async (...more: string[]) => {
    const r = await cli(["write", ...store, ...DANA, "--json", ...more]);
    expect(r.code, r.err).toBe(0);
    return (JSON.parse(r.out).event as { item_id: string }).item_id;
  };
  await write("--scope", "person:dana", "--content", "Dana prefers short code reviews.");
  const toTeam = await write("--scope", "person:dana", "--content", "Dana deploys on Tuesdays.");
  const toOps = await write("--scope", "person:dana", "--content", OUT_OF_REACH);
  await write("--scope", "team:platform", "--content", "The platform team ships on Thursdays.");
  const promote = async (id: string, to: string) => {
    const r = await cli(["promote", id, "--to", to, ...store, ...SAM, "--review", "--json"]);
    expect(r.code, r.out).toBe(0);
    return (JSON.parse(r.out).item as MemoryItem).id;
  };
  return { team: await promote(toTeam, "team:platform"), ops: await promote(toOps, "team:ops") };
}

const rowsOf = (text: string) =>
  text
    .split("\n")
    .filter((l) => l !== "")
    .slice(1)
    .map(
      (l) => JSON.parse(l) as { item: MemoryItem; events: { op: string }[]; portability: string },
    );

describe("engram export --subject (card E9.16)", () => {
  it("round-trips: the bundle imports into an empty workspace and exports the same content", async () => {
    const a = await workspace();
    const { ops } = await populate(a.store);
    const file = join(await tempDir(), "dana.jsonl");
    const r = await cli([
      "export",
      "--db",
      a.db,
      ...DANA,
      "--subject",
      "person:dana",
      "--out",
      file,
    ]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    const bundle = readFileSync(file, "utf8");
    const rows = rowsOf(bundle);
    expect(rows.length).toBeGreaterThan(0);
    // The report: the bundle's counts and the closure, the ops version counted only.
    expect(r.out).toMatch(/^exported \d+ items with \d+ events as person:dana/);
    expect(r.out).toContain("subject access export for person:dana at 2026-10-25T12:00:00.000Z");
    expect(r.out).toContain("derived items in other scopes: 1\n  1 more out of your reach");
    expect(r.out).toContain("not a certification");
    // The scopes it read, and the note says a retire reason names a successor by the same rule.
    expect(r.out).toContain("  scopes read: person:dana, team:platform\n");
    expect(r.out).toContain("counted otherwise, a retire reason naming a successor included");
    expect(r.out).toContain("not authenticated");
    expect(r.out).toContain("your own items in scopes not read: 0\n");
    // The report never names the ops version, nor any content.
    expect(r.out).not.toContain(ops);
    expect(r.out).not.toContain(OUT_OF_REACH);
    // Finding E9.16, closed by card RD2: the bundle carries the retire event
    // of dana's own source item, which visible.ts shows a member of the
    // scope it left, and its reason names no successor she may not ask for
    // by id. The id is nowhere in the bundle.
    expect(bundle).not.toContain(ops);
    expect(bundle).toContain("superseded by its promotion to a semantic item in team:ops");
    // Into an empty workspace, and out again: the same content.
    const b = await workspace();
    const imported = await cli(["import", file, ...b.store, ...DANA]);
    expect(imported.code, imported.out).toBe(0);
    const again = join(await tempDir(), "again.jsonl");
    const r2 = await cli([
      "export",
      "--db",
      b.db,
      ...DANA,
      "--subject",
      "person:dana",
      "--out",
      again,
    ]);
    expect(r2.code, r2.err).toBe(0);
    const contents = (rs: ReturnType<typeof rowsOf>) => rs.map((x) => x.item.content).sort();
    expect(contents(rowsOf(readFileSync(again, "utf8")))).toEqual(contents(rows));
  });

  it("is the same report for the same log and clock", async () => {
    const a = await workspace();
    await populate(a.store);
    const run = async () => {
      const file = join(await tempDir(), "dana.jsonl");
      const r = await cli([
        "export",
        "--db",
        a.db,
        ...DANA,
        "--subject",
        "person:dana",
        "--out",
        file,
      ]);
      return r.out.replace(file, "<out>").split("\n").slice(1).join("\n");
    };
    expect(await run()).toBe(await run());
  });

  it("goes only to the subject, needs --out, and never runs against a server", async () => {
    const a = await workspace();
    await populate(a.store);
    const file = join(await tempDir(), "x.jsonl");
    const other = await cli([
      "export",
      "--db",
      a.db,
      ...SAM,
      "--subject",
      "person:dana",
      "--out",
      file,
    ]);
    expect(other.code).toBe(2);
    expect(other.err).toMatch(/goes only to the subject/);
    const agent = await cli([
      "export",
      "--db",
      a.db,
      "--as",
      "agent:pi",
      "--subject",
      "agent:pi",
      "--out",
      file,
    ]);
    expect(agent.code).toBe(2);
    expect(agent.err).toMatch(/a person principal/);
    const noOut = await cli(["export", "--db", a.db, ...DANA, "--subject", "person:dana"]);
    expect(noOut.code).toBe(2);
    expect(noOut.err).toMatch(/--subject needs --out/);
    const served = await cli([
      ...["export", "--server", "http://127.0.0.1:9", ...DANA],
      ...["--subject", "person:dana", "--out", file],
    ]);
    expect(served.code).toBe(2);
    expect(served.err).toMatch(/not with --server/);
    // --as defaults to the subject.
    const own = await cli(["export", "--db", a.db, "--subject", "person:dana", "--out", file]);
    expect(own.code, own.err).toBe(0);
    expect(own.out).toContain("as person:dana");
    // With no --member, only the person scope is read, and the report says so.
    expect(own.out).toContain("  scopes read: person:dana\n");
    // The team item dana owns is then accounted for, never silently left out.
    expect(own.out).toMatch(/your own items in scopes not read: [1-9]/);
    // The person level only.
    const team = await cli([
      ...["export", "--db", a.db, ...DANA, "--level", "team"],
      ...["--subject", "person:dana", "--out", file],
    ]);
    expect(team.code).toBe(2);
    expect(team.err).toMatch(/person level/);
  });
});

// Card TW31: every row carries its portability class, computed from what the
// plane recorded; --portable keeps the provided and observed rows only, and
// the subject access export keeps every class.
/**
 * dana's workspace over the synthetic Claude Code memory folder, so four
 * memories come in by adoption; her own statement; sam's statement in her
 * person scope; and her import of a tool result, a model's guess and a
 * line of her own.
 */
async function everyClass() {
  const root = await fixtureCopy();
  const db = join(await tempDir(), "engram.db");
  const store = ["--store", "files", "--root", root, "--owner", "dana", "--db", db];
  const write = async (who: string[], content: string) => {
    const r = await cli([
      "write",
      ...store,
      ...who,
      "--scope",
      "person:dana",
      "--content",
      content,
    ]);
    expect(r.code, r.err).toBe(0);
  };
  // dana's first read adopts the folder's four memories (decision D8).
  const read = await cli(["read", ...store, ...DANA]);
  expect(read.out).toContain("imported 4 of 4 memories: 4 allowed");
  await write(DANA, "Dana prefers short code reviews.");
  await write(SAM, "Sam thinks Dana should own the release notes.");
  const template = JSON.parse(
    (readFileSync(join(REPO, "fixtures/bundles/synthetic-v1.jsonl"), "utf8").split("\n")[1] ??
      "{}") as string,
  ) as { item: MemoryItem };
  const row = (n: number, kind: string, content: string) => ({
    item: {
      ...template.item,
      id: `01950000-0000-7000-8000-00000000b00${n}`,
      content,
      status: "active",
      provenance: {
        ...template.item.provenance,
        kind,
        ...(kind === "model" ? { model: "scripted/m1" } : {}),
      },
    },
    events: [],
  });
  const rows = [
    row(1, "tool", "The build log shows Dana merged 14 changes in October."),
    row(2, "model", "Dana seems to prefer asynchronous reviews."),
    row(3, "user", "Dana keeps her notes in plain text."),
  ];
  const header = {
    format: "engram-bundle",
    version: 1,
    exported_at: "2026-10-20T12:00:00.000Z",
    exported_by: "person:dana",
    policy: "preset.medium v1",
    rows: rows.length,
  };
  const file = join(await tempDir(), "in.jsonl");
  writeFileSync(file, [header, ...rows].map((l) => JSON.stringify(l)).join("\n"), "utf8");
  const imported = await cli(["import", file, ...store, ...DANA]);
  expect(imported.code, imported.out + imported.err).toBe(0);
  return { db, store };
}

// Card GV31's third fix pass: a report a server under --noninterference made
// has no withheld counts; the printer says the named items are all it counts,
// never prints them as the whole.
describe("the subject report without its withheld counts (card GV31)", () => {
  it("says those out of reach are not counted, and counts them where they are given", () => {
    const report = (withheld: number | undefined) =>
      ({
        subject: "person:dana",
        at: "2026-12-21T09:00:00.000Z",
        policy: { id: "preset.medium", version: 1 },
        scopes: { read: ["person:dana"], not_read: 0 },
        items: {
          total: 0,
          by_status: {},
          by_class: {},
          by_level: {},
          by_portability: { provided: 0, observed: 0, inferred: 0, external: 0, adopted: 0 },
        },
        decisions: { total: 0, by_op: {} },
        derived: { shown: [], ...(withheld === undefined ? {} : { withheld }) },
        owned_elsewhere: { shown: [], ...(withheld === undefined ? {} : { withheld }) },
        granted: { shown: ["i1"], ...(withheld === undefined ? {} : { withheld }) },
        own_events_elsewhere: { total: 0, by_op: {} },
        notes: [],
      }) as unknown as Parameters<typeof subjectText>[0];
    const shaped = subjectText(report(undefined));
    expect(shaped).toContain(
      "derived items in other scopes: 0 named; those out of your reach are not counted",
    );
    expect(shaped).toContain("items granted to you outside the bundle: 1 named;");
    expect(shaped).not.toContain("undefined");
    const counted = subjectText(report(2));
    expect(counted).toContain("derived items in other scopes: 2\n");
    expect(counted).toContain("items granted to you outside the bundle: 3\n");
  });
});

// Card GV31's fourth review: twin confirm printed "seq undefined" from a
// server under --noninterference.
describe("twin confirm's link without a seq (card GV31)", () => {
  it("names the statement's event by its seq, or by its time where none is answered", () => {
    const link = { item_id: "i2", proposal_id: "i1", confirmed_at: "2026-12-21T09:00:00.000Z" };
    expect(confirmLinkLine({ ...link, seq: 7 })).toContain(
      "(read from the statement's event, seq 7)",
    );
    expect(confirmLinkLine(link)).toBe(
      "link: i2 states i1 (read from the statement's event, at 2026-12-21T09:00:00.000Z)",
    );
  });
});

describe("portability classes (card TW31)", () => {
  const classesOf = (text: string) => {
    const counts: Record<string, number> = {};
    for (const r of rowsOf(text)) counts[r.portability] = (counts[r.portability] ?? 0) + 1;
    return counts;
  };

  it("the subject export carries every row's class and keeps every class; --portable keeps the provided and observed only", async () => {
    const { db } = await everyClass();
    const subject = join(await tempDir(), "subject.jsonl");
    const s = await cli([
      "export",
      "--db",
      db,
      ...DANA,
      "--subject",
      "person:dana",
      "--out",
      subject,
    ]);
    expect(s.err).toBe("");
    expect(s.code).toBe(0);
    const all = readFileSync(subject, "utf8");
    const header = JSON.parse(all.split("\n")[0] as string);
    expect(header).toMatchObject({ format: "engram-bundle", version: 2, portable: false });
    // Four adopted memories, dana's statement and her own imported line, the
    // imported tool result, the model's guess, and sam's words.
    expect(classesOf(all)).toEqual({
      adopted: 4,
      provided: 2,
      observed: 1,
      inferred: 1,
      external: 1,
    });
    expect(header.classes).toEqual({
      provided: 2,
      observed: 1,
      inferred: 1,
      external: 1,
      adopted: 4,
    });
    const byContent = new Map(rowsOf(all).map((r) => [r.item.content, r.portability]));
    expect(byContent.get("Dana prefers short code reviews.")).toBe("provided");
    expect(byContent.get("Dana keeps her notes in plain text.")).toBe("provided");
    expect(byContent.get("The build log shows Dana merged 14 changes in October.")).toBe(
      "observed",
    );
    expect(byContent.get("Dana seems to prefer asynchronous reviews.")).toBe("inferred");
    expect(byContent.get("Sam thinks Dana should own the release notes.")).toBe("external");
    // The report gains the class column: the bundle counted by class.
    expect(s.out).toContain(
      "by portability class: provided 2, observed 1, inferred 1, external 1, adopted 4",
    );

    const portable = join(await tempDir(), "portable.jsonl");
    const p = await cli(["export", "--db", db, ...DANA, "--portable", "--out", portable]);
    expect(p.err).toBe("");
    expect(p.code).toBe(0);
    const kept = readFileSync(portable, "utf8");
    expect(classesOf(kept)).toEqual({ provided: 2, observed: 1 });
    expect(JSON.parse(kept.split("\n")[0] as string)).toMatchObject({
      version: 2,
      portable: true,
      rows: 3,
      omitted: { provided: 0, observed: 0, inferred: 1, external: 1, adopted: 4 },
    });
    expect(kept).not.toContain("Sam thinks");
    expect(kept).not.toContain("asynchronous reviews");
    // engram export prints a count per class, and what --portable left out.
    expect(p.out).toMatch(/^exported 3 items with \d+ events as person:dana/);
    expect(p.out).toContain("  by portability class: provided 2, observed 1\n");
    expect(p.out).toContain(
      "  left out as not portable: inferred 1, external 1, adopted 4 (--explain names the step that makes an adopted memory yours)\n",
    );
    // The subject access export keeps every class: --portable is refused with it.
    const both = await cli([
      ...["export", "--db", db, ...DANA, "--subject", "person:dana"],
      ...["--portable", "--out", portable],
    ]);
    expect(both.code).toBe(2);
    expect(both.err).toMatch(/a subject access export keeps every class/);
  });

  it("a portable bundle imports again, and its rows are classed anew from what the plane records", async () => {
    const { db } = await everyClass();
    const portable = join(await tempDir(), "portable.jsonl");
    expect((await cli(["export", "--db", db, ...DANA, "--portable", "--out", portable])).code).toBe(
      0,
    );
    const b = await workspace();
    const imported = await cli(["import", portable, ...b.store, ...DANA]);
    expect(imported.code, imported.out + imported.err).toBe(0);
    const again = await cli(["export", "--db", b.db, ...DANA]);
    expect(again.code, again.err).toBe(0);
    // dana's import of her own provided rows is hers; the tool result keeps its kind.
    expect(classesOf(again.out)).toEqual({ provided: 2, observed: 1 });
  });
});

// Card TW31's review fix pass: the round trip never raises a class, each row
// says why it has its class, and --explain lists what --portable left out.
describe("portability classes: the review fix pass (card TW31)", () => {
  const RANK: Record<string, number> = {
    provided: 0,
    observed: 0,
    adopted: 1,
    inferred: 2,
    external: 3,
  };

  it("round-trips a subject bundle with every class equal or lower, never higher", async () => {
    const { db } = await everyClass();
    const first = join(await tempDir(), "first.jsonl");
    const s = await cli([
      "export",
      "--db",
      db,
      ...DANA,
      "--subject",
      "person:dana",
      "--out",
      first,
    ]);
    expect(s.code, s.err).toBe(0);
    const before = new Map(
      rowsOf(readFileSync(first, "utf8")).map((r) => [r.item.content, r.portability]),
    );
    expect(new Set(before.values())).toEqual(
      new Set(["provided", "observed", "inferred", "external", "adopted"]),
    );
    const b = await workspace();
    const imported = await cli(["import", first, ...b.store, ...DANA]);
    expect(imported.code, imported.out + imported.err).toBe(0);
    const again = join(await tempDir(), "again.jsonl");
    const s2 = await cli([
      "export",
      "--db",
      b.db,
      ...DANA,
      "--subject",
      "person:dana",
      "--out",
      again,
    ]);
    expect(s2.code, s2.err).toBe(0);
    const after = rowsOf(readFileSync(again, "utf8"));
    expect(after).toHaveLength(before.size);
    for (const row of after) {
      const was = before.get(row.item.content) as string;
      expect(
        RANK[row.portability],
        `${String(row.item.content)}: ${was} to ${row.portability}`,
      ).toBeGreaterThanOrEqual(RANK[was] as number);
      // An adopted memory and another person's words never come back as the person's own.
      if (was === "adopted" || was === "external") expect(row.portability).toBe(was);
    }
    // And the classes are equal here: the import marked each one it had to.
    expect(after.map((r) => [r.item.content, r.portability]).sort()).toEqual(
      [...before.entries()].sort(),
    );
  });

  it("gives every row a reason, and --portable --explain lists what it left out and the step that makes an adopted memory yours", async () => {
    const { db } = await everyClass();
    const out = join(await tempDir(), "portable.jsonl");
    const p = await cli(["export", "--db", db, ...DANA, "--portable", "--explain", "--out", out]);
    expect(p.code, p.err).toBe(0);
    for (const r of rowsOf(readFileSync(out, "utf8")))
      expect((r as unknown as { portability_reason: string }).portability_reason).toMatch(
        /^(provided|observed): kind \w+; .* at seq \d+/,
      );
    const left = p.out.split("\n").filter((l) => /^ {2}left out [0-9a-f-]{36} /.test(l));
    expect(left).toHaveLength(6);
    expect(
      left.filter((l) =>
        l.includes("(adopted): adopted: kind import; found in a store by adoption at seq "),
      ),
    ).toHaveLength(4);
    expect(left.filter((l) => l.includes("(external):"))).toHaveLength(1);
    expect(left.filter((l) => l.includes("(inferred):"))).toHaveLength(1);
    expect(
      p.out.match(
        /^ {4}next: save its text as a memory of your own: engram write --scope person:dana --content <its text>$/gm,
      ),
    ).toHaveLength(4);
    // No content in what --explain prints.
    expect(p.out).not.toContain("Sam thinks");
    expect(p.out).not.toContain("asynchronous");
    // --explain needs --portable.
    const bare = await cli(["export", "--db", db, ...DANA, "--explain", "--out", out]);
    expect(bare.code).toBe(2);
    expect(bare.err).toMatch(/--explain lists what --portable leaves out/);
  });

  it("an adopted memory's text the person saves as their own is provided, the found record still adopted", async () => {
    const { db, store } = await everyClass();
    const out = join(await tempDir(), "portable.jsonl");
    const first = await cli([
      "export",
      "--db",
      db,
      ...DANA,
      "--portable",
      "--explain",
      "--out",
      out,
    ]);
    const id = (first.out.match(/^ {2}left out (\S+) \(adopted\)/m) ?? [])[1] as string;
    const subject = join(await tempDir(), "subject.jsonl");
    await cli(["export", "--db", db, ...DANA, "--subject", "person:dana", "--out", subject]);
    const content = rowsOf(readFileSync(subject, "utf8")).find((r) => r.item.id === id)?.item
      .content as string;
    // The step --explain names: the memory's text saved as dana's own.
    const saved = await cli([
      "write",
      ...store,
      ...DANA,
      "--scope",
      "person:dana",
      "--content",
      content,
    ]);
    expect(saved.code, saved.out + saved.err).toBe(0);
    const again = await cli(["export", "--db", db, ...DANA, "--portable", "--out", out]);
    expect(again.out).toContain("  by portability class: provided 3, observed 1\n");
    expect(again.out).toContain("  left out as not portable: inferred 1, external 1, adopted 4");
    const kept = rowsOf(readFileSync(out, "utf8"));
    expect(kept.filter((r) => r.item.content === content).map((r) => r.portability)).toEqual([
      "provided",
    ]);
  });
});

describe("engram audit ropa (card E9.16)", () => {
  it("over the fixture log matches the record in docs/compliance", async () => {
    const a = await workspace();
    await populate(a.store);
    const r = await cli(["audit", "ropa", "--policy", "medium", "--db", a.db]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    expect(r.out).toBe(readFileSync(RECORD, "utf8").replace(/\r\n/g, "\n"));
  });

  it("holds no content, id, scope or actor, and --json gives the same record", async () => {
    const a = await workspace();
    const { team, ops } = await populate(a.store);
    const text = await cli(["audit", "ropa", "--policy", "medium", "--db", a.db]);
    const json = await cli(["audit", "ropa", "--policy", "medium", "--db", a.db, "--json"]);
    expect(json.code).toBe(0);
    const record = JSON.parse(json.out);
    expect(record.format).toBe("engram-ropa/1");
    expect(record.levels.map((l: { level: string }) => l.level)).toEqual([
      "person",
      "role",
      "team",
      "org",
    ]);
    for (const out of [text.out, json.out])
      for (const leak of [OUT_OF_REACH, "Dana", team, ops, "person:dana", "person:sam", "team:ops"])
        expect(out).not.toContain(leak);
  });

  it("without --db gives the policy only, and refuses a log that does not exist", async () => {
    const r = await cli(["audit", "ropa", "--policy", "strict"]);
    expect(r.code).toBe(0);
    expect(r.out).not.toContain("  items:");
    const missing = await cli(["audit", "ropa", "--db", join(await tempDir(), "none.db")]);
    expect(missing.code).toBe(1);
    expect(missing.err).toMatch(/no event log/);
  });
});
