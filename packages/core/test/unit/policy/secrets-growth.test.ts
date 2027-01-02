// The name rule and gitleaks' allowlists with one way to read a text (card
// GV66): each gives what the pattern it replaces gave, those patterns kept
// here word for word as the oracle, on generated text. That none grows faster
// than its text is scripts/test/patterns.test.ts's.
import fc from "fast-check";
import { describe, expect, test } from "vitest";
import { isSecretName, redactSecrets } from "../../../src/plane/bypass.ts";
import { isSecretWordName, nameWords, ONE_WAY, SECRET_NAME } from "../../../src/policy/secrets.ts";
import { GITLEAKS_ALLOW, GITLEAKS_RULES } from "../../../src/vendor/gitleaks-rules.ts";

const RUNS = { seed: 66, numRuns: 30_000 };
const text = (pieces: readonly string[], maxLength = 12) =>
  fc.array(fc.constantFrom(...pieces), { maxLength }).map((p) => p.join(""));

const STEMS = ["key", "token", "secret", "password", "passwd", "pwd", "auth", "credential"];
const NOT_SECRET = [
  ...["keyword", "keyboard", "monkey", "turnkey", "donkey", "hotkey", "whiskey"],
  ...["hockey", "jockey", "author", "authent", "tokeniz"],
];
const COUNT_WORDS = new Set([
  ...["max", "min", "prompt", "input", "output", "completion", "total", "num", "n", "count"],
  ...["cached", "reasoning", "context", "remaining", "used"],
]);
const wordsBefore = (name: string) =>
  name
    .replace(/([a-z])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z]{2,})/g, "$1_$2")
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((w) => w !== "");
function isSecretBefore(name: string): boolean {
  let rest = name.toLowerCase();
  if (rest.includes("authorization")) return true;
  const countWord = wordsBefore(name).some((w) => COUNT_WORDS.has(w));
  rest = rest.replace(/([a-z]*)tokens/g, (match, before: string) =>
    countWord || COUNT_WORDS.has(before) ? `${before}      ` : match,
  );
  for (const over of NOT_SECRET) rest = rest.replaceAll(over, " ".repeat(over.length));
  return STEMS.some((stem) => rest.includes(stem));
}
const NAME_BEFORE =
  "[A-Za-z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|PWD|AUTH|CREDENTIALS?)[A-Za-z0-9_]*";

const NAMES = [
  ...[
    "key",
    "KEY",
    "token",
    "tokens",
    "Tokens",
    "TOKENS",
    "secret",
    "auth",
    "author",
    "max",
    "MAX",
  ],
  ...["used", "n", "credentials", "pwd", "monkey", "authorization", "A", "B", "Ab", "Abc", "aB"],
  ...["a", "s", "_", "-", ".", "1", "\u017f", "\u212a", "\u0130", "\u00e9"],
];

describe("the name rule gives what its patterns gave", () => {
  test("a name's words, and whether it is a secret's", () => {
    let secret = 0;
    fc.assert(
      fc.property(text(NAMES), (name) => {
        expect(nameWords(name)).toEqual(wordsBefore(name));
        expect(isSecretWordName(name)).toBe(isSecretBefore(name));
        if (isSecretBefore(name)) secret++;
      }),
      RUNS,
    );
    expect(secret).toBeGreaterThan(1000);
    expect(secret).toBeLessThan(29_000);
  });

  test("every assignment it takes, name and value", () => {
    const VALUE = `(?:'[^']*'|"[^"]*"|\\S+)`;
    const before = () => new RegExp(`(\\b${NAME_BEFORE}=)${VALUE}`, "gi");
    const now = () => new RegExp(`(${SECRET_NAME}=)${VALUE}`, "gi");
    const pairs = (re: RegExp, s: string) => [...s.matchAll(re)].map((m) => [m.index, m[0], m[1]]);
    fc.assert(
      fc.property(text([...NAMES, "=", "=", "=", " ", "'", '"', "\n", "x"], 16), (s) => {
        expect(pairs(now(), s)).toEqual(pairs(before(), s));
      }),
      RUNS,
    );
  });

  test.each([
    ["MAX_TOKENS=100", "MAX_TOKENS=100"],
    ["tokenstokens=100", "tokenstokens=<redacted>"],
    ["APIKey=v", "APIKey=<redacted>"],
  ])("%s is kept as %s", (s, kept) => {
    expect(redactSecrets(s)).toBe(kept);
  });

  test("a long run of letters is no name of a secret's until it says so", () => {
    expect(isSecretName("a".repeat(50_000))).toBe(false);
    expect(isSecretName("A".repeat(50_000))).toBe(false);
    expect(isSecretName(`${"a".repeat(50_000)}key`)).toBe(true);
  });
});

describe("gitleaks' allowlists, each pattern with one way to match", () => {
  const PIECES: readonly string[] = [
    ...[
      "{{",
      "}}",
      "${{",
      "{",
      "}",
      "$",
      " ",
      " ",
      "\t",
      "env",
      "github",
      "secrets",
      ".a",
      ".",
      "a",
    ],
    ...["bC", "9", "_", "|", "(", ")", "'", '"', "=", "/", "&", "EXAMPLE", "AKIA", "\n", "\u2028"],
    ...["api", "-", ":jar:", ":", "jar", "A", "A_=", "a.=", "=\n", "KEY", "x"],
  ];
  const vendored = [GITLEAKS_ALLOW, ...GITLEAKS_RULES.flatMap((r) => r.allow ?? [])].flatMap(
    (a) => a.regexes,
  );

  test.each(ONE_WAY)("%s matches what it matched", (before, here) => {
    const uses = vendored.filter(([source]) => source.includes(before));
    // One the table no longer holds is not rewritten: the pair goes, or follows it.
    expect(uses.length).toBeGreaterThan(0);
    for (const [source, flags] of uses) {
      const was = new RegExp(source, flags);
      const is = new RegExp(
        source.replaceAll(before, () => here),
        flags,
      );
      let matched = 0;
      fc.assert(
        fc.property(text(PIECES), fc.nat(3), (s, k) => {
          // Half of them begun and ended as the anchored ones are.
          const t = k === 0 ? `{{${s}}}` : k === 1 ? `\${{ env.ab${s}}}` : s;
          if (was.test(t)) matched++;
          expect(is.test(t), JSON.stringify(t)).toBe(was.test(t));
        }),
        { seed: 66, numRuns: 40_000 },
      );
      expect(matched).toBeGreaterThan(100);
    }
  });
});
