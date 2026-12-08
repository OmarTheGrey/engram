// Card TW21: core's rules for ingestion (packages/core/src/ingest.ts), pure.
// The authorship rule (ADR 0063, decision 4): only a person's typed turn
// whose id, when the source names one, is the owner's is the owner's own.
// The span check: content equals the cached record's text at the span, code
// unit for code unit, the record's text unchanged since it was cached. The
// dedup key, the provenance reference and the cache folder name. Property
// cases on fast-check, seeded from the test's name.
import { createHash } from "node:crypto";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  AUTHOR_ROLES,
  authorship,
  checkSpan,
  commitCounts,
  commitMessageBody,
  commitPath,
  commitPeriod,
  commitStatement,
  dedupKey,
  EXPERTISE_MIN_COMMITS,
  extractDuplicates,
  ingestKind,
  ingestLogKey,
  ingestRef,
  ingestRoot,
  isBareAcknowledgement,
  isOwnRecord,
  landExtracted,
  latestTime,
  type MemoryItem,
  parseIngestRef,
  personFolder,
  type RecordAuthor,
  receiptLimits,
  screenStaged,
  textSha256,
  workspaceDotEngram,
} from "../../src/index.ts";

const seed = (name: string) => createHash("sha256").update(name).digest().readInt32LE(0);
const source = (text: string) => ({ text, text_sha256: textSha256(text) });
const HEX = "a".repeat(64);

describe("authorship", () => {
  const typed: RecordAuthor = { role: "person", id: null, typed: true };

  it("finds a typed turn of a single-user source the owner's own", () => {
    expect(authorship(typed, { ids: [] })).toBe("own");
    expect(isOwnRecord(typed, { ids: ["dana@example.test"] })).toBe(true);
  });

  it("finds a turn a harness filled not typed, whoever's turn it is", () => {
    expect(authorship({ ...typed, typed: false }, { ids: [] })).toBe("not-typed");
  });

  it("finds another named person's turn theirs, and the owner's named turn the owner's", () => {
    const identity = { ids: ["U0DANA"] };
    expect(authorship({ ...typed, id: "U0BOB" }, identity)).toBe("other-person");
    expect(authorship({ ...typed, id: "U0DANA" }, identity)).toBe("own");
    // Ids are compared exactly: no case folding of a member id.
    expect(authorship({ ...typed, id: "u0dana" }, identity)).toBe("other-person");
  });

  it("never finds an agent's, a tool's or a system's record the owner's, even marked typed", () => {
    for (const role of ["agent", "tool", "system"] as const)
      expect(authorship({ role, id: null, typed: true }, { ids: [] })).toBe(role);
  });

  it("holds the rule over every author: own exactly when a typed person's turn names no other id", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...AUTHOR_ROLES),
        fc.option(fc.constantFrom("a", "b", "c"), { nil: null }),
        fc.boolean(),
        fc.subarray(["a", "b", "c"]),
        (role, id, isTyped, ids) => {
          const own = isOwnRecord({ role, id, typed: isTyped }, { ids });
          expect(own).toBe(role === "person" && isTyped && (id === null || ids.includes(id)));
        },
      ),
      { seed: seed("authorship rule") },
    );
  });
});

