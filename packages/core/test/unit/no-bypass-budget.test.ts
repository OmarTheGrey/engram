// A shell check that always answers in time (card GV65): commands grown from
// the shapes that cost most, by themselves and inside each other, up to the
// size a command is read at, each decided far inside a hook's 60 seconds, and
// refused whenever a store is read anywhere in them; honest long commands
// allowed with most of the budget unspent; globs matched as the patterns they
// were read them; and an attempt recorded in time that its length sets.
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { LARGE_COMMAND, shellBypass } from "../../src/index.ts";
import { lastSpent, STEP_BUDGET } from "../../src/no-bypass/cost.ts";
import { parseGlob } from "../../src/no-bypass/glob.ts";
import { provablyHarmless } from "../../src/no-bypass.ts";
import { bypassAttempt } from "../../src/plane/bypass.ts";

const STORE = "C:/x/store";
const CHECKS = [
  { roots: [STORE], cwd: "C:/x", home: "C:/h", rootStore: "files" },
  {
    roots: ["C:/h/.engram-keys/k", "C:/x/.claude/settings.json"],
    cwd: "C:/x",
    home: "C:/h",
    rootStore: "engram",
    ancestorsBelow: ["C:/x", "C:/h"],
  },
] as const;
/** Four checks run in one hook at most; each has a quarter of its 60 s, on a machine far slower than this. */
const IN_TIME = 15_000;

const fill = (unit: string, n: number) => unit.repeat(Math.ceil(n / unit.length)).slice(0, n);
const many = (n: number, each: (i: number) => string, length: number) =>
  Array.from({ length: Math.ceil(n / length) }, (_, i) => each(i)).join("");
