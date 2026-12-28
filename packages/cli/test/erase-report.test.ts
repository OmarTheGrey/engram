// Card GV69 at the command: `engram erase --receipt` over a person who was
// asked a question (card TW16, an item the log alone holds) and whose folder
// refuses a delete, or no longer holds a file, ends with its report and its
// receipt, and `engram verify-receipt` finds nothing against it; run over a
// log an offboarding stopped in before its report, it says what that one
// erased and what is still in the folder, and its receipt covers both; and a
// receipt that cannot be put in place is said beside the report, exit 1. On a
// files store, with the log on SQLite and on embedded Postgres.
import { createHash, createPrivateKey, createPublicKey } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Actor,
  type Adapter,
  DbConnectionLostError,
  loadPreset,
  offboard,
  type ReceiptStatement,
} from "@engram/core";
import { openWorkspace } from "@engram/server";
import { describe, expect, it } from "vitest";
import { run } from "../src/run.ts";
import { CWD, cli, HOME, NOW, REPO, tempDir, testId, VALID_FROM } from "./helpers.ts";
import { freshDatabase, postgresTarget } from "./postgres.ts";

const DANA = "person:dana";
const FOREIGN = "user_role.md";
const actor = (id: string, more: Partial<Actor> = {}): Actor => ({
  id,
  level: "person",
  memberships: [id],
  source: "user",
  ...more,
});

function keys(dir: string) {
  const raw = createHash("sha256").update("operator gv69").digest();
  const der = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), raw]);
  const privateKey = createPrivateKey({ key: der, format: "der", type: "pkcs8" });
  const priv = join(dir, "key.pem");
  const pub = join(dir, "pub.pem");
  writeFileSync(priv, privateKey.export({ type: "pkcs8", format: "pem" }));
  writeFileSync(pub, createPublicKey(privateKey).export({ type: "spki", format: "pem" }));
  return { priv, pub };
}

let ids = 690_000;

/** dana's folder: one file of her own the plane may not delete, one memory written through the plane, a team note, and bob's question. */
async function asked(db: string) {
  const dir = await tempDir();
  const root = await tempDir();
  const policy = join(dir, "policy.yaml");
  writeFileSync(
    policy,
    JSON.stringify({
      ...loadPreset("medium"),
      approval: { routes: [{ scope: "person", approvers: ["owner"], expires_after: 604_800 }] },
    }),
  );
  writeFileSync(
    join(root, FOREIGN),
    "---\nname: user-role\ndescription: What Dana does\ntype: user\n---\n\nDana runs the release desk.\n",
  );
  const store = ["--root", root, "--owner", "dana", "--db", db, "--policy", policy];
  const adopted = await cli(["read", ...store, "--import-valid-from", VALID_FROM]);
  expect(adopted.code, adopted.err).toBe(0);
  const w = await cli(["write", ...store, "--content", "Dana prefers the blue runbook."]);
  expect(w.code, w.err).toBe(0);
  const team = ["--scope", "team:core", "--member", DANA, "--member", "team:core"];
  const t = await cli(["write", ...store, ...team, "--content", "The team deploys on Tuesdays."]);
  expect(t.code, t.err).toBe(0);
  const open = () =>
    openWorkspace({
      db,
      policy,
      root,
      owner: "dana",
      requireStore: true,
      cwd: CWD,
      home: HOME,
      env: {},
      newId: () => testId(++ids),
    });
  const ws = open();
  try {
    ws.open(true);
    const ask = await ws.plane.askPerson(actor("person:bob"), DANA, "When is the freeze?", NOW);
    expect(ask.decision, ask.event.reason).toBe("allow");
  } finally {
    ws.close();
  }
  /** The memory the plane wrote: the file that is not dana's own nor the team's. */
  const written = readdirSync(root).find(
    (f) => f.endsWith(".md") && readFileSync(join(root, f), "utf8").includes("blue runbook"),
  );
  const { priv, pub } = keys(dir);
  const receipt = join(dir, "receipt.json");
  const erase = ["erase", "--person", DANA, ...store, "--receipt", receipt, "--key", priv];
  const verify = [
    ...["verify-receipt", "--receipt", receipt, "--db", db, "--policy", policy],
    ...["--key", pub, "--root", root, "--owner", "dana"],
  ];
  return { dir, root, open, erase, verify, receipt, written: join(root, written as string) };
}
type Asked = Awaited<ReturnType<typeof asked>>;