describe("checkSpan", () => {
  it("passes content equal to the whole text, and to a span of it", () => {
    const s = source("I prefer small commits with one change each.");
    expect(checkSpan("I prefer small commits with one change each.", s)).toEqual({ ok: true });
    expect(checkSpan("small commits", s, { start: 9, end: 22 })).toEqual({ ok: true });
  });

  it("refuses content that differs by one character, by case or by whitespace", () => {
    const s = source("Keep error messages in the imperative.");
    for (const content of [
      "Keep error messages in the imperative!",
      "keep error messages in the imperative.",
      "Keep  error messages in the imperative.",
      "Keep error messages in the imperative. ",
    ]) {
      const r = checkSpan(content, s);
      expect(r.ok, content).toBe(false);
    }
    expect(checkSpan("Keep error", s, { start: 0, end: 10 })).toEqual({ ok: true });
    expect(checkSpan("Keep Error", s, { start: 0, end: 10 })).toMatchObject({
      ok: false,
      reason: expect.stringContaining("code unit 5"),
    });
  });

  it("refuses a span outside the text, an empty span and one that splits a surrogate pair", () => {
    const s = source("ab😀cd");
    expect(checkSpan("x", s, { start: 3, end: 99 }).ok).toBe(false);
    expect(checkSpan("", s, { start: 2, end: 2 })).toMatchObject({
      ok: false,
      reason: expect.stringContaining("empty"),
    });
    expect(checkSpan("b\ud83d", s, { start: 1, end: 3 })).toMatchObject({
      ok: false,
      reason: expect.stringContaining("surrogate pair"),
    });
    expect(checkSpan("\ude00c", s, { start: 3, end: 5 })).toMatchObject({
      ok: false,
      reason: expect.stringContaining("surrogate pair"),
    });
    expect(checkSpan("b😀c", s, { start: 1, end: 5 })).toEqual({ ok: true });
  });

  it("refuses a cached record whose text no longer hashes to its recorded sha256", () => {
    const edited = { text: "Put blockers first.", text_sha256: textSha256("Put blockers last.") };
    expect(checkSpan("Put blockers first.", edited)).toMatchObject({
      ok: false,
      reason: expect.stringContaining("sha256"),
    });
  });

  it("passes every slice of any text, and fails it after any one code unit changes", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 60, unit: "binary" }),
        fc.nat(),
        fc.nat(),
        fc.nat(),
        (text, a, b, at) => {
          const s = source(text);
          const n = [...text].length;
          // A span on code point boundaries, so it never splits a pair.
          const points = [...text];
          const i = a % n;
          const j = i + 1 + (b % (n - i));
          const start = points.slice(0, i).join("").length;
          const end = points.slice(0, j).join("").length;
          const slice = text.slice(start, end);
          expect(checkSpan(slice, s, { start, end })).toEqual({ ok: true });
          const k = at % slice.length;
          const changed = slice.slice(0, k) + (slice[k] === "x" ? "y" : "x") + slice.slice(k + 1);
          expect(checkSpan(changed, s, { start, end }).ok).toBe(false);
        },
      ),
      { seed: seed("span slices") },
    );
  });
});

describe("dedupKey", () => {
  it("is the plane's normalised content hash: case and spacing do not split a prompt", () => {
    expect(dedupKey("Run the linter before pushing.")).toBe(
      dedupKey("  run the  linter before pushing.\n"),
    );
    expect(dedupKey("Run the linter before pushing.")).not.toBe(
      dedupKey("Run the tests before pushing."),
    );
  });
});

describe("ingestRef", () => {
  const ref = {
    batch: "01960000-0000-7000-8000-000000000001",
    source: "claude-code",
    sha256: HEX,
    locator: "line:12/block:0",
  };

  it("writes the reference a staged row carries and reads it back", () => {
    const text = ingestRef(ref);
    expect(text).toBe(`ingest:${ref.batch}/claude-code/sha256:${HEX}#line:12/block:0`);
    expect(parseIngestRef(text)).toEqual(ref);
  });

  it("refuses parts it could not read back, and reads no other reference", () => {
    expect(() => ingestRef({ ...ref, batch: "a/b" })).toThrow(/batch/);
    expect(() => ingestRef({ ...ref, source: "x y" })).toThrow(/source/);
    expect(() => ingestRef({ ...ref, sha256: "ABC" })).toThrow(/sha256/);
    expect(() => ingestRef({ ...ref, locator: "" })).toThrow(/locator/);
    expect(() => ingestRef({ ...ref, locator: "a\nb" })).toThrow(/locator/);
    expect(parseIngestRef("claude-memory:line-3")).toBeUndefined();
    expect(parseIngestRef(`ingest:b/s/sha256:${HEX}`)).toBeUndefined();
  });

  it("reads back every reference it writes", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Za-z0-9._-]{1,20}$/),
        fc.stringMatching(/^[a-z-]{1,15}$/),
        fc.stringMatching(/^[0-9a-f]{64}$/),
        fc.string({ minLength: 1, maxLength: 40 }).filter((l) => !/[\r\n]/.test(l)),
        (batch, src, sha256, locator) => {
          const r = { batch, source: src, sha256, locator };
          expect(parseIngestRef(ingestRef(r))).toEqual(r);
        },
      ),
      { seed: seed("ref round trip") },
    );
  });
});

