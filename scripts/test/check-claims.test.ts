// Card PC4: the phrasing check over the files research/configs/claims.json
// scans (ADR 0054, decision 3), and its agreement with the ledger script.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, test } from "vitest";
import {
  applyExemptions,
  type ClaimsConfig,
  CONFIG,
  check,
  findHits,
  type Hit,
  loadConfig,
  refusedPhrasings,
  scannedFiles,
} from "../check-claims.ts";

const SHARED = "fixtures/ci/claims-phrasings.json";
const TIERS = [
  "proved or model-checked",
  "measured model-free",
  "shown on scripted models",
  "shown at pilot size",
  "not shown",
].map((name) => ({ name }));

function planted(tier: string): ClaimsConfig {
  return {
    tiers: TIERS,
    claims: [{ id: "h1-behaviour", tier }],
    scan: ["README.md"],
    phrasings: [
      {
        id: "P-pilot",
        pattern: "\\bH1's pilot (estimated|found)\\b",
        implies: "shown at pilot size",
        about: ["h1-behaviour"],
        why: "no pilot yet",
      },
      {
        id: "P-confirm",
        pattern: "\\bsupports H[1-5]\\b",
        implies: "confirmatory test",
        about: [],
        why: "a pilot decides nothing",
      },
    ],
    exemptions: [],
  };
}

describe("refusedPhrasings", () => {
  test("refuses a phrasing while its claim sits below the tier it implies", () => {
    expect(refusedPhrasings(planted("not shown")).map((p) => p.id)).toEqual([
      "P-pilot",
      "P-confirm",
    ]);
  });

  test("allows it once the claim reaches that tier, but never a confirmatory phrasing", () => {
    expect(refusedPhrasings(planted("shown at pilot size")).map((p) => p.id)).toEqual([
      "P-confirm",
    ]);
    expect(refusedPhrasings(planted("proved or model-checked")).map((p) => p.id)).toEqual([
      "P-confirm",
    ]);
  });
});

describe("findHits", () => {
  const refused = refusedPhrasings(planted("not shown"));

  test("reports the file, the one-based line and the phrasing, case-insensitive", () => {
    const text = "fine\n\nThe arm Supports H1 here.\n\nfine\n\nh1's pilot found a gap";
    expect(findHits("x.md", text, refused).map((h) => [h.line, h.phrasing])).toEqual([
      [3, "P-confirm"],
      [7, "P-pilot"],
    ]);
  });

  test("joins a paragraph's lines, and reports the line the phrase starts on", () => {
    const hits = findHits("x.md", "intro\nthe pilot supports\nH1, as said", refused);
    expect(hits.map((h) => [h.line, h.text])).toEqual([[2, "the pilot supports"]]);
  });

  test("a heading or a table row ends at its own line, a paragraph does not", () => {
    expect(findHits("x.md", "## the arm supports\nH1 in the next line", refused)).toEqual([]);
    expect(findHits("x.md", "| the arm supports |\nH1 in the next line", refused)).toEqual([]);
    expect(findHits("x.md", "the arm supports\nH1 in the next line", refused)).toHaveLength(1);
  });

  test("the tiers rank in the config's order, which the ledger pins to ADR 0054's", () => {
    // Reversed, not shown would rank above pilot size and the pilot phrasing would pass;
    // research/tests/test_claims_ledger.py refuses such a config.
    const reversed = { ...planted("not shown"), tiers: [...TIERS].reverse() };
    expect(refusedPhrasings(reversed).map((p) => p.id)).toEqual(["P-confirm"]);
  });

  test("a negation earlier in the clause drops the hit, one in another clause does not", () => {
    expect(findHits("x.md", "We never say the arm supports H1.", refused)).toEqual([]);
    expect(findHits("x.md", "Not this one, but the arm supports H1.", refused)).toHaveLength(1);
  });
});

describe("applyExemptions", () => {
  const hit: Hit = {
    file: "d.md",
    line: 3,
    phrasing: "P-pilot",
    text: "so H1's pilot found it",
    why: "w",
  };
  const exemption = {
    file: "d.md",
    phrasing: "P-pilot",
    text: "pilot found it",
    why: "w",
    until: "u",
  };

  test("lets a matching hit stand", () => {
    expect(applyExemptions([hit], [exemption])).toEqual({ hits: [], stale: [] });
  });

  test("an exemption matching nothing is stale, so it is removed once it ends", () => {
    expect(applyExemptions([], [exemption])).toEqual({ hits: [], stale: [exemption] });
    const other = { ...exemption, file: "e.md" };
    expect(applyExemptions([hit], [other])).toEqual({ hits: [hit], stale: [other] });
  });
});

