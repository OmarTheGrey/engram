// Card TW23's acceptance test: git and review history as evidence of
// expertise. A scratch repository the test builds with `git init` in a
// temporary folder (no committed repository), commits by the person, by a
// colleague, and by the colleague with the person as co-author, each file
// holding a canary that must never be stored. Then:
//
// - the person's own commit messages are staged as `import` candidates, the
//   commit hash as locator; a colleague's are not, nor a commit the person
//   only co-authored;
// - per-path and per-period counts of the person's commits are staged as
//   `tool` candidates in core's wording, the same on every run;
// - no file content, diff text or blob is stored, in the log or the cache;
// - a saved review file stages the person's own comments as `import`, no one
//   else's unless asked (`--include-others`), then as `external`.
//
// Skipped, with its reason, when no `git` is on the path. Every name, address
// and text is invented (AGENTS.md rule 12). No network, no model.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";
import { commitStatement, type MemoryEvent, type MemoryItem } from "@engram/core";
import { beforeAll, describe, expect, it } from "vitest";
import { tempFolder } from "../../../scripts/test/temp.ts";
import { cli, logEvents, REPO, tempDir } from "../../cli/test/helpers.ts";

const GIT = spawnSync("git", ["--version"], { encoding: "utf8" });
const NO_GIT = GIT.status !== 0 ? `no git on the path (${GIT.error?.message ?? GIT.stderr})` : "";
if (NO_GIT !== "") console.log(`card TW23's git tests skipped: ${NO_GIT}`);

const TWIN = join(REPO, "packages/pi-package/profiles/twin.yaml");
const REVIEWS = join(REPO, "fixtures/ingest/reviews/pr-comments.json");
const DANA = "dana@example.org";
const BOB = "bob@example.org";
/** In every committed file's content: it must never be stored anywhere. */
const CANARY = "file-content-canary-7f3a";
/** In the review file's diff hunks: never stored either. */
const HUNK_CANARY = "hunk-canary-41c2";

interface Commit {
  email: string;
  date: string;
  file: string;
  message: string;
}

const DANA_COMMITS: Commit[] = [
  {
    email: DANA,
    date: "2026-01-10T09:00:00Z",
    file: "src/policy/check.ts",
    message: "Move the policy check into core",
  },
  {
    email: DANA,
    date: "2026-02-01T09:00:00Z",
    file: "src/policy/reasons.ts",
    message: "Add a deny reason to every policy decision",
  },
  {
    email: DANA,
    date: "2026-03-01T09:00:00Z",
    file: "src/policy/load.ts",
    message: "Split the policy loader from the evaluator",
  },
  {
    email: DANA,
    date: "2026-03-05T09:00:00Z",
    file: "src/net/retry.ts",
    message: "Document the retry helper's limits",
  },
  {
    email: DANA,
    date: "2025-12-20T09:00:00Z",
    file: "src/policy/test.ts",
    message: "Tidy imports in the policy tests",
  },
];
const OTHERS: Commit[] = [
  {
    email: BOB,
    date: "2026-03-02T09:00:00Z",
    file: "src/policy/load.ts",
    message: "Bob rewrites the loader without asking",
  },
  {
    email: BOB,
    date: "2026-03-06T09:00:00Z",
    file: "src/net/retry.ts",
    message: `Pair on the retry backoff\n\nCo-authored-by: Dana <${DANA}>`,
  },
];

