// Card TW7 at the CLI: `engram write --facet --key` is the keyed write
// (POST /twin/facts) by default. The person's new value closes the slot's
// open fact at its start, each close its own event; the same value writes
// nothing and exits 1; `--keep-both` is card TW6's plain write beside it;
// `--replaces` names a list-valued slot's fact to close; flags that do not
// belong together are usage errors before anything is sent.
import { describe, expect, it } from "vitest";
import { cli, logEvents, tempDir } from "./helpers.ts";

const T1 = "2026-10-01T09:00:00.000Z";
const T2 = "2026-11-01T09:00:00.000Z";
const T3 = "2026-11-02T09:00:00.000Z";

async function workspace() {
  const dir = await tempDir();
  const root = await tempDir();
  return ["--root", root, "--owner", "dana", "--db", `${dir}/engram.db`];
}
const at = (t: string) => ["--at", t, "--test-clock"];
const meetings = (value: string) => [
  ...["write", "--facet", "preferences", "--key", "meetings", "--content", value],
];

describe("engram write --facet --key, the keyed write", () => {
  it("supersedes the slot's open fact: one write, one close, each an allowed event", async () => {
    const ws = await workspace();
    const first = await cli([...meetings("mornings"), ...ws, ...at(T1), "--json"]);
    expect(first.code, first.err).toBe(0);
    const a = JSON.parse(first.out) as { outcome: string; item: { id: string } };
    expect(a.outcome).toBe("appended");
    const second = await cli([...meetings("afternoons"), ...ws, ...at(T2)]);
    expect(second.code, second.err).toBe(0);
    expect(second.out).toContain(
      "keyed write in the slot of person:dana in person:dana, facet preferences, key meetings (single-valued): superseded",
    );
    expect(second.out).toContain(`close ${a.item.id}: allow`);
    expect(second.out).toContain(`valid to ${T2}`);
    expect(second.out).toMatch(/open in the slot now: \S+/);
    const events = await logEvents(ws[5] as string);
    const closes = events.filter((e) => e.item_id === a.item.id && e.decision === "allow");
    expect(closes.map((e) => e.item?.valid_to)).toEqual([null, T2]);
  });

  it("the same value writes nothing and exits 0, naming the fact; --keep-both writes beside it", async () => {
    const ws = await workspace();
    const first = await cli([...meetings("mornings"), ...ws, ...at(T1), "--json"]);
    const id = (JSON.parse(first.out) as { item: { id: string } }).item.id;
    // Card TW7's review fix pass, finding 6: an unchanged value is a success with no event.
    const same = await cli([...meetings("mornings"), ...ws, ...at(T2)]);
    expect(same.code).toBe(0);
    expect(same.out).toContain(
      `unchanged: your fact ${id} already holds this value; nothing was written`,
    );
    const both = await cli([...meetings("afternoons"), "--keep-both", ...ws, ...at(T2)]);
    expect(both.code, both.err).toBe(0);
    expect(both.out).not.toContain("keyed write");
    const read = await cli(["read", ...ws, ...at(T3), "--json"]);
    expect((JSON.parse(read.out) as { returned: number }).returned).toBe(2);
  });

  it("--replaces closes one fact of a list-valued slot", async () => {
    const ws = await workspace();
    const skill = (v: string) => [
      ...["write", "--facet", "expertise", "--key", "work_skills", "--content", v, "--json"],
    ];
    const ts = JSON.parse((await cli([...skill("TypeScript"), ...ws, ...at(T1)])).out);
    const rust = JSON.parse((await cli([...skill("Rust"), ...ws, ...at(T2)])).out);
    expect(rust.outcome).toBe("appended");
    const go = await cli([...skill("Go"), "--replaces", ts.item.id, ...ws, ...at(T3)]);
    expect(go.code, go.err).toBe(0);
    const g = JSON.parse(go.out);
    expect(g.outcome).toBe("superseded");
    expect(g.closes.map((c: { item_id: string }) => c.item_id)).toEqual([ts.item.id]);
    expect([...g.open].sort()).toEqual([rust.item.id, g.item.id].sort());
  });

  it("refuses flags that do not belong together before anything is sent", async () => {
    const ws = await workspace();
    for (const [args, message] of [
      [["write", "--content", "x", "--keep-both"], /--keep-both takes --facet and --key/],
      [
        ["write", "--content", "x", "--replaces", "01920000-0000-7000-8000-0000000c0001"],
        /--replaces takes --facet/,
      ],
      [
        [...meetings("x"), "--keep-both", "--replaces", "01920000-0000-7000-8000-0000000c0001"],
        /not both/,
      ],
      [[...meetings("x"), "--replaces", "nope"], /--replaces nope: expected the id of a fact/],
    ] as const) {
      const r = await cli([...args, ...ws]);
      expect(r.code, JSON.stringify(args)).toBe(2);
      expect(r.err).toMatch(message);
    }
  });
});