describe("personFolder", () => {
  it("makes a person scope one safe path segment that reads back", () => {
    expect(personFolder("person:dana")).toBe("person%3Adana");
    expect(personFolder("person:Dana")).toBe("person%3A%44ana");
    expect(decodeURIComponent(personFolder("person:Dana"))).toBe("person:Dana");
  });

  it("escapes a leading or trailing dot and a Windows device name", () => {
    expect(personFolder("..")).toBe("%2E%2E");
    expect(personFolder("con")).toBe("%63on");
    expect(personFolder("lpt1.txt")).toBe("%6Cpt1.txt");
    expect(personFolder("a.")).toBe("a%2E");
    expect(() => personFolder("")).toThrow();
  });

  it("gives distinct ids distinct names, even where a file system ignores case", () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 12 }), fc.string({ maxLength: 12 }), (a, b) => {
        fc.pre(a !== "" && b !== "" && a !== b);
        const fa = personFolder(a);
        const fb = personFolder(b);
        expect(fa.toLowerCase()).not.toBe(fb.toLowerCase());
        expect(fa).toMatch(/^[a-z0-9._%A-F-]+$/);
        expect(fa).not.toMatch(/^\.|\.$/);
      }),
      { seed: seed("folder names") },
    );
  });
});

describe("the workspace's .engram folder and ingest root", () => {
  it("is the log's folder when it is named .engram, else the home's", () => {
    expect(workspaceDotEngram("/w/.engram/engram.db", "/h")).toMatch(/[\\/]w[\\/]\.engram$/);
    expect(workspaceDotEngram("/w/logs/engram.db", "/h")).toMatch(/[\\/]h[\\/]\.engram$/);
    expect(workspaceDotEngram(undefined, "/h")).toMatch(/[\\/]h[\\/]\.engram$/);
    expect(ingestRoot(undefined, "/h")).toMatch(/[\\/]h[\\/]\.engram[\\/]ingest$/);
  });
});

describe("screenStaged (the review fix pass of card TW21, finding 4)", () => {
  it("names the secret and personal-data rules a row matches, whatever a policy turns on, never the values", () => {
    expect(screenStaged("Keep the minutes short and in plain words.")).toEqual({ ok: true });
    const key = screenStaged("Use the deploy key AKIAQWERTYUIOPASDFGH for the bucket.");
    expect(key).toEqual({ ok: false, kinds: ["secret/aws-access-key"] });
    expect(JSON.stringify(key)).not.toContain("AKIA");
    expect(screenStaged("Write to dana.example@example.test today.")).toEqual({
      ok: false,
      kinds: ["pii/email"],
    });
    expect(screenStaged("My card is 4111 1111 1111 1111.")).toMatchObject({ ok: false });
  });

  it("fails closed on text longer than the guards scan", () => {
    expect(screenStaged("x ".repeat(40_000))).toEqual({ ok: false, kinds: ["screen/too-long"] });
  });
});

describe("ingestLogKey (finding 2)", () => {
  it("gives each log its own folder name, stable, and never the log's id itself", () => {
    const a = ingestLogKey("0f".repeat(16));
    expect(a).toMatch(/^[0-9a-f]{24}$/);
    expect(ingestLogKey("0f".repeat(16))).toBe(a);
    expect(ingestLogKey("1e".repeat(16))).not.toBe(a);
    expect(a).not.toContain("0f0f0f");
    expect(() => ingestLogKey("")).toThrow();
  });
});

describe("the receipt's account of the cache (finding 6)", () => {
  it("states the files deleted, or that the cache could not be deleted, as what the receipt cannot prove", () => {
    const deleted = receiptLimits(
      [{ kind: "outside", name: "ingest-cache", files_deleted: 3 }],
      "redact",
      null,
    ).filter((l) => l.target === "ingest-cache");
    expect(deleted).toHaveLength(1);
    expect(deleted[0]?.what).toContain("deleted 3 files");
    const failed = receiptLimits(
      [{ kind: "outside", name: "ingest-cache", files_deleted: null }],
      "redact",
      null,
    ).filter((l) => l.target === "ingest-cache");
    expect(failed[0]?.what).toContain("could not be deleted");
  });
});