const statementOf = (receipt: string) =>
  JSON.parse(
    Buffer.from(JSON.parse(readFileSync(receipt, "utf8")).payload, "base64").toString("utf8"),
  ) as ReceiptStatement;

/** An offboarding of dana's stopped where the fault stopped it: after its erasure, before its report. */
async function hit(w: Asked) {
  const ws = w.open();
  try {
    ws.open(true);
    const inner = ws.deps.adapter;
    const adapter: Adapter = Object.assign(Object.create(inner) as Adapter, {
      list: async () => {
        throw new DbConnectionLostError("postgres: read ECONNRESET 10.0.0.5:5432");
      },
    });
    await expect(
      offboard({ ...ws.deps, adapter }, actor(DANA), { person: DANA, roles: [] }, NOW),
    ).rejects.toThrow(DbConnectionLostError);
  } finally {
    ws.close();
  }
}

const target = postgresTarget();
const backends: { name: string; skip: boolean; log: () => Promise<string> }[] = [
  { name: "sqlite", skip: false, log: async () => join(await tempDir(), "engram.db") },
  {
    name: "postgres",
    skip: !("url" in target),
    log: async () => freshDatabase((target as { url: string }).url, "gv69"),
  },
];

for (const backend of backends)
  describe.skipIf(backend.skip)(`engram erase always ends with its report: ${backend.name}`, () => {
    for (const shape of ["refused", "missing", "both"] as const) {
      const left = shape === "missing" ? 0 : 1;
      const gone = shape === "refused" ? 0 : 1;
      const prepare = (w: Asked) => {
        if (left === 0) rmSync(join(w.root, FOREIGN));
        if (gone === 1) rmSync(w.written);
      };
      // A file of dana's own that is gone is found nowhere, as the plane's own is.
      const missing = gone + (left === 0 ? 1 : 0);

      it(`${shape}: the report and the receipt are made, and the receipt has nothing against it`, async () => {
        const w = await asked(await backend.log());
        prepare(w);
        const e = await cli(w.erase);
        expect(e.code, e.out + e.err).toBe(0);
        expect(e.out).toMatch(/^engram erase: offboarded person:dana: 3 items erased/);
        expect(e.out).toContain(`${left} left in the store, ${missing} not found`);
        if (left > 0) expect(e.out).toMatch(/left in the store: user_role\.md \(item /);
        expect(e.out).toContain("receipt: written to");
        const s = statementOf(w.receipt).predicate;
        expect(s.results).toMatchObject({
          items_erased: 3,
          store: { no_record: 1, left_in_store: left, not_found: missing },
        });
        expect(s.earlier).toBeUndefined();
        const v = await cli(w.verify);
        expect(v.code, v.out + v.err).toBe(3);
        expect(v.out).toMatch(/^engram verify-receipt: unchecked\n/);
        expect(v.out).not.toMatch(/^ {2}fail/m);
      });

      it(`${shape}: a run over a log one stopped in says what it erased and what is there, with a receipt of both`, async () => {
        const w = await asked(await backend.log());
        prepare(w);
        await hit(w);
        const e = await cli(w.erase);
        expect(e.code, e.out + e.err).toBe(0);
        expect(e.out).toContain(
          `completes the offboarding begun at ${NOW}, which had made no report and had erased 3 items`,
        );
        expect(e.out).toContain(`${left} left in the store, ${missing} not found`);
        if (left > 0) {
          expect(readdirSync(w.root)).toContain(FOREIGN);
          expect(e.out).toMatch(/left in the store: user_role\.md \(item /);
        }
        expect(e.out).toMatch(/earlier offboarding at .* no report of its own: erased 3/);
        const s = statementOf(w.receipt).predicate;
        expect(s.results.items_erased).toBe(0);
        expect(s.earlier).toMatchObject([
          {
            report_seq: null,
            results: { items_erased: 3, store: { left_in_store: left, not_found: missing } },
          },
        ]);
        const v = await cli(w.verify);
        expect(v.code, v.out + v.err).toBe(3);
        expect(v.out).not.toMatch(/^ {2}fail/m);
        if (left > 0) expect(v.out).toMatch(/store:files: .*1 record left in the store/);
      });
    }

    it("a folder that cannot be listed: exit 1, no other's scope named, and no other's timeline changed", async () => {
      const db = await backend.log();
      const w = await asked(db);
      const carol = ["--as", "person:carol", "--member", "person:carol"];
      const dave = ["--as", "person:dave", "--member", "person:dave", "--member", "team:secret"];
      const store = ["--root", w.root, "--owner", "dana", "--db", db];
      for (const [who, scope] of [
        [carol, "person:carol"],
        [dave, "team:secret"],
      ] as const) {
        const note = ["--scope", scope, "--content", `A note of ${scope}`];
        const r = await cli(["write", ...store, ...who, ...note]);
        expect(r.code, r.out + r.err).toBe(0);
      }
      const seen = async () =>
        Promise.all(
          [carol, dave].map(async (who) => {
            const e = await cli(["events", "--db", db, ...who]);
            expect(e.code, e.err).toBe(0);
            return e.out;
          }),
        );
      const before = await seen();
      let out = "";
      let made = 0;
      const code = await run(w.erase, {
        out: (s) => {
          out += s;
        },
        err: (s) => {
          out += s;
        },
        cwd: CWD,
        home: HOME,
        now: () => NOW,
        newId: () => {
          // The first erase event follows the deletions: the folder is a file from then on.
          if (++made === 3) {
            renameSync(w.root, `${w.root}-away`);
            writeFileSync(w.root, "");
          }
          return testId(++ids);
        },
        env: {},
        nodeVersion: process.versions.node,
        repo: REPO,
      });
      rmSync(w.root);
      renameSync(`${w.root}-away`, w.root);
      expect(code, out).toBe(1);
      expect(out).toContain("3 items erased");
      expect(out).toMatch(/not finished: [0-9]+ scopes not swept/);
      expect(out).toContain("person:dana is not a member of");
      expect(out).not.toMatch(/carol|dave|secret/);
      expect(await seen()).toEqual(before);
      expect(statementOf(w.receipt).predicate.format).toBe("engram-erasure-receipt/2");
      const v = await cli(w.verify);
      expect(v.out).not.toMatch(/^ {2}fail/m);
      expect(v.code, v.out).toBe(3);
    });

    it("a receipt that cannot be put in place is said beside the report, exit 1, and the next run's covers it", async () => {
      const w = await asked(await backend.log());
      const taken = join(w.dir, `.receipt.json.${process.pid}.tmp`);
      let out = "";
      let err = "";
      const code = await run([...w.erase, "--json"], {
        out: (s) => {
          out += s;
        },
        err: (s) => {
          err += s;
        },
        cwd: CWD,
        home: HOME,
        // The clock is read after the receipt's file was checked: its place is taken then.
        now: () => {
          mkdirSync(taken, { recursive: true });
          return NOW;
        },
        newId: () => testId(++ids),
        env: {},
        nodeVersion: process.versions.node,
        repo: REPO,
      });
      expect(code, out + err).toBe(1);
      const said = JSON.parse(out);
      expect(said).toMatchObject({ decision: "allow", receipt: null });
      expect(said.erased.items).toHaveLength(3);
      expect(said.receipt_error).toMatch(/EISDIR|EEXIST|EPERM|EACCES/);
      rmSync(taken, { recursive: true });
      const again = await cli(w.erase);
      expect(again.code, again.out + again.err).toBe(0);
      expect(statementOf(w.receipt).predicate.earlier?.[0]).toMatchObject({
        results: { items_erased: 3 },
      });
      const v = await cli(w.verify);
      expect(v.out).not.toMatch(/^ {2}fail/m);
      expect(v.code, v.out).toBe(3);
    });
  });
