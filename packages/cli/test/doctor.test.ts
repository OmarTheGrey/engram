// `engram doctor` (card E0.4): every check passes on this checkout, and each
// one fails when the thing it checks is removed or broken. Checks that read
// the repository run against a copy of the files they read, so a test can
// break one without touching the checkout.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, utimesSync } from "node:fs";
import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createFakeAdapter, createLettaAdapter, createMcpMemoryAdapter } from "@engram/adapters";
import {
  type Adapter,
  adoptStoreItems,
  allEvents,
  loadPreset,
  type MemoryItem,
  migrate,
  openSqlite,
  readDigestKeyring,
} from "@engram/core";
import { DISCLOSURES, ROUTES } from "@engram/server";
import { describe, expect, it } from "vitest";
import {
  BENCH_FIXTURES,
  checkDurabilityMode,
  checkLettaAdapter,
  checkLocalModels,
  checkMcpMemoryAdapter,
  checkMem0Adapter,
  DEPS,
  LOCAL_MODELS,
  PINS,
  PROVIDER_KEYS,
  parsePins,
} from "../src/doctor.ts";
import { run } from "../src/run.ts";
import { cli, FIXTURE, NOW, REPO, readArgs, tempDir, testId } from "./helpers.ts";
import {
  freshDatabase,
  hasLogTables,
  PG_PASSWORD,
  PG_PASSWORD_ENCODED,
  postgresTarget,
} from "./postgres.ts";

/** A copy of exactly the repository files doctor reads. */
async function repoCopy(): Promise<string> {
  const dir = await tempDir();
  const copy = (rel: string) => cp(join(REPO, rel), join(dir, rel), { recursive: true });
  await copy(PINS);
  await copy(DEPS);
  await copy(PROVIDER_KEYS);
  await copy(BENCH_FIXTURES);
  for (const pkg of readdirSync(join(REPO, "packages"))) {
    const manifest = join("packages", pkg, "package.json");
    if (!existsSync(join(REPO, manifest))) continue;
    await copy(manifest);
    const pi = join("packages", pkg, "node_modules", "@earendil-works");
    if (!existsSync(join(REPO, pi))) continue;
    for (const name of readdirSync(join(REPO, pi))) await copy(join(pi, name, "package.json"));
  }
  return dir;
}

const edit = async (file: string, from: string | RegExp, to: string) => {
  const text = readFileSync(file, "utf8");
  const next = text.replace(from, to);
  expect(next).not.toBe(text);
  await writeFile(file, next);
};

/**
 * PINS.md with MEM-INV-Bench's row moved from the pinned table to the
 * candidates table, where it stood before the pre-registration's v1 draft
 * registered it, so the candidate path stays tested on a real row.
 */
const asCandidate = (text: string): string => {
  const lines = text.split("\n");
  const at = lines.findIndex((l) => l.startsWith("| MEM-INV-Bench |"));
  expect(at).toBeGreaterThan(0);
  const [row] = lines.splice(at, 1);
  const heading = lines.findIndex((l) => l.startsWith("## Candidates checked, not registered"));
  const rule = lines.findIndex((l, i) => i > heading && l.startsWith("|---"));
  expect(heading > 0 && rule > heading).toBe(true);
  lines.splice(rule + 1, 0, row as string);
  return lines.join("\n");
};

/** Doctor with a fresh log path and the given options. */
const doctor = async (opts: Parameters<typeof cli>[1] = {}, ...args: string[]) =>
  cli(["doctor", "--db", join(await tempDir(), "e.db"), ...args], opts);