// Card TW25: what core decides of a candidate an injected model extracted
// from staged records. Every span names a record of the batch and lies in
// it; a verbatim span of the person's own record lands as `import`, naming
// the selecting model beside its span; a quote the model changed is refused;
// a paraphrase lands as `model`; nothing rests on another party's words or on
// a bare acknowledgement alone (Honcho's rules, ported by packages/twin-agpl).
describe("landExtracted (card TW25)", () => {
  const SHA = "a".repeat(64);
  const own: RecordAuthor = { role: "person", id: null, typed: true };
  const record = (text: string, author: RecordAuthor = own, ts: string | null = null) => ({
    ...source(text),
    author,
    ts,
    ref: {
      batch: "b1",
      source: "claude-export",
      sha256: SHA,
      locator: `file:c.json/m${text.length}`,
    },
  });
  const records = [
    record("Keep my weekly status notes under two hundred words.", own, "2026-09-30T12:00:00.000Z"),
    record("Shall I put blockers first in every note?", { role: "agent", id: null, typed: false }),
    record("yes, the first one", own, "2026-09-30T12:02:00.000Z"),
    record("ok thanks!", own),
    record("I review every pull request on Fridays.", { role: "person", id: "dana", typed: true }),
  ];
  const identity = { ids: ["me"] };
  const MODEL = "scripted/extract-1";
  const span = (idx: number, text: string, from = 0) => ({
    idx,
    start: from,
    end: from + text.length,
  });
  const NOTE = "Keep my weekly status notes under two hundred words.";

  it("lands a verbatim span of the person's own record as import, naming the model beside the span", () => {
    const landed = landExtracted(
      { type: "preference", text: NOTE, verbatim: true, spans: [span(0, NOTE)] },
      records,
      identity,
      MODEL,
    );
    expect(landed.land).toBe("import");
    if (landed.land !== "import") return;
    expect(landed.content).toBe(NOTE);
    expect(landed.stated_at).toBe("2026-09-30T12:00:00.000Z");
    const ref = parseIngestRef(landed.ref);
    expect(ref?.sha256).toBe(SHA);
    expect(ref?.locator).toBe(`file:c.json/m${NOTE.length}#span=0-${NOTE.length}#model=${MODEL}`);
  });

  it("files a keyed candidate as a profile fact whose value is the span, and refuses a key its type has no facet for", () => {
    const landed = landExtracted(
      { type: "preference", text: NOTE, verbatim: true, spans: [span(0, NOTE)], key: "documents" },
      records,
      identity,
      MODEL,
    );
    expect(landed.land === "import" && landed.content).toEqual({
      facet: "preferences",
      key: "documents",
      value: NOTE,
    });
    expect(
      landExtracted(
        { type: "fact", text: NOTE, verbatim: true, spans: [span(0, NOTE)], key: "documents" },
        records,
        identity,
        MODEL,
      ).land,
    ).toBe("refused");
  });

  it("refuses a quote the model altered by one character, with the span check's reason", () => {
    const altered = "Keep my weekly status notes under two hundred words!";
    expect(
      landExtracted(
        { type: "preference", text: altered, verbatim: true, spans: [span(0, altered)] },
        records,
        identity,
        MODEL,
      ),
    ).toEqual({
      land: "refused",
      reason: expect.stringContaining("differs from the source at code unit 51"),
    });
  });

  it("never lands a span inside another party's record as import, nor a fact resting only on one", () => {
    const dana = "I review every pull request on Fridays.";
    for (const verbatim of [true, false])
      expect(
        landExtracted(
          { type: "fact", text: dana, verbatim, spans: [span(4, dana)] },
          records,
          identity,
          MODEL,
        ),
      ).toEqual({ land: "refused", reason: expect.stringContaining("no record the person wrote") });
    const agent = records[1]?.text as string;
    expect(
      landExtracted(
        { type: "fact", text: agent, verbatim: true, spans: [span(1, agent)] },
        records,
        identity,
        MODEL,
      ).land,
    ).toBe("refused");
  });

  it("refuses a fact listing a message index that does not exist, or a span outside its record", () => {
    expect(
      landExtracted(
        { type: "fact", text: "x", verbatim: false, spans: [{ idx: 9, start: 0, end: 1 }] },
        records,
        identity,
        MODEL,
      ),
    ).toEqual({ land: "refused", reason: expect.stringContaining("index 9") });
    expect(
      landExtracted(
        { type: "fact", text: "x", verbatim: false, spans: [{ idx: 0, start: 0, end: 999 }] },
        records,
        identity,
        MODEL,
      ),
    ).toEqual({ land: "refused", reason: expect.stringContaining("outside the record") });
  });

  it("lands a paraphrase as model and an answer to a proposal as assent, but nothing from a bare acknowledgement", () => {
    const paraphrase = landExtracted(
      {
        type: "preference",
        text: "me puts blockers first in every status note.",
        verbatim: false,
        spans: [span(1, records[1]?.text as string), span(2, "yes, the first one")],
      },
      records,
      identity,
      MODEL,
    );
    expect(paraphrase.land).toBe("model");
    if (paraphrase.land === "model") {
      expect(paraphrase.stated_at).toBe("2026-09-30T12:02:00.000Z");
      expect(parseIngestRef(paraphrase.ref)?.locator).toContain(`#paraphrase=1,2#model=${MODEL}`);
    }
    expect(
      landExtracted(
        { type: "fact", text: "me is grateful.", verbatim: false, spans: [span(3, "ok thanks!")] },
        records,
        identity,
        MODEL,
      ),
    ).toEqual({ land: "refused", reason: expect.stringContaining("bare acknowledgement") });
    expect(isBareAcknowledgement(" OK, thanks! ")).toBe(true);
    expect(isBareAcknowledgement("yes")).toBe(false);
  });
});

