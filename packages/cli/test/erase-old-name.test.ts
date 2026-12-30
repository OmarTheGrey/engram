// Card GV72: a person an older log names by an id no call takes any more is
// exported and erased from the command line, which carries no half of a
// surrogate pair: the id is given in double quotes, as JSON writes it. The
// look-alike a terminal would print in its place is never taken for them, and
// every other command refuses either by name.
import { join } from "node:path";
import { allEvents, openSqlite } from "@engram/core";
import { describe, expect, it } from "vitest";
import { writtenBefore } from "../../core/test/helpers/older-log.ts";
import { item } from "../../core/test/unit/plane/helpers.ts";
import { cli, tempDir } from "./helpers.ts";

const LONE = "person:a\ud83d";
const MARK = "person:a\ufffd";
const id = (n: number) => `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`;

/** A workspace whose log an older plane wrote for both: a team note and an item in a role, each. */
async function olderWorkspace() {
  const dir = await tempDir();
  const db = join(dir, "engram.db");
  const store = ["--root", await tempDir(), "--owner", "dana", "--db", db];
  expect((await cli(["write", ...store, "--content", "a note of dana's"])).code).toBe(0);
  const log = openSqlite(db);
  let n = 900;
  for (const [k, owner] of [
    [10, LONE],
    [20, MARK],
  ] as const)
    for (const [i, scope] of ["team:x", "role:lead"].entries())
      writtenBefore(
        log,
        () => id(++n),
        item(k + i, { owner, scope, content: `theirs ${k + i}` }),
        owner,
      );
  const events = allEvents(log).length;
  log.close();
  return { store, db, events };
}
const owners = (db: string) => {
  const log = openSqlite(db);
  const rows = log.prepare("SELECT body FROM items ORDER BY id").all();
  log.close();
  return Object.fromEntries(
    rows.map((r) => JSON.parse(String(r.body))).map((i) => [Number(i.id.slice(-3)), i.owner]),
  );
};
const quoted = (who: string) => JSON.stringify(who);

describe("a person an older log names by a broken id, at the command line", () => {
  it("is exported by that id in quotes, and only their own memory with it", async () => {
    const { db } = await olderWorkspace();
    for (const [who, mine] of [
      [LONE, [10, 11]],
      [MARK, [20, 21]],
    ] as const) {
      const got = await cli([
        ...["export", "--db", db, "--as", quoted(who)],
        ...["--member", "team:x", "--member", "role:lead"],
      ]);
      expect(got.code, got.err).toBe(0);
      const rows = got.out
        .split("\n")
        .filter((l) => l.startsWith("{"))
        .map((l) => JSON.parse(l))
        .filter((l) => l.item !== undefined);
      expect(rows.map((r) => Number(r.item.id.slice(-3))).sort()).toEqual(mine);
    }
  });

  it("is offboarded by it, and the look-alike is left whole", async () => {
    const { store, db } = await olderWorkspace();
    const erase = (person: string) =>
      cli([
        ...["erase", "--person", person, ...store, "--handover", "role:lead=person:sam"],
        ...["--as", "person:admin", "--member", person, "--member", "role:lead"],
      ]);
    const got = await erase(quoted(LONE));
    expect(got.code, got.out + got.err).toBe(0);
    expect(owners(db)).toMatchObject({ 10: LONE, 11: "person:sam", 20: MARK, 21: MARK });
    // One no log holds, and text that only begins with a quote.
    const none = await erase(quoted("person:b\ud83d"));
    expect(none.code).not.toBe(0);
    expect(none.err).toMatch(/not a person scope|half of a surrogate pair/);
    expect((await erase('"person:a')).err).toMatch(/begins with a quote but is no JSON string/);
    expect(owners(db)[21]).toBe(MARK);
  });

  it("is refused by every other command, by name, with nothing recorded", async () => {
    const { store, db, events } = await olderWorkspace();
    for (const args of [
      ["read"],
      ["guard", "theirs"],
      ["write", "--content", "x"],
      ["grants", id(10), "--add", "person:sam,class=semantic,expires=2027-06-01T00:00:00Z"],
      ["scopes"],
    ]) {
      const got = await cli([...args, ...store, "--as", MARK, "--member", "team:x"]);
      expect([args[0], got.code === 0]).toEqual([args[0], false]);
      expect(got.err).toMatch(/--as holds U\+FFFD/);
    }
    const log = openSqlite(db);
    expect(allEvents(log)).toHaveLength(events);
    log.close();
  });
});