describe("engram doctor on this checkout", () => {
  it("passes every check with no log yet, a preset and a readable root, and creates nothing", async () => {
    const db = join(await tempDir(), "engram.db");
    const { code, out } = await cli(["doctor", "--db", db, "--root", FIXTURE]);
    expect(out).toMatch(/^ok\s+log\s+sqlite .*no log yet; the first read or write creates it/m);
    expect(existsSync(db)).toBe(false);
    expect(out).toMatch(/^ok\s+policy\s+preset\.medium v1/m);
    expect(out).toMatch(/^ok\s+store\s+.*is a readable folder/m);
    expect(out).toMatch(/^ok\s+adapter files\s+.*4 memories listed through the plane, 4 admitted/m);
    expect(out).toMatch(/^ok\s+adapter mem0\s+in-memory Mem0 with the hashing embedder/m);
    expect(out).toMatch(
      /^ok\s+adapter letta\s+git version .*a MemFS repository in a temporary folder: a write and a read round-trip through the plane, one commit, and a delete, offline/m,
    );
    expect(out).toMatch(
      /^ok\s+adapter mcp-mem\s+the MCP memory server's JSONL file in a temporary folder: a write and a read round-trip through the plane, another client's line kept byte for byte, and a delete, offline/m,
    );
    expect(out).toMatch(/^ok\s+provider keys\s+none of \d+ key variables for \d+ providers/m);
    expect(out).toMatch(/^ok\s+benchmark pins\s+.*6 benchmarks, 6 pinned; .*gatemem 24 lines/m);
    expect(out).toMatch(/^ok\s+pi pin\s+pi-ai 1\.3\.0, pi-coding-agent 1\.3\.0/m);
    expect(out).toMatch(/^ok\s+node\s+Node \d+/m);
    expect(out).toContain("doctor: all checks passed");
    expect(code).toBe(0);
  });

  it("reports an up-to-date log that a read created, naming the backend", async () => {
    const db = join(await tempDir(), "engram.db");
    await cli(readArgs(db));
    const { out } = await cli(["doctor", "--db", db]);
    expect(out).toMatch(/^ok\s+log\s+sqlite .*engram\.db: opens; up to date/m);
  });

  // Card E2.16 review (finding E2.16-2): the log's digest key, never the key itself.
  it("digest key: a log with plain notes from before the key, then keyed by a surface's open, the plain notes counted and not gated again", async () => {
    const dir = await tempDir();
    const db = join(dir, "engram.db");
    // A log adopted without a key, as before card E2.16: two plain notes.
    const raw = openSqlite(db);
    migrate(raw);
    const store = createFakeAdapter();
    for (const n of [1, 2])
      await store.write({
        id: testId(900 + n),
        class: "semantic",
        scope: "person:dana",
        owner: "person:dana",
        content: `pin ${4800 + n}`,
        provenance: {
          kind: "user",
          ref: "doc/1",
          hash: `sha256:${"0".repeat(64)}`,
          actor: "person:dana",
        },
        confidence: 0.9,
        valid_from: NOW,
        valid_to: null,
        ttl: null,
        grants: [],
        version: 1,
        lineage: [],
        status: "active",
        store_ref: null,
        schema_version: 1,
      } as MemoryItem);
    const eve = { id: "person:eve", level: "person" as const, memberships: ["person:eve"] };
    let k = 0;
    const deps = {
      db: raw,
      adapter: store,
      policy: loadPreset("medium"),
      newId: () => testId(++k),
    };
    expect((await adoptStoreItems(deps, eve, "person:dana", NOW)).denied).toBe(2);
    raw.close();
    const before = await cli(["doctor", "--db", db]);
    expect(before.out).toMatch(
      /^ok\s+digest key\s+no key yet; the next open by a surface makes one; 2 adoption notes from before the key still a plain sha256, confirmable for good/m,
    );
    // A surface opens the log: the key is made, and the old notes still match.
    expect((await cli(readArgs(db))).code).toBe(0);
    const after = await cli(["doctor", "--db", db]);
    const keyed = /^ok\s+digest key\s+keyed: key ([0-9a-f]{8}), held in the log unwrapped; /m.exec(
      after.out,
    );
    expect(keyed, after.out).not.toBeNull();
    expect(after.out).toMatch(/2 adoption notes from before the key still a plain sha256/);
    const again = openSqlite(db);
    try {
      const ring = readDigestKeyring(again);
      expect(ring?.current.id).toBe(keyed?.[1]);
      expect(after.out).not.toContain(Buffer.from(ring?.current.key ?? []).toString("hex"));
      const count = allEvents(again).length;
      expect(
        (await adoptStoreItems({ ...deps, db: again, digest: ring }, eve, "person:dana", NOW))
          .denied,
      ).toBe(0);
      expect(allEvents(again)).toHaveLength(count);
    } finally {
      again.close();
    }
  });

  it("looks for the default log under the home folder and does not create it", async () => {
    const home = await tempDir();
    const { out } = await cli(["doctor"], { home });
    expect(out).toContain(join(home, ".engram", "engram.db"));
    expect(existsSync(join(home, ".engram"))).toBe(false);
  });

  it("reports --json with one entry per check", async () => {
    const { out } = await doctor({}, "--json");
    const report = JSON.parse(out) as { checks: { name: string }[]; failed: number };
    expect(report.checks.map((c) => c.name)).toEqual([
      "log",
      "digest key",
      // Card GV5.
      "text index",
      // Card GV59d3.
      "store stamps",
      // Card GV21.
      "writer lease",
      // Card GV6.
      "durability",
      "operator key",
      "policy",
      "store",
      "adapter files",
      "adapter mem0",
      "adapter letta",
      "adapter mcp-mem",
      "provider keys",
      "benchmark pins",
      "pi pin",
      "local model",
      "node",
      "harness memory",
      "serve",
      // Card GV36.
      "gateway",
    ]);
    expect(report.failed).toBe(0);
  });

  // Card GV31: the declared list, only when asked for, in text and in JSON.
  it("prints the declared list with --disclosure, every route once at least, and nothing of it without", async () => {
    const plain = await doctor({});
    expect(plain.out).not.toContain("declared list");
    const text = await doctor({}, "--disclosure");
    expect(text.code).toBe(0);
    expect(text.out).toMatch(/^declared list \(card GV31, ADR 0047's amendment\): \d+ fields/m);
    expect(text.out).toMatch(
      /^ {2}read \*\*\.seq: removed under --noninterference; an event's seq/m,
    );
    expect(text.out).toMatch(
      /^ {2}write retention\[\]\.item_id \(unread-scope\): answered null under --noninterference/m,
    );
    // Card GV31's third fix pass: core words the plan without its seq under the option.
    expect(text.out).toMatch(
      /^ {2}actsPlan plan: worded without it by core under --noninterference/m,
    );
    expect(text.out).toMatch(/^\d+ of them no pair of the property reaches, each saying why$/m);
    expect(text.out).toContain("what does not work under --noninterference:");
    expect(text.out).toMatch(
      /^ {2}events events \(seq-addressed\): refused under --noninterference/m,
    );
    expect(text.out).toMatch(/^ {2}health: nothing declared/m);
    for (const route of ROUTES)
      expect(text.out, route.id).toMatch(new RegExp(`^  ${route.id}[ :]`, "m"));
    const json = JSON.parse((await doctor({}, "--json", "--disclosure")).out) as {
      disclosure: { route: string; field: string; under: string; reason: string }[];
    };
    expect(json.disclosure).toEqual(DISCLOSURES);
    expect(
      (json as unknown as { noninterference_limits: string[] }).noninterference_limits.length,
    ).toBeGreaterThan(3);
    expect(JSON.parse((await doctor({}, "--json")).out)).not.toHaveProperty("disclosure");
    // Four runs of every check: more than the shared 30 seconds on a busy machine.
  }, 180_000);
});

const pg = postgresTarget();

describe.skipIf(!("url" in pg))("engram doctor on Postgres (embedded)", () => {
  const admin = "url" in pg ? pg.url : "";

  it("connects to a database with no log, reports it and creates no table", async () => {
    const url = freshDatabase(admin, "doctor");
    const { code, out } = await cli(["doctor", "--db", url]);
    expect(out).toMatch(
      /^ok\s+log\s+postgres postgres:\/\/\*\*\*@\S+: connects, no log yet; the first read or write creates it/m,
    );
    expect(out).not.toContain(PG_PASSWORD);
    expect(out).not.toContain(PG_PASSWORD_ENCODED);
    expect(code).toBe(0);
    expect(hasLogTables(url)).toBe(false);
  });

  it("reports the log a write created as up to date", async () => {
    const url = freshDatabase(admin, "doctorlog");
    const root = await tempDir();
    const w = await cli([
      "write",
      "--root",
      root,
      "--owner",
      "dana",
      "--content",
      "x",
      "--db",
      url,
    ]);
    expect(w.code).toBe(0);
    const { out } = await cli(["doctor"], { env: { ENGRAM_DB_URL: url } });
    expect(out).toMatch(/^ok\s+log\s+postgres \S+: opens; up to date/m);
    expect(out).not.toContain(PG_PASSWORD);
    expect(out).not.toContain(PG_PASSWORD_ENCODED);
  });

  it("two surfaces' opens of one Postgres log share its one digest key (card E2.16)", async () => {
    const url = freshDatabase(admin, "doctordigest");
    const root = await tempDir();
    const write = (content: string) =>
      cli(["write", "--root", root, "--owner", "dana", "--content", content, "--db", url]);
    expect((await write("one")).code).toBe(0);
    const first = /keyed: key ([0-9a-f]{8})/.exec((await cli(["doctor", "--db", url])).out);
    expect(first).not.toBeNull();
    expect((await write("two")).code).toBe(0);
    const { out } = await cli(["doctor", "--db", url]);
    expect(out).toContain(`keyed: key ${first?.[1]}, held in the log unwrapped; `);
    expect(out).not.toMatch(/\(\d+ keys\)/);
  });
});

describe("engram doctor, each check red", () => {
  it("log: an unreachable Postgres fails, named by its redacted label, never its password", async () => {
    // Port 1 on loopback: nothing listens, so the connection is refused at once.
    const url = "postgres://engram:hunter2@127.0.0.1:1/engram";
    const viaFlag = await cli(["doctor", "--db", url]);
    expect(viaFlag.out).toMatch(
      /^fail\s+log\s+postgres postgres:\/\/\*\*\*@127\.0\.0\.1:1\/engram: /m,
    );
    expect(viaFlag.out).not.toContain("hunter2");
    expect(viaFlag.code).toBe(1);
    const viaEnv = await cli(["doctor"], { env: { ENGRAM_DB_URL: url } });
    expect(viaEnv.out).toMatch(/^fail\s+log\s+postgres postgres:/m);
    expect(viaEnv.out).not.toContain("hunter2");
  });

  it("policy: a file that does not validate fails, naming the line", async () => {
    const dir = await tempDir();
    const policy = join(dir, "bad.yaml");
    await writeFile(policy, "id: broken\nversion: 1\n");
    const { code, out } = await doctor({}, "--policy", policy);
    expect(out).toMatch(/^fail\s+policy\s+.*bad\.yaml:\d+:\d+/m);
    expect(out).toContain("doctor: 1 check failed");
    expect(code).toBe(1);
  });

  it("store and adapter files: a root that does not exist fails both", async () => {
    const { code, out } = await doctor({}, "--root", join(await tempDir(), "nowhere"));
    expect(out).toMatch(/^fail\s+store\s/m);
    expect(out).toMatch(/^fail\s+adapter files\s/m);
    expect(code).toBe(1);
  });

  it("store and adapter files: skipped when no root is given", async () => {
    const { out } = await doctor();
    expect(out).toMatch(/^skip\s+store\s+no --root given/m);
    expect(out).toMatch(/^skip\s+adapter files\s+no --root given/m);
  });

  it("adapter mem0: fails when the store loses what the plane wrote", async () => {
    const forgetful = (): Promise<Adapter> => {
      const fake = createFakeAdapter({ name: "mem0" });
      return Promise.resolve({ ...fake, list: async () => [], search: async () => [] });
    };
    let n = 0;
    const [status, detail] = await checkMem0Adapter(NOW, () => testId(900 + ++n), forgetful);
    expect(status).toBe("fail");
    expect(detail).toContain("a read did not return it");
  });

  it("adapter mem0: passes on the fake store, so the red case is the store and not the probe", async () => {
    let n = 0;
    const [status] = await checkMem0Adapter(
      NOW,
      () => testId(950 + ++n),
      () => Promise.resolve(createFakeAdapter({ name: "mem0" })),
    );
    expect(status).toBe("ok");
  });

  it("adapter letta: fails when git is not on the path", async () => {
    const saved = process.env.PATH;
    process.env.PATH = "";
    try {
      let n = 0;
      const [status, detail] = await checkLettaAdapter(NOW, () => testId(960 + ++n));
      expect(status).toBe("fail");
      expect(detail).toContain("git executable is not on the path");
    } finally {
      process.env.PATH = saved;
    }
  });

  it("adapter letta: fails when the repository keeps an item it was asked to delete", async () => {
    let n = 0;
    const [status, detail] = await checkLettaAdapter(
      NOW,
      () => testId(970 + ++n),
      async (root) => {
        const letta = await createLettaAdapter({ root });
        return Object.assign(Object.create(letta) as Adapter, {
          delete: async () => undefined,
          deleteIf: async () => "deleted" as const,
        });
      },
    );
    expect(status).toBe("fail");
    expect(detail).toContain("deleted but a read still returns it");
  });

  it("adapter letta: fails when a write leaves no commit behind", async () => {
    let n = 0;
    const [status, detail] = await checkLettaAdapter(
      NOW,
      () => testId(980 + ++n),
      async (root) => {
        const letta = await createLettaAdapter({ root });
        return Object.assign(Object.create(letta) as Adapter, { history: async () => [] });
      },
    );
    expect(status).toBe("fail");
    expect(detail).toContain("0 versions in git");
  });

  it("adapter mcp-mem: fails when the file keeps an item it was asked to delete", async () => {
    let n = 0;
    const [status, detail] = await checkMcpMemoryAdapter(
      NOW,
      () => testId(990 + ++n),
      (file) => {
        const inner = createMcpMemoryAdapter({ file, owner: "doctor" });
        return Object.assign(Object.create(inner) as Adapter, {
          delete: async () => undefined,
          deleteIf: async () => "deleted" as const,
        });
      },
    );
    expect(status).toBe("fail");
    expect(detail).toContain("deleted but a read still returns it");
  });

  it("adapter mcp-mem: fails when a write drops another client's line", async () => {
    let n = 0;
    const [status, detail] = await checkMcpMemoryAdapter(
      NOW,
      () => testId(995 + ++n),
      (file) => {
        const inner = createMcpMemoryAdapter({ file, owner: "doctor" });
        return Object.assign(Object.create(inner) as Adapter, {
          write: async (item: MemoryItem) => {
            await writeFile(file, "");
            return inner.write(item);
          },
        });
      },
    );
    expect(status).toBe("fail");
    expect(detail).toContain("did not keep the other client's line byte for byte");
  });

  it("provider keys: names a set key and its provider, never its value", async () => {
    const secret = "sk-ant-doctor-test-value";
    const { out } = await doctor({ env: { ANTHROPIC_API_KEY: secret } });
    expect(out).toMatch(
      /^ok\s+provider keys\s+set: ANTHROPIC_API_KEY \(anthropic\); values not read/m,
    );
    expect(out).not.toContain(secret);
  });

  it("provider keys: fails when the generated name list is missing", async () => {
    const repo = await repoCopy();
    await rm(join(repo, PROVIDER_KEYS));
    const { code, out } = await doctor({ repo });
    expect(out).toMatch(/^fail\s+provider keys\s+.*provider-keys\.json: missing; run make api/m);
    expect(code).toBe(1);
  });

  it("the repository copy passes, so each red case below is its one edit", async () => {
    const { code, out } = await doctor({ repo: await repoCopy() });
    expect(out).toContain("doctor: all checks passed");
    expect(code).toBe(0);
  });

  it("benchmark pins: fails when PINS.md is missing", async () => {
    const repo = await repoCopy();
    await rm(join(repo, PINS));
    const { out } = await doctor({ repo });
    expect(out).toMatch(/^fail\s+benchmark pins\s+packages\/bench\/PINS\.md is missing/m);
  });

  it("benchmark pins: fails when the pin moves away from the commit the fixture was vendored at", async () => {
    const repo = await repoCopy();
    await edit(join(repo, PINS), "a983828b3bb7565e16e25ac8cdc2fc1982633b0b", "0".repeat(40));
    const { out } = await doctor({ repo });
    expect(out).toMatch(
      /^fail\s+benchmark pins\s+fixtures\/bench\/gatemem was vendored at a983828/m,
    );
  });

  it("benchmark pins: fails when a vendored line no longer matches its manifest hash", async () => {
    const repo = await repoCopy();
    const file = join(repo, BENCH_FIXTURES, "gatemem", "office", "checkpoints.jsonl");
    await edit(file, /"query_text": ?"/, '"query_text":"edited ');
    const { out } = await doctor({ repo });
    expect(out).toMatch(
      /^fail\s+benchmark pins\s+fixtures\/bench\/gatemem\/office\/checkpoints\.jsonl does not match/m,
    );
  });

  it("benchmark pins: only the registered table counts, not a later candidates table", async () => {
    const repo = await repoCopy();
    const file = join(repo, PINS);
    const original = parsePins(readFileSync(file, "utf8"));
    await writeFile(
      file,
      `${readFileSync(file, "utf8")}
## Candidates checked, not registered

| benchmark | paper | repository | pinned commit | checked | status |
|---|---|---|---|---|---|
| MEM-INV-Bench | arXiv 2606.24322 | https://example.org/mem-inv | \`${"a".repeat(40)}\` | 2026-10-30 | released |
| Other | arXiv 0000.00000 | none | none | 2026-10-30 | none |
`,
    );
    expect(parsePins(readFileSync(file, "utf8"))).toEqual(original);
    const { out } = await doctor({ repo });
    const pinned = original.filter((r) => r.commit !== undefined).length;
    expect(out).toMatch(
      new RegExp(
        `^ok\\s+benchmark pins\\s+\\S+: ${original.length} benchmarks, ${pinned} pinned`,
        "m",
      ),
    );
  });

  it("benchmark pins: a released benchmark without a commit does not parse", () => {
    const text = readFileSync(join(REPO, PINS), "utf8").replace(
      "`9e0b455f4ef0e2ab8f2e582289761153549043fc`",
      "unknown",
    );
    expect(() => parsePins(text)).toThrow(
      /LongMemEval is released but has no 40-hex pinned commit/,
    );
  });

  it("benchmark pins: MEM-INV-Bench's fixture is checked against its pin, a registered row since the v1 draft", async () => {
    const { out } = await doctor({ repo: REPO });
    expect(out).toMatch(
      /^ok\s+benchmark pins\s+.*6 benchmarks, 6 pinned; .*mem-inv-bench \d+ lines at cf3c9a4(?! \(candidate)/m,
    );
  });

  it("benchmark pins: fails when MEM-INV-Bench's pin moves away from the commit its fixture was vendored at", async () => {
    const repo = await repoCopy();
    await edit(
      join(repo, PINS),
      "`cf3c9a4ca9f0478000d6aa26eb268b875232d34b`",
      `\`${"b".repeat(40)}\``,
    );
    const { out } = await doctor({ repo });
    expect(out).toMatch(
      /^fail\s+benchmark pins\s+fixtures\/bench\/mem-inv-bench was vendored at cf3c9a4\S*, \S+ pins b{40}/m,
    );
  });

  it("benchmark pins: a candidate's fixture is checked against the commit of its check, and is not a pin", async () => {
    const repo = await repoCopy();
    const file = join(repo, PINS);
    await writeFile(file, asCandidate(readFileSync(file, "utf8")));
    const { out } = await doctor({ repo });
    expect(out).toMatch(
      /^ok\s+benchmark pins\s+.*5 benchmarks, 5 pinned; .*mem-inv-bench \d+ lines at cf3c9a4 \(candidate, not registered\)/m,
    );
  });

  it("benchmark pins: fails when the MEM-INV-Bench fixture's line no longer matches its manifest hash", async () => {
    const repo = await repoCopy();
    await edit(
      join(repo, BENCH_FIXTURES, "mem-inv-bench", "cases.jsonl"),
      /"task": "/,
      '"task": "x',
    );
    const { out } = await doctor({ repo });
    expect(out).toMatch(
      /^fail\s+benchmark pins\s+fixtures\/bench\/mem-inv-bench\/cases\.jsonl does not match/m,
    );
  });

  it("benchmark pins: fails when the scripts or the goldens of the MEM-INV-Bench fixture change", async () => {
    for (const name of ["script.json", "probe-script.json", "upstream-golden.json"]) {
      const repo = await repoCopy();
      await edit(join(repo, BENCH_FIXTURES, "mem-inv-bench", name), /"/, '"x');
      const { out } = await doctor({ repo });
      expect(out, name).toMatch(
        new RegExp(
          `^fail\\s+benchmark pins\\s+fixtures/bench/mem-inv-bench/${name.replace(".", "\\.")} does not match`,
          "m",
        ),
      );
    }
  });

  it("benchmark pins: a manifest with both `files` and `selection` has both checked", async () => {
    const repo = await repoCopy();
    const manifest = join(repo, BENCH_FIXTURES, "gatemem", "manifest.json");
    const value = JSON.parse(readFileSync(manifest, "utf8")) as Record<string, unknown>;
    await writeFile(manifest, JSON.stringify({ ...value, files: {} }, null, 2));
    const file = join(repo, BENCH_FIXTURES, "gatemem", "office", "checkpoints.jsonl");
    await edit(file, /"query_text": ?"/, '"query_text":"edited ');
    const { out } = await doctor({ repo });
    expect(out).toMatch(
      /^fail\s+benchmark pins\s+fixtures\/bench\/gatemem\/office\/checkpoints\.jsonl does not match/m,
    );
  });

  it("benchmark pins: fails when the candidate's recorded commit moves away from the fixture's", async () => {
    const repo = await repoCopy();
    const file = join(repo, PINS);
    await writeFile(file, asCandidate(readFileSync(file, "utf8")));
    await edit(file, "`cf3c9a4ca9f0478000d6aa26eb268b875232d34b`", `\`${"b".repeat(40)}\``);
    const { out } = await doctor({ repo });
    expect(out).toMatch(
      /^fail\s+benchmark pins\s+fixtures\/bench\/mem-inv-bench was vendored at cf3c9a4\S*, \S+ records for the candidate b{40}/m,
    );
  });

  it("pi pin: fails when docs/deps.md records another version", async () => {
    const repo = await repoCopy();
    await edit(
      join(repo, DEPS),
      "| @earendil-works/pi-ai | 1.3.0 |",
      "| @earendil-works/pi-ai | 1.2.9 |",
    );
    const { out } = await doctor({ repo });
    expect(out).toMatch(
      /^fail\s+pi pin\s+packages\/\S+ pins @earendil-works\/pi-ai 1\.3\.0; docs\/deps\.md records 1\.2\.9/m,
    );
  });

  it("pi pin: fails when the installed copy is another version", async () => {
    const repo = await repoCopy();
    const installed = join(
      repo,
      "packages",
      "runner",
      "node_modules",
      "@earendil-works",
      "pi-coding-agent",
      "package.json",
    );
    await edit(installed, /"version": ?"1\.3\.0"/, '"version": "1.4.0"');
    const { out } = await doctor({ repo });
    expect(out).toMatch(
      /^fail\s+pi pin\s+packages\/runner has @earendil-works\/pi-coding-agent 1\.4\.0 installed/m,
    );
  });

  it("pi pin: fails when a package's pi is not installed", async () => {
    const repo = await repoCopy();
    await rm(join(repo, "packages", "runner", "node_modules"), { recursive: true });
    const { out } = await doctor({ repo });
    expect(out).toMatch(
      /^fail\s+pi pin\s+.* is not installed for packages\/runner; run pnpm install/m,
    );
  });

  it("node: fails below Node 24", async () => {
    const { code, out } = await doctor({ nodeVersion: "22.13.0" });
    expect(out).toMatch(/^fail\s+node\s+Node 22\.13\.0; Engram needs 24 or later/m);
    expect(code).toBe(1);
  });

  it("the repository checks skip outside a checkout", async () => {
    // `cli` fills in the real checkout when repo is undefined, so this calls run itself.
    const dir = await tempDir();
    let out = "";
    await run(["doctor", "--db", join(dir, "e.db")], {
      out: (s) => {
        out += s;
      },
      err: () => {},
      cwd: dir,
      home: dir,
      now: () => NOW,
      newId: () => testId(990),
      env: {},
      nodeVersion: "24.0.0",
      repo: undefined,
    });
    for (const name of ["provider keys", "benchmark pins", "pi pin", "local model"])
      expect(out).toMatch(
        new RegExp(`^skip\\s+${name}\\s+not run from a repository checkout`, "m"),
      );
  });
});

describe("engram doctor: the local model (card TW48), reported, never a failure", () => {
  /** A checkout holding only a registry of one tiny model, and the models folder it names. */
  const checkout = async (bytes: string) => {
    const repo = await tempDir();
    const sha = createHash("sha256").update(bytes).digest("hex");
    await mkdir(join(repo, "research", "configs"), { recursive: true });
    await writeFile(
      join(repo, LOCAL_MODELS),
      JSON.stringify({
        models: [{ name: "tiny", file: "tiny.gguf", bytes: bytes.length, sha256: sha }],
      }),
    );
    return { repo, sha, file: join(repo, ".engram", "models", "tiny", "tiny.gguf") };
  };

  it("absent: a skip naming the command that fetches it", async () => {
    const { repo } = await checkout("weights");
    const [status, detail] = await checkLocalModels(repo, {});
    expect(status).toBe("skip");
    expect(detail).toMatch(/no local model in .*models; make local-model fetches tiny/);
  });

  it("present as pinned: ok, with its path and sha256; ENGRAM_LOCAL_MODELS names another folder", async () => {
    const { repo, sha, file } = await checkout("weights");
    await mkdir(join(repo, ".engram", "models", "tiny"), { recursive: true });
    await writeFile(file, "weights");
    expect(await checkLocalModels(repo, {})).toEqual([
      "ok",
      `local/tiny at ${file}, sha256 ${sha} as pinned (hashed now)`,
    ]);
    const elsewhere = await tempDir();
    expect((await checkLocalModels(repo, { ENGRAM_LOCAL_MODELS: elsewhere }))[0]).toBe("skip");
  });

  it("hashes once: the sidecar vouches until the file changes, or --rehash-models asks (review fix pass)", async () => {
    const { repo, sha, file } = await checkout("weights");
    await mkdir(join(repo, ".engram", "models", "tiny"), { recursive: true });
    await writeFile(file, "weights");
    await checkLocalModels(repo, {});
    expect(JSON.parse(readFileSync(`${file}.verified.json`, "utf8"))).toMatchObject({
      bytes: 7,
      sha256: sha,
    });
    expect((await checkLocalModels(repo, {}))[1]).toMatch(/as at its last full check/);
    expect((await checkLocalModels(repo, {}, true))[1]).toMatch(/hashed now/);
    // Same size, other bytes, a later time: the sidecar no longer vouches.
    await writeFile(file, "weightz");
    const later = new Date(Date.now() + 5000);
    utimesSync(file, later, later);
    expect((await checkLocalModels(repo, {}))[0]).toBe("warn");
  });

  it("present and different: a warning, not a failure", async () => {
    const { repo, file } = await checkout("weights");
    await mkdir(join(repo, ".engram", "models", "tiny"), { recursive: true });
    await writeFile(file, "weightz");
    const [status, detail] = await checkLocalModels(repo, {});
    expect(status).toBe("warn");
    expect(detail).toMatch(/sha256 [0-9a-f]{64}, not the pinned .*make local-model/);
  });

  it("this checkout's registry reads, and doctor does not fail for a model that is not there", async () => {
    const [status] = await checkLocalModels(REPO, { ENGRAM_LOCAL_MODELS: await tempDir() });
    expect(status).toBe("skip");
  });
});

// Card GV6: the durability mode, read back from the connection, creating nothing.
describe("engram doctor: the durability mode (card GV6)", () => {
  it("states full by default, normal as a warning with what it does not survive, and skips a log not yet made", async () => {
    const path = join(await tempDir(), "e.db");
    const target = { backend: "sqlite" as const, path, label: path, source: "flag" as const };
    expect(checkDurabilityMode(target, undefined)).toEqual([
      "skip",
      "no log yet; the first open by a surface creates it",
    ]);
    expect(existsSync(path)).toBe(false);
    const db = openSqlite(path);
    migrate(db);
    db.close();
    const [status, detail] = checkDurabilityMode(target, undefined);
    expect(status).toBe("ok");
    expect(detail).toMatch(/^full \(synchronous=FULL, journal_mode=WAL\): .*power loss/);
    const [warned, said] = checkDurabilityMode(target, "normal");
    expect(warned).toBe("warn");
    expect(said).toMatch(/^normal \(synchronous=NORMAL, journal_mode=WAL\): .*not a power loss/);
  });

  it("refuses a mode it does not know, as usage", async () => {
    const out = await doctor({}, "--durability", "extra");
    expect(out.code).toBe(2);
    expect(out.err).toMatch(/--durability "extra": the modes are full .* and normal/);
  });
});
