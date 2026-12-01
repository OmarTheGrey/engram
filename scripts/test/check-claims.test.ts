// Card PC4: the phrasing check over README.md, docs/research/positioning.md and
// the thesis drafts, from research/configs/claims.json (ADR 0054, decision 3).
import { readFileSync } from "node:fs";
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
        pattern: "(?<!never )\\bsupports H[1-5]\\b",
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
    const text = "fine\nThe arm Supports H1 here.\nfine\nh1's pilot found a gap";
    expect(findHits("x.md", text, refused).map((h) => [h.line, h.phrasing])).toEqual([
      [2, "P-confirm"],
      [4, "P-pilot"],
    ]);
  });

  test("a lookbehind keeps a stated decision rule out", () => {
    expect(findHits("x.md", "the arm never supports H1", refused)).toEqual([]);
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

describe("the committed config and the repository", () => {
  const config = loadConfig(CONFIG);

  test("every pattern compiles in JavaScript as in Python", () => {
    for (const p of config.phrasings) expect(() => new RegExp(p.pattern, "i"), p.id).not.toThrow();
  });

  test("scans README.md, the positioning and every thesis draft", () => {
    const files = scannedFiles(config.scan);
    expect(files).toContain("README.md");
    expect(files).toContain("docs/research/positioning.md");
    expect(files).toContain("research/thesis/drafts/design.md");
    expect(files.filter((f) => f.startsWith("research/thesis/drafts/")).length).toBeGreaterThan(5);
  });

  test("refuses the confirmatory phrasings and the overstated tiers today", () => {
    const refused = refusedPhrasings(config).map((p) => p.id);
    expect(refused).toContain("BP01");
    expect(refused).toContain("BP05");
    expect(refused).toContain("BP12-H1");
  });

  test("README.md, the positioning and the drafts pass, each exemption still matching", () => {
    expect(check(config)).toEqual([]);
  });

  test("a planted overclaim in the README is refused", () => {
    const readme = `${readFileSync("README.md", "utf8")}\nOur pilot shows that enforcement beats instruction.\n`;
    const hits = findHits("README.md", readme, refusedPhrasings(config));
    expect(hits.map((h) => h.phrasing)).toEqual(["BP04"]);
    const sentence = "Store independence is a proven design property.";
    expect(
      findHits("README.md", sentence, refusedPhrasings(config)).map((h) => h.phrasing),
    ).toEqual(["BP05"]);
  });
});