describe("check and the command on a planted repository", () => {
  function plantedRoot(): string {
    const root = mkdtempSync(join(tmpdir(), "engram-check-claims-"));
    mkdirSync(join(root, "research", "configs"), { recursive: true });
    mkdirSync(join(root, "docs", "log"), { recursive: true });
    const config = { ...planted("not shown"), scan: ["README.md", "docs/log"] };
    writeFileSync(join(root, CONFIG), JSON.stringify(config));
    writeFileSync(join(root, "README.md"), "fine\n");
    const entry = (supersedes: string, body: string) =>
      `---\ndate: 2026-12-01\nsupersedes: ${supersedes}\n---\n\n${body}\n`;
    writeFileSync(join(root, "docs/log/a.md"), entry("none", "The arm supports H1."));
    writeFileSync(join(root, "docs/log/b.md"), entry("docs/log/a.md", "Restated."));
    writeFileSync(join(root, "docs/log/_template.md"), entry("none", "The arm supports H2."));
    return root;
  }

  test("scans current log entries only, superseded ones and the template left out", () => {
    const root = plantedRoot();
    expect(scannedFiles(["docs/log"], root)).toEqual(["docs/log/b.md"]);
    expect(check(loadConfig(join(root, CONFIG)), root)).toEqual([]);
  });

  test("check reports a hit and a stale exemption, and the command exits 1", () => {
    const root = plantedRoot();
    writeFileSync(join(root, "README.md"), "The pilot supports H1.\n");
    const config = loadConfig(join(root, CONFIG));
    config.exemptions = [
      { file: "README.md", phrasing: "P-pilot", text: "x", why: "w", until: "u" },
    ];
    writeFileSync(join(root, CONFIG), JSON.stringify(config));
    const problems = check(config, root);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/^README\.md:1: phrasing P-confirm/);
    expect(problems[1]).toMatch(/exemption for README\.md \(P-pilot, "x"\) matches nothing/);
    const run = spawnSync(process.execPath, [resolve("scripts/check-claims.ts")], {
      cwd: root,
      encoding: "utf8",
      timeout: 20_000,
    });
    expect(run.status).toBe(1);
    expect(run.stderr).toContain("README.md:1: phrasing P-confirm");
  }, 30_000);
});

describe("the committed config and the repository", () => {
  const config = loadConfig(CONFIG);
  const shared = JSON.parse(readFileSync(SHARED, "utf8")) as {
    sentences: { text: string; hits: string[] }[];
    tiers: { set: Record<string, string>; not_refused: string[] }[];
  };

  test("every pattern compiles in JavaScript as in Python", () => {
    for (const p of config.phrasings) expect(() => new RegExp(p.pattern, "gi"), p.id).not.toThrow();
  });

  test("scans the READMEs, the register, every draft and the current log entries", () => {
    const files = scannedFiles(config.scan);
    for (const f of ["README.md", "docs/research/positioning.md", "docs/research/results.md"])
      expect(files).toContain(f);
    expect(files).toContain("research/thesis/drafts/design.md");
    expect(files).not.toContain("docs/log/2026-11-21-answers-decision-gate-d.md");
    expect(files).toContain("docs/log/2026-12-01-pc4-decision-gate-d-entry-reworded.md");
  });

  test.each(shared.sentences)("the shared case $text hits $hits", ({ text, hits }) => {
    const found = findHits("x.md", text, refusedPhrasings(config)).map((h) => h.phrasing);
    expect(found).toEqual(hits);
  });

  test.each(shared.tiers)(
    "with $set, the refused phrasings are those the shared file says",
    (c) => {
      const claims = config.claims.map((x) => ({ ...x, tier: c.set[x.id] ?? x.tier }));
      const refused = refusedPhrasings({ ...config, claims }).map((p) => p.id);
      const expected = config.phrasings
        .map((p) => p.id)
        .filter((id) => !c.not_refused.includes(id));
      expect(refused).toEqual(expected);
    },
  );

  test("every file the config scans passes, each exemption still matching", () => {
    expect(check(config)).toEqual([]);
  });
});