describe("extractDuplicates (card TW25)", () => {
  const item = (n: number, content: string, kind: "import" | "model" | "user" = "model") =>
    ({
      id: `01920000-0000-7000-8000-${String(n).padStart(12, "0")}`,
      class: "semantic",
      content,
      provenance: { kind },
    }) as MemoryItem;
  const MORNINGS = "person:p reviews pull requests in the mornings, before standup.";
  const MORNINGS_NEAR = "person:p reviews pull requests in the mornings before standup.";

  it("keeps the person's import over a model guess listed before it (review, finding 1)", () => {
    const guess = item(1, MORNINGS_NEAR, "model");
    const quote = item(2, MORNINGS, "import");
    const found = extractDuplicates([guess, quote]);
    expect(found.get(guess.id)).toEqual({ of: quote.id, by: "near" });
    expect(found.has(quote.id)).toBe(false);
    const same = item(3, MORNINGS, "model");
    expect(extractDuplicates([same, quote]).get(same.id)).toEqual({ of: quote.id, by: "strict" });
  });

  it("names a candidate that repeats a memory already held, and never a held one (review, finding 3)", () => {
    const held = item(1, MORNINGS, "user");
    const heldTwin = item(2, MORNINGS, "user");
    const repeat = item(5, MORNINGS, "import");
    const near = item(6, MORNINGS_NEAR, "model");
    const found = extractDuplicates([repeat, near], [held, heldTwin]);
    expect(found.get(repeat.id)).toEqual({ of: held.id, by: "strict" });
    expect(found.get(near.id)?.of).toBe(held.id);
    expect(found.has(held.id) || found.has(heldTwin.id)).toBe(false);
  });

  it("finds the latest time as an instant, whatever its precision (review, finding 4)", () => {
    expect(latestTime(["2026-10-01T09:00:00.500Z", "2026-10-01T09:00:00Z", null])).toBe(
      "2026-10-01T09:00:00.500Z",
    );
    expect(latestTime([null])).toBeNull();
  });

  it("names a repeat by the strict hash and a near duplicate by the lint, each against the earlier one", () => {
    const items = [
      item(1, "person:p reviews pull requests in the mornings, before standup."),
      item(2, "person:p  reviews pull requests in the mornings, before standup."),
      item(3, "person:p reviews pull requests in the mornings before standup."),
      item(4, "person:p signs status notes with initials only."),
    ];
    const found = extractDuplicates(items);
    expect(found.get(items[1]?.id as string)).toEqual({ of: items[0]?.id, by: "strict" });
    expect(found.get(items[2]?.id as string)).toEqual({ of: items[0]?.id, by: "near" });
    expect(found.has(items[3]?.id as string)).toBe(false);
    expect(found.has(items[0]?.id as string)).toBe(false);
  });
});

// Card TW23: the kind a record is staged as, decided in core (review finding 9).
describe("ingestKind", () => {
  const ids = { ids: ["dana"] };
  it("stages the owner's words as import, another person's only when asked and as external", () => {
    expect(ingestKind({ role: "person", id: "dana", typed: true }, ids)).toBe("import");
    expect(ingestKind({ role: "person", id: "bob", typed: true }, ids)).toBeUndefined();
    expect(ingestKind({ role: "person", id: "bob", typed: true }, ids, "external")).toBe(
      "external",
    );
    expect(
      ingestKind({ role: "person", id: "bob", typed: false }, ids, "external"),
    ).toBeUndefined();
    expect(ingestKind({ role: "agent", id: null, typed: true }, ids, "external")).toBeUndefined();
  });
});