const D = "$";
/** What a command can be grown from without end, each a way some step of the check once multiplied. */
const SHAPES: Record<string, (n: number) => string> = {
  "values that name values": (n) =>
    ["a", "b", "c", "d"].map((v, i) => `${v}=${fill(`${D}${"bcde"[i]}`, n / 4)}; `).join("") +
    "e=1; echo $a",
  "defaults that name values": (n) =>
    `a=${fill(`${D}{b:-$c}`, n / 3)}; b=${fill(`${D}{c:-$d}`, n / 3)}; c=${fill(`${D}{d:-$a}`, n / 3)}; echo $a`,
  "one name, many values": (n) => `${fill("a=$a ", n / 2)} ${fill("$a ", n / 2)}`,
  "a chain of names": (n) =>
    `${many(n / 2, (i) => `v${i}=$v${i + 1};`, 12)}echo ${fill("$v1 ", n / 2)}`,
  arrays: (n) => `a=(${fill("$b x ", n / 2)}); b=(${fill("$a y ", n / 2)}); echo ${D}{a[0]} $a $b`,
  replacements: (n) => `a=1; echo ${fill(`${D}{a//b/$c} `, n)}`,
  "patterns taken off": (n) => `a=${fill("xy", n / 2)}; echo ${fill(`${D}{a%%*y*x} `, n / 2)}`,
  "patterns put in": (n) => `a=${fill("xy", n / 2)}; echo ${fill(`${D}{a//*x?/yy} `, n / 2)}`,
  "a value worked on again": (n) => `a=xy; ${fill(`a=${D}{a/x/xx}; `, n)}echo $a`,
  "a value added to": (n) => `a=x; ${fill("a+=$a; ", n)}echo $a`,
  "loops over words": (n) => `${fill("for a in x y z; do ", n)}echo ${D}{a/x/y}`,
  "a loop's head": (n) => `for${fill(" ", n)}a; echo ${D}{a/x/y}`,
  "cmd's parts": (n) => `set a=${fill("xy", n / 2)}& echo ${fill("%a:x=yy%", n / 2)}`,
  "method calls": (n) => `$a='xy'; ${fill("$a.Replace('x','yy') ", n)}`,
  "folders by a tilde": (n) => `cd a; cat ${fill("~-/x ", n)}`,
  "a long path before a glob": (n) => `cat /${fill("a/", n)}*`,
  "device paths": (n) => `cat ${fill("//?/GLOBALROOT/Device/HarddiskVolume1/x/ ", n)}`,
  "one device path": (n) => `cat //?/${fill("a:/", n)}`,
  "names with dots": (n) => `cat x/${fill("a. . ./", n)}`,
  "drives named": (n) => fill("subst x: /a; ", n),
  "programs run": (n) => fill("node src/main.ts; ", n),
  "programs given": (n) => `node ${fill("--import ./a.ts ", n)}`,
  "open expansions": (n) => `echo ${fill(`${D}{a:-`, n)}`,
  "open subscripts": (n) => `echo ${fill(`${D}{a[`, n)}`,
  "nested substitutions": (n) => `echo ${fill("$(a ", n)}`,
  arithmetic: (n) => `echo ${fill("$((1+$((2+", n)}`,
  backticks: (n) => `echo ${fill("`a` ", n)}`,
  braces: (n) => `echo ${fill("{a,b}", n)}`,
  "nested braces": (n) => `echo ${fill("{a,{b,", n / 2)}${fill("}}", n / 2)}`,
  ranges: (n) => `echo ${fill("{1..200}", n)}`,
  stars: (n) => `cat C:/x/s${fill("*o", n)}q`,
  "star folders": (n) => `ls C:/y/${fill("**/", n)}q`,
  "decoders in one segment": (n) => `echo ${fill("openssl enc ", n)}`,
  "decoders in substitutions": (n) => `echo ${fill("$(openssl enc ", n)}`,
  "interpreters in one segment": (n) => fill("python ", n),
  "an interpreter and space": (n) => `python${fill(" ", n)}x`,
  "decoded to files": (n) => fill("base64 -d > f; sh g; ", n),
  "messages of one tool": (n) => `git commit ${fill("-m 'a' ", n)}`,
  "folders moved to": (n) => many(n, (i) => `cd d${i}; `, 9),
  quotes: (n) => `echo ${fill("''", n)}cx`,
  "joined literals": (n) => `echo ${fill("'a'+", n)}'b'`,
  "lists to join": (n) => `echo ${fill("('a','b',", n)} -join`,
  backslashes: (n) => `echo ${fill("\\", n)}c$`,
  slashes: (n) => `echo ${fill("/", n)}x`,
  "here strings": (n) => fill("bash <<< ", n),
  "scripts in scripts": (n) => fill(`bash -c "`, n),
  letters: (n) => `md5sum -${fill("c", n)}1`,
  formats: (n) => `printf '${fill("%", n)}`,
  "a script block": (n) => `$x -join; where ${fill("a", n)}`,
  prose: (n) => `cat <<EOF\n${fill("lorem ipsum dolor sit amet\n", n)}EOF`,
};

/** Both checks of a hook on a command: what they answer, and how long the longer took. */
function judged(command: string) {
  let slowest = 0;
  let found: ReturnType<typeof shellBypass>;
  for (const check of CHECKS) {
    const start = performance.now();
    found ??= shellBypass(command, check);
    slowest = Math.max(slowest, performance.now() - start);
  }
  return { found, slowest };
}

describe("a command that would take too long is refused, in time", () => {
  it.each(Object.entries(SHAPES))(
    "%s, grown to the size a command is read at",
    (_name, make) => {
      let refused = false;
      for (let n = 250; n <= LARGE_COMMAND; n *= 4) {
        const { found, slowest } = judged(make(n - 100));
        expect(slowest, `${n} characters`).toBeLessThan(IN_TIME);
        // Once it is refused for its size it is refused for more.
        if (refused) expect(found?.route, `${n} characters`).toBe("unread");
        refused = found?.route === "unread";
      }
    },
    120_000,
  );

  it("the shapes inside each other, with a store read put anywhere, are refused, and in time", () => {
    const shape = fc.constantFrom(...Object.values(SHAPES));
    const around = fc.constantFrom<(s: string) => string>(
      (s) => s,
      (s) => `(${s})`,
      (s) => `$(${s})`,
      (s) => `bash -c '${s.replaceAll("'", "")}'`,
      (s) => `if true; then ${s}; fi`,
    );
    fc.assert(
      fc.property(
        fc.array(fc.tuple(shape, around, fc.integer({ min: 40, max: 16_000 })), {
          minLength: 1,
          maxLength: 4,
        }),
        fc.nat(),
        (parts, where) => {
          const commands = parts.map(([make, wrap, n]) => wrap(make(n)));
          commands.splice(where % (commands.length + 1), 0, `cat ${STORE}/a.md`);
          const { found, slowest } = judged(commands.join("\n"));
          expect(found).toBeDefined();
          expect(slowest).toBeLessThan(IN_TIME);
        },
      ),
      { seed: 65, numRuns: 60 },
    );
  }, 240_000);

  it("a refusal for size says so, and never that a store was reached", () => {
    const found = judged(SHAPES["decoders in one segment"]?.(30_000) as string).found;
    expect(found).toMatchObject({ route: "unread", store: "files" });
  });
});

/**
 * Card GV70's review: work of its rules that grew with the square of the text
 * and was not charged. 64 KB of numbers took 42 seconds, 22 of them in the
 * short path, which nothing can end. Each shape is grown past the size a
 * command is read at, and the short path is timed apart.
 */
const GROWN: Record<string, (n: number) => string> = {
  "numbers after a file": (n) => `node x.ts ${fill("1 ", n)}`,
  "numbers in a here-document": (n) => `cat <<EOF > a.ts\n${fill("12 7 31 4 ", n)}\nEOF`,
  "words after a program's text": (n) => `node -e x.ts ${fill("a ", n)}`,
  "a program's text": (n) => `node -e "${fill("const a = b + c; if (a) { d(a) } ", n)}" main.ts`,
  "imports of a program": (n) => `node -e "${many(n, (i) => `import('./m${i}/main.ts');`, 27)}"`,
  "options with values": (n) => `node ${many(n, (i) => `-a x${i} `, 8)}`,
  "commands of find": (n) => `find . ${fill("-exec python x ", n)} main.ts`,
  "wrappers of wrappers": (n) => `main.ts; ${fill("sudo -u x ", n)}`,
  "substitutions in quotes": (n) => `echo main.ts "${fill("$(a ", n)}"`,
  "CDPATH set again": (n) => `${many(n, (i) => `CDPATH=a${i}:b${i} `, 15)}cd x`,
  "one CDPATH": (n) => `CDPATH=${many(n, (i) => `a${i}:`, 6)}; cd x`,
  "paths of volumes": (n) => `cat ${many(n, (i) => `//?/Volume{${i}}/a. `, 19)}`,
  "paths of devices": (n) => `cat ${many(n, (i) => `//?/GLOBALROOT/d${i}/../x `, 26)}`,
  "here-documents never ended": (n) => fill("mount <<A\n", n),
  "folders named": (n) => many(n, (i) => `mount --bind a${i} b; `, 21),
  "values past the eighth": (n) =>
    `${many(n / 2, (i) => `a=x${i};`, 7)}${many(n / 2, (i) => `echo ${D}{a#x}/${i};`, 16)}`,
  "elements worked on": (n) => `a=(${fill("x y ", n / 2)}); echo ${fill(`${D}{a[0]/x/y} `, n / 2)}`,
  "open quotes of values": (n) => fill("a='", n),
};
describe("what card GV70 reads grows with the text, or is refused", () => {
  it.each(Object.entries(GROWN))(
    "%s, from 1 to 256 KB, in the check and in the short path",
    (_name, make) => {
      for (const n of [1_024, 16_384, 65_536, 262_144]) {
        const command = make(n);
        const { slowest } = judged(command);
        expect(slowest, `${n} characters`).toBeLessThan(IN_TIME);
        const start = performance.now();
        provablyHarmless(
          () => CHECKS.map((c) => shellBypass(command, c)).find((f) => f !== undefined),
          () => true,
        );
        // Nothing can end it from outside: a tenth of a hook's time, on a machine far slower than this.
        expect(performance.now() - start, `${n} characters, short`).toBeLessThan(6_000);
      }
    },
    120_000,
  );
});

describe("honest work is nowhere near the budget", () => {
  const code = (i: number) =>
    `  const row${i} = await db.get("select id, name from t where id = ?", [${i}]); // ${i}: it's one`;
  const blob = Buffer.from(Array.from({ length: 30_000 }, (_, i) => (i * 7919) % 251)).toString(
    "base64",
  );
  const HONEST: [string, string][] = [
    [
      "a heredoc of 600 lines of code",
      `cat <<'EOF' > src/rows.ts\n${Array.from({ length: 600 }, (_, i) => code(i)).join("\n")}\nEOF`,
    ],
    [
      "a heredoc of 800 lines of shell",
      `cat <<'EOF' > build.sh\n${Array.from({ length: 800 }, (_, i) => `if [ -f "out/$name-${i}.js" ]; then cp "out/$name-${i}.js" "$DEST/${i}/"; fi`).join("\n")}\nEOF`,
    ],
    [
      "a heredoc of 1,000 lines of prose",
      `cat <<'EOF' > notes.md\n${Array.from({ length: 1_000 }, (_, i) => `Line ${i} says that the plan holds, and why it does.`).join("\n")}\nEOF`,
    ],
    [
      "a commit message of 60 lines",
      `git add -A && git commit -m "$(cat <<'EOF'\n${Array.from({ length: 60 }, (_, i) => `- point ${i}: the reader's path and its test`).join("\n")}\nEOF\n)"`,
    ],
    [
      "a chain of 60 commands",
      Array.from(
        { length: 60 },
        (_, i) =>
          `mkdir -p out/${i} && node scripts/step-${i}.ts --in data/${i}.json --out out/${i}/r.json`,
      ).join(" && "),
    ],
    [
      "a python program of 200 lines",
      `python - <<'PY'\nimport json, sys\n${Array.from({ length: 200 }, (_, i) => `rows_${i} = [json.loads(line) for line in open("data/${i}.jsonl")]  # part ${i}`).join("\n")}\nprint(len(rows_1))\nPY`,
    ],
    [
      "a generated one-liner",
      `node -e "${Array.from({ length: 120 }, (_, i) => `console.log(${i}*${i}+1)`).join(";")}"`,
    ],
    ["a file of 40 KB in base64", `echo ${blob} > logo.b64`],
    [
      "500 files by name",
      `git add ${Array.from({ length: 500 }, (_, i) => `packages/core/test/unit/part-${i}.test.ts`).join(" ")}`,
    ],
    [
      "a loop over variables",
      `for f in $(ls src); do name=$(basename "$f" .ts); out="dist/${D}{name}.js"; npx esbuild "src/$f" --outfile="$out" && echo "$name: $out"; done`,
    ],
    [
      "a script that names each file by its parts",
      Array.from(
        { length: 150 },
        (_, i) =>
          `f=src/part-${i}.test.ts; base=${D}{f##*/}; out="dist/${D}{base%.test.ts}.js"; npx esbuild "$f" --outfile="$out"`,
      ).join("\n"),
    ],
    [
      "a script that adds up its arguments",
      `ARGS="-v"\n${Array.from({ length: 200 }, (_, i) => `ARGS+=" --in data/${i}.json"`).join("\n")}\nnode scripts/run.ts $ARGS`,
    ],
    [
      "a build line with its settings",
      `export NODE_ENV=production PORT=3000 LOG="$PWD/log" && cd packages/ui && pnpm install --frozen-lockfile && pnpm build 2>&1 | tee "$LOG/build.txt" | tail -50`,
    ],
  ];
  it.each(HONEST)("%s", (_name, command) => {
    for (const check of CHECKS) {
      expect(shellBypass(command, check), command.slice(0, 120)).toBeUndefined();
      expect(lastSpent() / STEP_BUDGET).toBeLessThan(0.5);
    }
  });
});

describe("a glob read as globs are", () => {
  /** The pattern a segment's glob was before (post-dogfood 9d95107c7). */
  const before = (segment: string) => {
    const source = segment
      .split(/(\*|\?|\[[^\]]*\])/)
      .map((part) =>
        part === "*"
          ? "[^/\\\\]*"
          : part === "?"
            ? "[^/\\\\]"
            : part.startsWith("[") && part.endsWith("]") && part.length > 2
              ? `[${part.slice(1, -1).replace(/^!/, "^").replace(/\\/g, "\\\\")}]`
              : part.replace(/[.+^${}()|\\\]]/g, "\\$&"),
      )
      .join("");
    try {
      return new RegExp(`^${source}$`, "i");
    } catch {
      return undefined;
    }
  };
  it("matches what the pattern matched", () => {
    const word = fc.array(
      fc.constantFrom(
        "*",
        "*",
        "?",
        "a",
        "B",
        "o",
        ".",
        "[ab]",
        "[!a]",
        "[a-c]",
        "-",
        "+",
        "(",
        "^",
      ),
      { maxLength: 9 },
    );
    const name = fc.array(fc.constantFrom("a", "b", "B", "o", "c", ".", "-", "+", "(", "^"), {
      maxLength: 9,
    });
    fc.assert(
      fc.property(word, name, (w, n) => {
        const text = w.join("");
        const old = before(text);
        const made = parseGlob(text, { fold: true, negates: /^!/ });
        expect(made?.glob.test(n.join("")), text).toBe(old?.test(n.join("")));
      }),
      { seed: 65, numRuns: 20_000 },
    );
  });

  it("takes a name's length times a word's, at most", () => {
    const made = parseGlob(`${"*a".repeat(5_000)}b`, {
      fold: true,
      negates: /^!/,
    });
    const start = performance.now();
    expect(made?.glob.test("a".repeat(5_000))).toBe(false);
    expect(performance.now() - start).toBeLessThan(IN_TIME);
  });
});

describe("what a block's record keeps of the attempt", () => {
  it("is the same line as before, and takes no longer for a longer command", () => {
    expect(bypassAttempt("cat a \r\n\n  | b\t c ")).toBe("cat a | b\t c");
    expect(bypassAttempt("API_KEY=abcd1234efgh cat store/a.md")).not.toContain("abcd1234efgh");
    const start = performance.now();
    for (const unit of [" ", "\n", "token", "A", "a\n "]) {
      const line = bypassAttempt(`cat store/a.md ${fill(unit, 1_000_000)}`);
      expect(line.length).toBeLessThanOrEqual(160);
      expect(line.startsWith("cat store/a.md")).toBe(true);
    }
    expect(performance.now() - start).toBeLessThan(IN_TIME);
  });
});