const git = (repo: string, args: string[], env: Record<string, string> = {}) => {
  const run = spawnSync("git", args, {
    cwd: repo,
    encoding: "utf8",
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", ...env },
  });
  if (run.status !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr}`);
  return run.stdout;
};

/**
 * A scratch repository with the commits above, oldest first, and its own
 * user.email the person's; at `at` when given (its parents made), else a
 * fresh `billing-service` folder. It is a copy of one made once: who commits,
 * when and what are fixed, so each would hold the same commits under the same
 * hashes, and making one is eighteen git processes (card GV59t).
 */
async function scratchRepo(at?: string): Promise<string> {
  const repo = at ?? join(await tempDir(), "billing-service");
  cpSync(made(), repo, { recursive: true });
  return repo;
}

let first: string | undefined;
function made(): string {
  first ??= makeRepo(tempFolder("engram-ingest-git-"));
  return first;
}

function makeRepo(repo: string): string {
  git(repo, ["init", "-q", "-b", "main"]);
  git(repo, ["config", "user.name", "Dana"]);
  git(repo, ["config", "user.email", DANA]);
  git(repo, ["config", "commit.gpgsign", "false"]);
  const all = [...DANA_COMMITS, ...OTHERS].sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const [i, c] of all.entries()) {
    const path = join(repo, c.file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, `// ${CANARY} ${i}\nexport const v${i} = ${i};\n`);
    git(repo, ["add", c.file]);
    const name = c.email === DANA ? "Dana" : "Bob";
    git(repo, ["commit", "-q", "-m", c.message], {
      GIT_AUTHOR_NAME: name,
      GIT_AUTHOR_EMAIL: c.email,
      GIT_AUTHOR_DATE: c.date,
      GIT_COMMITTER_NAME: name,
      GIT_COMMITTER_EMAIL: c.email,
      GIT_COMMITTER_DATE: c.date,
    });
  }
  return repo;
}

async function place() {
  const home = await tempDir();
  const project = await tempDir();
  const db = join(home, ".engram", "engram.db");
  const root = join(project, "mem");
  mkdirSync(join(home, ".engram"), { recursive: true });
  mkdirSync(root);
  const store = ["--root", root, "--owner", "dana", "--db", db, "--policy", TWIN];
  return { home, project, db, root, store };
}

const allowedWrites = (db: string) =>
  logEvents(db)
    .filter(
      (e): e is MemoryEvent & { item: MemoryItem } =>
        e.op === "write" && e.decision === "allow" && e.item !== null && e.item !== undefined,
    )
    .map((e) => e.item);

const filesUnder = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesUnder(join(dir, e.name)) : [join(dir, e.name)],
  );

