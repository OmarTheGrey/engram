// Card GV54, item 20, at the terminal: `engram read` names a memory file the
// policy refused at every read, in its text and its JSON, and `engram serve`
// says on stderr how many its own pass met, by rule, so a person is told
// whichever of the two looked at the folder first.
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { join } from "node:path";
import { loadPreset } from "@engram/core";
import { describe, expect, it } from "vitest";
import { cli, logEvents, tempDir } from "./helpers.ts";

const SECRET = "the runner pushes with ghp_a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8";

async function folder() {
  const dir = await tempDir();
  const root = join(dir, "mem");
  await mkdir(root);
  await writeFile(join(root, "fine.md"), "The release freeze starts on Friday.");
  await writeFile(join(root, "runner.md"), SECRET);
  const policy = join(dir, "policy.yaml");
  const blocking = { ...loadPreset("medium"), content_guards: { secrets: "block" } };
  await writeFile(policy, JSON.stringify(blocking));
  const db = join(dir, "engram.db");
  return { db, root, flags: ["--root", root, "--owner", "dana", "--db", db, "--policy", policy] };
}
const freePort = () =>
  new Promise<number>((done, fail) => {
    const probe = createServer();
    probe.once("error", fail);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => done(port));
    });
  });
const denied = (db: string) =>
  logEvents(db).filter((e) => e.op === "write" && e.decision === "deny").length;

describe("a memory file the policy refuses", () => {
  it("is named by every engram read, never among those already in the log", async () => {
    const { db, flags } = await folder();
    const first = await cli(["read", ...flags]);
    expect(first.out).toContain("1 allowed, 1 denied, 0 already in the log\n");
    expect(first.out).toMatch(/^ {2}denied \S+ \(runner\.md\): .*\(engram\/write\/secret\)$/m);
    for (let n = 0; n < 2; n++) {
      const next = await cli(["read", ...flags]);
      expect(next.out).toContain(
        "0 allowed, 0 denied, 1 already in the log, 1 refused when last judged\n",
      );
      expect(next.out).toContain(
        "\n  a refused record is judged again once its content changes; until then the log holds an earlier version of it or none\n",
      );
      expect(next.out).toMatch(/^ {2}refused \S+ \(runner\.md\): .*\(engram\/write\/secret\)$/m);
      expect(next.out).not.toContain("ghp_");
    }
    const json = JSON.parse((await cli(["read", "--json", ...flags])).out);
    expect(json.imported).toMatchObject({ denied: 0, unchanged: 1, refused: 1 });
    expect(json.refusals).toMatchObject([{ key: "runner.md", policy_id: "engram/write/secret" }]);
    expect(denied(db)).toBe(1);
  });

  it("is one of fifty named, and how many more there are", async () => {
    const { root, flags } = await folder();
    for (let n = 0; n < 60; n++) await writeFile(join(root, `r${n}.md`), `${SECRET} ${n}`);
    await cli(["read", ...flags]);
    const { out } = await cli(["read", ...flags]);
    expect(out.match(/^ {2}refused /gm)).toHaveLength(50);
    expect(out).toContain("\n  and 11 more refused\n");
    expect(out).toContain("61 refused when last judged");
  });

  // A file's name is what its maker called it: none of it may drive the
  // terminal or begin a line of its own (the review).
  it("has its name printed on one line, without a character that would drive the terminal", async () => {
    const { root, flags } = await folder();
    const names = ["a\u2028  allowed b.md", "c\u202egpj.md", "d\u009b31m.md", "e\u0085f.md"];
    if (process.platform !== "win32") names.push("g\n  allowed h.md", "i\u001b[2Jj.md");
    for (const [n, name] of names.entries()) await writeFile(join(root, name), `${SECRET} ${n}`);
    for (const how of ["denied", "refused"]) {
      const { out } = await cli(["read", ...flags]);
      expect(out.match(new RegExp(`^  ${how} `, "gm"))).toHaveLength(names.length + 1);
      expect(out).not.toMatch(/^ {2}allowed/m);
      expect(out.replaceAll("\n", "")).not.toMatch(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u);
      expect(out).toContain("a  allowed b.md");
    }
  });

  it("is told by engram serve of its own pass, by count and rule, and then by the owner's read", async () => {
    const { db, flags } = await folder();
    const port = await freePort();
    const stop = new AbortController();
    const serving = cli(
      ["serve", "--insecure-loopback", "--port", String(port), "--as", "person:dana", ...flags],
      { stop: stop.signal },
    );
    let ready = false;
    for (let n = 0; n < 200 && !ready; n++) {
      await new Promise((wait) => setTimeout(wait, 50));
      const res = await fetch(`http://127.0.0.1:${port}/api/v1/viewer`).catch(() => undefined);
      ready = res?.ok === true;
    }
    expect(ready).toBe(true);
    const owner = ["--as", "person:dana", "--member", "person:dana"];
    const read = await cli(["read", "--server", `http://127.0.0.1:${port}`, ...owner]);
    stop.abort();
    const served = await serving;
    const said = served.err.split("\n").filter((l) => l.includes("refused"));
    expect(said).toEqual([
      "engram serve: 1 record of the memory store was refused when last judged: 1 under engram/write/secret; until its content changes and it is judged again, memory holds an earlier version or none; a read by the store's owner names them and why",
    ]);
    expect(read.out, read.err).toMatch(/^ {2}(refused|denied) \S+ \(runner\.md\): /m);
    expect(denied(db)).toBe(1);
  });
});