// Card TW23: the commit statistic, a `tool` row's words reproducible from the commits.
describe("commit statistic", () => {
  const touch = (hash: string, ts: string, ...files: string[]) => ({ hash, ts, files });

  it("names a file's folder, cut to four segments, and the root as a dot", () => {
    expect(commitPath("src/policy/check.ts")).toBe("src/policy");
    expect(commitPath("a/b/c/d/e/f.ts")).toBe("a/b/c/d");
    expect(commitPath("README.md")).toBe(".");
    expect(commitPath("src\\net\\tcp.ts")).toBe("src/net");
  });

  it("takes the period as the author date's year in UTC, and refuses a non-time", () => {
    expect(commitPeriod("2026-12-31T23:30:00-02:00")).toBe("2027");
    expect(commitPeriod("2026-01-01T00:30:00+02:00")).toBe("2025");
    expect(() => commitPeriod("yesterday")).toThrow(/not a time/);
  });

  it("counts each commit once per path, states only the minimum and up, ordered by period then path", () => {
    const commits = [
      touch("1", "2026-03-01T00:00:00Z", "src/policy/a.ts", "src/policy/b.ts"),
      touch("2", "2026-03-02T00:00:00Z", "src/policy/a.ts", "docs/x.md"),
      touch("3", "2026-03-03T00:00:00Z", "src/policy/c.ts", "docs/y.md"),
      touch("4", "2025-03-03T00:00:00Z", "src/policy/c.ts"),
      touch("5", "2026-04-03T00:00:00Z", "docs/z.md"),
      touch("6", "2026-04-04T00:00:00Z", "README.md"),
    ];
    expect(commitCounts(commits)).toEqual([
      { path: "docs", period: "2026", commits: 3 },
      { path: "src/policy", period: "2026", commits: 3 },
    ]);
    expect(EXPERTISE_MIN_COMMITS).toBe(3);
  });

  it("gives the same counts whatever the order of the commits", () => {
    const arb = fc.array(
      fc.record({
        hash: fc.constantFrom("a1", "b2", "c3", "d4", "e5", "f6", "a7", "b8"),
        ts: fc.constantFrom("2025-06-01T00:00:00Z", "2026-06-01T00:00:00Z"),
        files: fc.array(fc.constantFrom("a/x.ts", "a/y.ts", "b/z.ts", "top.md"), {
          maxLength: 3,
        }),
      }),
      { maxLength: 30 },
    );
    fc.assert(
      fc.property(arb, (commits) => {
        expect(commitCounts([...commits].reverse())).toEqual(commitCounts(commits));
      }),
      { seed: seed("commit counts order") },
    );
  });

  it("states a count in one sentence of numbers and names only", () => {
    expect(commitStatement({ path: "src/policy", period: "2026", commits: 41 }, "billing")).toBe(
      "Authored 41 commits touching src/policy in 2026, in the git history of billing.",
    );
    expect(commitStatement({ path: ".", period: "2025", commits: 3 }, "r")).toBe(
      "Authored 3 commits touching the repository's root in 2025, in the git history of r.",
    );
  });
});

// The review fix pass of card TW23, finding 1: a commit's trailers name
// third parties (co-authors, reviewers, sign-offs), so only the body is staged.
describe("commitMessageBody", () => {
  it("drops a last paragraph made only of git trailers", () => {
    const message =
      "Wire the ledger export\n\nKeeps the totals in one place.\n\nCo-authored-by: Bob <bob@example.org>\nReviewed-by: Carol <carol@example.org>\nSigned-off-by: Dana <dana@example.org>\n";
    expect(commitMessageBody(message)).toBe(
      "Wire the ledger export\n\nKeeps the totals in one place.",
    );
    // A folded value and a space before the separator are a trailer's too, as git reads them.
    expect(
      commitMessageBody("Fix the loader\n\nCo-authored-by : Bob\n  <bob@example.org>\nBug: 12"),
    ).toBe("Fix the loader");
    expect(
      commitMessageBody("Fix the loader\r\n\r\nSigned-off-by: Bob <bob@example.org>\r\n"),
    ).toBe("Fix the loader");
  });

  it("keeps a last paragraph that is prose, though it holds a colon", () => {
    for (const message of [
      "Fix the loader\n\nThe cause: a stale cache entry.",
      "Fix the loader\n\nSee the notes: they explain it.\nCo-authored-by: Bob <bob@example.org>",
    ])
      expect(commitMessageBody(message)).toBe(message);
  });

  it("keeps a subject alone, whatever its shape, and trims the ends", () => {
    expect(commitMessageBody("Docs: fix a typo")).toBe("Docs: fix a typo");
    expect(commitMessageBody("\n  Fix the loader  \n\n")).toBe("Fix the loader");
  });
});