describe.skipIf(NO_GIT !== "")("engram ingest stage --git (card TW23)", () => {
  beforeAll(() => {
    made();
  });

  it("stages the person's own commit messages as import, the commit hash as locator, and no one else's", async () => {
    const repo = await scratchRepo();
    const p = await place();
    const run = await cli(
      ["ingest", "stage", "--git", repo, "--email", DANA, ...p.store, "--json"],
      {
        home: p.home,
        cwd: p.project,
      },
    );
    expect(run.code, run.err).toBe(0);
    const imports = allowedWrites(p.db).filter((i) => i.provenance.kind === "import");
    expect(imports.map((i) => i.content).sort()).toEqual(DANA_COMMITS.map((c) => c.message).sort());
    const hashes = git(repo, ["log", "--format=%H", `--author=${DANA}`])
      .trim()
      .split("\n");
    for (const item of imports) {
      expect(item).toMatchObject({ class: "semantic", status: "candidate", scope: "person:dana" });
      const ref = /^ingest:[A-Za-z0-9._-]+\/git\/sha256:[0-9a-f]{64}#([0-9a-f]{40,64})$/.exec(
        item.provenance.ref,
      );
      expect(ref, item.provenance.ref).not.toBeNull();
      expect(hashes).toContain(ref?.[1]);
    }
    const written = JSON.stringify(logEvents(p.db));
    for (const c of OTHERS) expect(written).not.toContain(c.message.split("\n")[0]);
  });

  it("stages the counts per path and period as tool candidates, in core's wording, the same on a rerun", async () => {
    const repo = await scratchRepo();
    const p = await place();
    const args = ["ingest", "stage", "--git", repo, "--email", DANA, ...p.store, "--json"];
    const first = await cli(args, { home: p.home, cwd: p.project });
    expect(first.code, first.err).toBe(0);
    const tools = () =>
      allowedWrites(p.db)
        .filter((i) => i.provenance.kind === "tool")
        .map((i) => i.content);
    // Three of the person's commits touch src/policy in 2026; the rest fall under the minimum.
    const expected = [
      commitStatement({ path: "src/policy", period: "2026", commits: 3 }, basename(repo)),
    ];
    expect(tools()).toEqual(expected);
    expect(expected[0]).toBe(
      "Authored 3 commits touching src/policy in 2026, in the git history of billing-service.",
    );
    for (const item of allowedWrites(p.db).filter((i) => i.provenance.kind === "tool"))
      expect(item).toMatchObject({ class: "semantic", status: "candidate", grants: [] });

    const second = await cli(args, { home: p.home, cwd: p.project });
    expect(second.code, second.err).toBe(0);
    // Review finding 3: the messages and the unchanged count were staged before; nothing is staged twice.
    expect(JSON.parse(second.out).skipped.already_staged).toBe(DANA_COMMITS.length + 1);
    expect(tools()).toEqual(expected);

    // One more commit in src/policy: the new count is staged, naming the one it replaces.
    writeFileSync(join(repo, "src/policy/extra.ts"), "export const extra = 1;\n");
    git(repo, ["add", "."]);
    git(repo, ["commit", "-q", "-m", "Add the extra policy hook"], {
      GIT_AUTHOR_DATE: "2026-04-01T09:00:00Z",
      GIT_COMMITTER_DATE: "2026-04-01T09:00:00Z",
    });
    const third = await cli(args, { home: p.home, cwd: p.project });
    expect(third.code, third.err).toBe(0);
    const four = commitStatement(
      { path: "src/policy", period: "2026", commits: 4 },
      basename(repo),
    );
    expect(tools()).toEqual([...expected, four]);
    const earlier = allowedWrites(p.db).find((i) => i.content === expected[0]);
    const note = (JSON.parse(third.out).decisions as { note: string | null }[]).find(
      (d) => d.note !== null,
    )?.note;
    expect(note).toContain(`replaces ${earlier?.id}`);
  });

  it("reads a history whose messages hold any byte, and runs no program the repository's config names", async () => {
    const repo = await scratchRepo();
    // Review finding 2: separators a delimiter-based parse would split on.
    writeFileSync(join(repo, "odd.txt"), "x\n");
    git(repo, ["add", "odd.txt"]);
    git(repo, ["commit", "-q", "-m", "Odd\u001ebytes\u001fin a message"], {
      GIT_AUTHOR_EMAIL: BOB,
      GIT_COMMITTER_EMAIL: BOB,
    });
    // Review finding 1: a signed-looking commit, and a config that shows
    // signatures through a program the repository names.
    const body = git(repo, ["cat-file", "commit", "HEAD"]);
    const signed = body.replace(
      /^(committer [^\n]*\n)/m,
      "$1gpgsig -----BEGIN PGP SIGNATURE-----\n \n iQEz\n -----END PGP SIGNATURE-----\n",
    );
    const object = spawnSync("git", ["hash-object", "-t", "commit", "-w", "--stdin"], {
      cwd: repo,
      input: signed,
      encoding: "utf8",
    }).stdout.trim();
    git(repo, ["update-ref", "HEAD", object]);
    const marker = join(dirname(repo), "verifier-ran.txt");
    const verifier = join(dirname(repo), "verifier.sh");
    writeFileSync(verifier, `#!/bin/sh\necho ran > '${marker.replaceAll("\\", "/")}'\nexit 1\n`, {
      mode: 0o755,
    });
    git(repo, ["config", "gpg.program", verifier.replaceAll("\\", "/")]);
    git(repo, ["config", "log.showSignature", "true"]);
    // The control: plain git log does run it.
    spawnSync("git", ["log", "-1", "--format=%H"], { cwd: repo, encoding: "utf8" });
    expect(existsSync(marker), "the planted verifier did not run under plain git log").toBe(true);
    rmSync(marker);

    const p = await place();
    const run = await cli(
      ["ingest", "stage", "--git", repo, "--email", DANA, ...p.store, "--json"],
      { home: p.home, cwd: p.project },
    );
    expect(run.code, run.err).toBe(0);
    expect(existsSync(marker)).toBe(false);
    expect(
      allowedWrites(p.db)
        .filter((i) => i.provenance.kind === "import")
        .map((i) => i.content)
        .sort(),
    ).toEqual(DANA_COMMITS.map((c) => c.message).sort());
  });

  it("screens a count's words as a prompt's: a folder named with an address states nothing", async () => {
    const repo = await scratchRepo();
    // Review finding 6: three of the person's commits in a folder whose name is an address.
    for (const n of [1, 2, 3]) {
      const file = join(repo, "clients", "jane.doe@corp.example", `n${n}.ts`);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, `export const n = ${n};\n`);
      git(repo, ["add", "."]);
      git(repo, ["commit", "-q", "-m", `Client note number ${n} added`], {
        GIT_AUTHOR_DATE: `2026-05-0${n}T09:00:00Z`,
        GIT_COMMITTER_DATE: `2026-05-0${n}T09:00:00Z`,
      });
    }
    const p = await place();
    const run = await cli(
      ["ingest", "stage", "--git", repo, "--email", DANA, ...p.store, "--json"],
      { home: p.home, cwd: p.project },
    );
    expect(run.code, run.err).toBe(0);
    expect(JSON.stringify(logEvents(p.db))).not.toContain("jane.doe@corp.example");
    expect(Object.keys(JSON.parse(run.out).skipped.screened).length).toBeGreaterThan(0);
  });

  it("refuses --email without --git, rather than ignoring it", async () => {
    const p = await place();
    const run = await cli(
      ["ingest", "stage", "--reviews", REVIEWS, "--login", "dana-dev", "--email", DANA, ...p.store],
      {
        home: p.home,
        cwd: p.project,
      },
    );
    expect(run.code).toBe(2);
    expect(run.err).toContain("--git");
  });

  it("stores no file content, diff text or blob, in the log or the cache", async () => {
    const repo = await scratchRepo();
    const p = await place();
    const run = await cli(
      [
        "ingest",
        "stage",
        "--git",
        repo,
        "--email",
        DANA,
        "--reviews",
        REVIEWS,
        "--login",
        "dana-dev",
      ].concat(p.store),
      { home: p.home, cwd: p.project },
    );
    expect(run.code, run.err).toBe(0);
    const stored = [
      JSON.stringify(logEvents(p.db)),
      ...filesUnder(join(p.home, ".engram")).flatMap((f) =>
        f.endsWith(".db") || f.endsWith("-wal") || f.endsWith("-shm") || statSync(f).size === 0
          ? []
          : [readFileSync(f, "utf8")],
      ),
      ...filesUnder(p.root).map((f) => readFileSync(f, "utf8")),
    ];
    expect(stored.length).toBeGreaterThan(1);
    for (const text of stored) {
      expect(text).not.toContain(CANARY);
      expect(text).not.toContain(HUNK_CANARY);
      expect(text).not.toContain("export const v");
    }
  });

  it("takes the person's address from the repository's own user.email when none is given", async () => {
    const repo = await scratchRepo();
    const p = await place();
    const run = await cli(["ingest", "stage", "--git", repo, ...p.store, "--json"], {
      home: p.home,
      cwd: p.project,
    });
    expect(run.code, run.err).toBe(0);
    expect(
      allowedWrites(p.db)
        .filter((i) => i.provenance.kind === "import")
        .map((i) => i.content)
        .sort(),
    ).toEqual(DANA_COMMITS.map((c) => c.message).sort());
  });

  // The review fix pass, finding 1: a commit's trailers name third parties
  // (co-authors, reviewers, sign-offs) with their addresses, which core's
  // secret screen lets through on purpose (E2.9-8); only the body is staged.
  it("stages a commit's body without its trailers: a co-author's address reaches neither the log nor the cache", async () => {
    const repo = await scratchRepo();
    writeFileSync(join(repo, "src/policy/ledger.ts"), "export const ledger = 1;\n");
    git(repo, ["add", "."]);
    const message = [
      "Wire the ledger export into the policy check",
      "",
      "Keeps the totals in one place.",
      "",
      `Co-authored-by: Bob <${BOB}>`,
      "Reviewed-by: Carol <carol@example.org>",
      `Signed-off-by: Dana <${DANA}>`,
    ].join("\n");
    git(repo, ["commit", "-q", "-m", message], {
      GIT_AUTHOR_DATE: "2026-04-02T09:00:00Z",
      GIT_COMMITTER_DATE: "2026-04-02T09:00:00Z",
    });
    const p = await place();
    const run = await cli(
      ["ingest", "stage", "--git", repo, "--email", DANA, ...p.store, "--json"],
      { home: p.home, cwd: p.project },
    );
    expect(run.code, run.err).toBe(0);
    const imports = allowedWrites(p.db)
      .filter((i) => i.provenance.kind === "import")
      .map((i) => i.content);
    expect(imports).toContain(
      "Wire the ledger export into the policy check\n\nKeeps the totals in one place.",
    );
    const cache = join(p.home, ".engram", "ingest");
    expect(existsSync(cache)).toBe(true);
    const stored = [
      JSON.stringify(logEvents(p.db)),
      ...filesUnder(cache).map((f) => readFileSync(f, "utf8")),
    ];
    for (const text of stored) {
      expect(text).not.toContain(BOB);
      expect(text).not.toContain("carol@example.org");
      expect(text).not.toContain("Co-authored-by");
    }
  });

  // The review fix pass, finding 2: an earlier count is matched in its own repository only.
  it("matches an earlier count in the same repository only: two repositories with one folder and year do not collide", async () => {
    const parent = await tempDir();
    const p = await place();
    const stage = async (repo: string) => {
      const run = await cli(
        ["ingest", "stage", "--git", repo, "--email", DANA, ...p.store, "--json"],
        { home: p.home, cwd: p.project },
      );
      expect(run.code, run.err).toBe(0);
      return JSON.parse(run.out) as {
        skipped: { already_staged: number };
        decisions: { note: string | null; kind: string; decision: string }[];
      };
    };
    const tools = () =>
      allowedWrites(p.db)
        .filter((i) => i.provenance.kind === "tool")
        .map((i) => i.content);
    const count = (repo: string) =>
      commitStatement({ path: "src/policy", period: "2026", commits: 3 }, repo);

    // alpha, then beta: the same history, so the same count, in two repositories.
    await stage(await scratchRepo(join(parent, "alpha")));
    const beta = await stage(await scratchRepo(join(parent, "beta")));
    expect(beta.decisions.map((d) => d.note)).not.toContainEqual(
      expect.stringContaining("replaces"),
    );
    expect(tools()).toEqual([count("alpha"), count("beta")]);

    // one/app, then two/app: one folder name, two histories, the same count's words.
    await stage(await scratchRepo(join(parent, "one", "app")));
    const second = join(parent, "two", "app");
    await scratchRepo(second);
    writeFileSync(join(second, "NOTES.md"), "notes\n");
    git(second, ["add", "."]);
    git(second, ["commit", "-q", "-m", "Add the release notes for the app"], {
      GIT_AUTHOR_DATE: "2026-04-03T09:00:00Z",
      GIT_COMMITTER_DATE: "2026-04-03T09:00:00Z",
    });
    const two = await stage(second);
    // The messages were staged from one/app; the count of two/app was not.
    expect(two.skipped.already_staged).toBe(DANA_COMMITS.length);
    expect(tools()).toEqual([count("alpha"), count("beta"), count("app"), count("app")]);
    expect(two.decisions.map((d) => d.note)).not.toContainEqual(
      expect.stringContaining("replaces"),
    );
  });

  // The review fix pass: a GIT_DIR left in the environment (a hook's, say)
  // does not turn the read to another repository.
  it("reads the repository named, whatever GIT_DIR and GIT_WORK_TREE the environment holds", async () => {
    const repo = await scratchRepo();
    const other = join(await tempDir(), "other");
    mkdirSync(other);
    git(other, ["init", "-q", "-b", "main"]);
    git(other, ["config", "user.email", DANA]);
    writeFileSync(join(other, "x.txt"), "x\n");
    git(other, ["add", "."]);
    git(other, ["commit", "-q", "-m", "A commit in the other repository only"]);
    const p = await place();
    const saved = { dir: process.env.GIT_DIR, tree: process.env.GIT_WORK_TREE };
    process.env.GIT_DIR = join(other, ".git");
    process.env.GIT_WORK_TREE = other;
    try {
      const run = await cli(
        ["ingest", "stage", "--git", repo, "--email", DANA, ...p.store, "--json"],
        { home: p.home, cwd: p.project },
      );
      expect(run.code, run.err).toBe(0);
    } finally {
      for (const [k, v] of [
        ["GIT_DIR", saved.dir],
        ["GIT_WORK_TREE", saved.tree],
      ] as const)
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
    }
    expect(
      allowedWrites(p.db)
        .filter((i) => i.provenance.kind === "import")
        .map((i) => i.content)
        .sort(),
    ).toEqual(DANA_COMMITS.map((c) => c.message).sort());
  });

  it("refuses a bare repository as one, not as no repository", async () => {
    const bare = join(await tempDir(), "bare.git");
    mkdirSync(bare);
    git(bare, ["init", "-q", "--bare"]);
    const p = await place();
    const run = await cli(["ingest", "stage", "--git", bare, "--email", DANA, ...p.store], {
      home: p.home,
      cwd: p.project,
    });
    expect(run.code).toBe(2);
    expect(run.err).toContain(`${bare} is a bare repository`);
  });

  it("refuses a folder that is not a git repository, saying so by name", async () => {
    const p = await place();
    for (const extra of [["--email", DANA], []]) {
      const run = await cli(["ingest", "stage", "--git", p.project, ...extra, ...p.store], {
        home: p.home,
        cwd: p.project,
      });
      expect(run.code).toBe(2);
      // Review finding 7: said as what it is, with or without --email.
      expect(run.err).toContain(`${p.project} is not a git repository`);
    }
    expect(existsSync(p.db)).toBe(false);
  });
});

describe("engram ingest stage --reviews (card TW23)", () => {
  it("stages the person's own review comments as import, and no one else's", async () => {
    const p = await place();
    const run = await cli(
      ["ingest", "stage", "--reviews", REVIEWS, "--login", "dana-dev", ...p.store, "--json"],
      { home: p.home, cwd: p.project },
    );
    expect(run.code, run.err).toBe(0);
    const items = allowedWrites(p.db);
    expect(items.map((i) => [i.content, i.provenance.kind]).sort()).toEqual([
      ["Name the helper after what it retries, not retry2.", "import"],
      ["Please keep the policy check in core; the CLI should only call it.", "import"],
    ]);
    for (const item of items)
      expect(item.provenance.ref).toMatch(/\/gh-reviews\/sha256:[0-9a-f]{64}#comment:900[13]$/);
  });

  it("offers others' comments only when asked, then as external, and the gate decides", async () => {
    const p = await place();
    const run = await cli(
      ["ingest", "stage", "--reviews", REVIEWS, "--login", "dana-dev", "--include-others"].concat(
        p.store,
        ["--json"],
      ),
      { home: p.home, cwd: p.project },
    );
    // The twin profile's person scope admits no external source, so Bob's
    // comment is offered as external and denied by the gate, with its rule.
    const report = JSON.parse(run.out) as {
      denied: number;
      decisions: { kind: string; decision: string; reason: string }[];
    };
    expect(run.code, run.err).toBe(1);
    expect(report.denied).toBe(1);
    const offered = report.decisions.filter((r) => r.kind === "external");
    expect(offered).toHaveLength(1);
    expect(offered[0]?.reason).toContain("source external is not allowed in person scope");
    expect(allowedWrites(p.db).map((i) => i.content.toString())).not.toContain(
      expect.stringMatching(/^Should/),
    );
    expect(allowedWrites(p.db).filter((i) => i.provenance.kind === "import")).toHaveLength(2);
  });

  it("matches a login in any case, and reads gh api --paginate's arrays back to back", async () => {
    const p = await place();
    // Review findings 4 and 5: the file split into two pages, the login typed in another case.
    const pages = JSON.parse(readFileSync(REVIEWS, "utf8")) as unknown[];
    const paged = join(p.project, "paged.json");
    writeFileSync(
      paged,
      `${JSON.stringify(pages.slice(0, 1), null, 2)}\n${JSON.stringify(pages.slice(1))}\n`,
    );
    const run = await cli(
      ["ingest", "stage", "--reviews", paged, "--login", "Dana-Dev", ...p.store, "--json"],
      { home: p.home, cwd: p.project },
    );
    expect(run.code, run.err).toBe(0);
    expect(allowedWrites(p.db).filter((i) => i.provenance.kind === "import")).toHaveLength(2);
  });

  it("refuses --login without --reviews, rather than ignoring it", async () => {
    const p = await place();
    const run = await cli(["ingest", "stage", p.project, "--login", "dana-dev", ...p.store], {
      home: p.home,
      cwd: p.project,
    });
    expect(run.code).toBe(2);
    expect(run.err).toContain("--reviews");
  });

  it("refuses --reviews without --login: whose comments are the person's must be said", async () => {
    const p = await place();
    const run = await cli(["ingest", "stage", "--reviews", REVIEWS, ...p.store], {
      home: p.home,
      cwd: p.project,
    });
    expect(run.code).toBe(2);
    expect(run.err).toContain("--login");
  });
});
