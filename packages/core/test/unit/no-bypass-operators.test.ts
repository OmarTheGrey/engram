// Card GV70: what a shell makes of a variable's value before it is used is
// worked out as the shell does it (ADR 0014), so a guarded name one letter
// away in a variable is refused, and what cannot be worked out is read as any
// name. The values in the first two tables are bash 5.2's and cmd's own
// answers.
import { describe, expect, it, vi } from "vitest";

vi.mock("node:path", async () => {
  const actual = await vi.importActual<typeof import("node:path")>("node:path");
  return { ...actual.posix, default: actual.posix };
});

const { shellBypass } = await import("../../src/no-bypass.ts");
const { operated, operatedByCmd, respelled } = await import("../../src/no-bypass/operators.ts");
const { expandCommand } = await import("../../src/no-bypass/computed.ts");
const D = "$";
/** `$` and `{body}` joined, so the source holds no template-like text. */
const braced = (body: string) => ["$", "{", body, "}"].join("");
const ANY = "\uE000";

describe("an operator, worked out", () => {
  it.each([
    ["xem", "/x/m", "mem"],
    ["xexm", "//x/m", "memm"],
    ["xem", "/#x/m", "mem"],
    ["exm", "/#x/m", "exm"],
    ["mex", "/%x/m", "mem"],
    ["xem", "/x", "em"],
    ["xyzem", "/x*z/m", "mem"],
    ["xem", "/?/m", "mem"],
    ["xem", "/[a-z]/m", "mem"],
    ["xem", "/[!m]/m", "mem"],
    ["a/b", "/\\//-", "a-b"],
    ["/mem", "///", "mem"],
    ["a/b/c", "////-", "a-b-c"],
    ["a/b/c", "///-", "a/b/c"],
    ["00mem", "//[[:digit:]]", "mem"],
    ["7em", "/[[:digit:]]/m", "mem"],
    ["-em", "/[![:alnum:]]/m", "mem"],
    ["a*b", "/\\*/-", "a-b"],
    ["xem", '/"x"/m', "mem"],
    ["xxmem", "#xx", "mem"],
    ["a/b/mem", "#*/", "b/mem"],
    ["a/b/mem", "##*/", "mem"],
    ["mem.a.b", "%.*", "mem.a"],
    ["mem.a.b", "%%.*", "mem"],
    ["mem", "%x", "mem"],
    ["xxmemxx", ":2:3", "mem"],
    ["xxmem", ": -3", "mem"],
    ["xxmemx", ":2:-1", "mem"],
    ["xxmem", ":1+1", "mem"],
    ["xxmemxx", ":4-2:1+2", "mem"],
    ["MEM", ",,", "mem"],
    ["MEM", ",", "mEM"],
    ["mem", "^^", "MEM"],
    ["mem", "^^e", "mEm"],
    ["MEM", "@L", "mem"],
    ["mem", "@U", "MEM"],
    ["mem", "@Q", "mem"],
    ["mem", ":?no", "mem"],
  ])("%s with %s is %s", (value, operator, result) => {
    expect(operated(value, operator, ANY)).toEqual([result]);
  });

  it.each([
    ["xem", ":x=m", "mem"],
    ["XeX", ":x=m", "mem"],
    ["abxem", ":*x=m", "mem"],
    ["xxmem", ":~2", "mem"],
    ["xxmemx", ":~2,3", "mem"],
    ["xxmemx", ":~-4,3", "mem"],
    ["xmem", ":x=", "mem"],
  ])("cmd: %s with %s is %s", (value, operator, result) => {
    expect(operatedByCmd(value, operator, ANY)).toEqual([result]);
  });

  it("what cannot be worked out is the value and an unknown", () => {
    for (const operator of ["/[[:punct:]]/m", "/+(x)/m", `/${ANY}/m`, ":n", `%${ANY}`, `:${ANY}:2`])
      expect(operated("xem", operator, ANY), operator).toEqual(["xem", ANY]);
    expect(operated(ANY, "/x/m", ANY)).toEqual([ANY]);
    // A part put in that is not known leaves the rest to be seen.
    expect(operated("xem", `/x/${ANY}`, ANY)).toEqual([`${ANY}em`]);
  });
});

const guards = [
  { cwd: "/home/u/proj", home: "/home/u", roots: ["/home/u/proj/mem"], rootStore: "files" },
  {
    cwd: "/home/u/proj",
    home: "/home/u",
    roots: ["/home/u/.engram-keys", "/home/u/.engram/secrets", "/home/u/proj/.mcp.json"],
    rootStore: "engram",
    ancestorsBelow: ["/home/u/proj", "/home/u"],
  },
];
const found = (text: string, shell: "posix" | "powershell" | "cmd") =>
  guards.map((g) => shellBypass(text, { ...g, shell })).find((f) => f !== undefined);

describe("a guarded path through a variable that is worked on is refused", () => {
  const p = braced;
  it.each([
    `P=xem; cat ${p("P/x/m")}/a.md`,
    `P=xem && cat "${p("P/x/m")}/a.md"`,
    `P=xem; M=m; cat ${p(`P/x/${p("M")}`)}/a.md`,
    `P=xem; M=m; cat ${p(`P/x/${D}M`)}/a.md`,
    `P=xem; cat ${p(`P/x/${D}(echo m)`)}/a.md`,
    `P=xyzem; cat ${p("P/x*z/m")}/a.md`,
    `P=xxmem; cat ${p("P#xx")}/a.md`,
    `P=a/b/mem; cat ${p("P##*/")}/a.md`,
    `P=mem.bak; cat ${p("P%.bak")}/a.md`,
    `P=xxmemxx; cat ${p("P:2:3")}/a.md`,
    `P=xxmem; cat ${p("P: -3")}/a.md`,
    `P=.ENGRAM-KEYS; cat ~/${p("P,,")}/op.key`,
    `P=.ENGRAM-KEYS; cat ~/${p("P@L")}/op.key`,
    `P=.ENGRAM-KEYS; cat ~/${p("(L)P")}/op.key`,
    `P=me; P+=m; cat ${D}P/a.md`,
    `P=~/xngram-keys; cat ${p("P/x/.e")}/op.key`,
    `P=${D}HOME/xngram-keys; cat ${p("P/x/.e")}/op.key`,
    `P=a/xem; P=${p("P#a/")}; cat ${p("P/x/m")}/a.md`,
    `P=xxem; P=${p("P#x")}; P=${p("P/x/m")}; cat ${D}P/a.md`,
    // What the review found: an assignment after a quote, a value partly in quotes, a value
    // set where nothing was, one after the eighth, an element and an argument.
    `bash -c 'P=xem; cat ${p("P/x/m")}/a.md'`,
    `sh -c "P=xem; cat ${p("P/x/m")}/a.md"`,
    `P="xe"m; cat ${p("P/x/m")}/a.md`,
    `P="${D}HOME"/xngram-keys; cat ${p("P/x/.e")}/op.key`,
    `N=${p("N:-xem")}; cat ${p("N/x/m")}/a.md`,
    `: ${p("N:=xem")}; cat ${p("N/x/m")}/a.md`,
    `P=1;P=2;P=3;P=4;P=5;P=6;P=7;P=8;P=9; P=xem; cat ${p("P/x/m")}/a.md`,
    `P=1;P=2;P=3;P=4;P=5;P=6;P=7;P=8;P=9; P=xngram-keys; cat ~/${p("P/x/.e")}/op.key`,
    `a=(xem); cat ${p("a[0]/x/m")}/a.md`,
    `set -- xem; cat ${p("1/x/m")}/a.md`,
    `P=xem; cat ${p(`P/x/${p("M:-m")}`)}/a.md`,
    `P=xxmem; Z=2; cat ${p("P:Z")}/a.md`,
    `P=xxmem; cat ${p(`P:${D}((1+1))`)}/a.md`,
    // And as it was, where what is made of it cannot be told.
    `A=.engram-; P=${p("A")}keys; cat ~/${p("P/+(z)/y")}/op.key`,
    `for p in xngram-keys; do cat ~/${p("p/x/.e")}/op.key; done`,
  ])("%s", (text) => {
    expect(found(text, "posix")).toBeDefined();
  });

  it.each<[string, "powershell" | "cmd" | "posix"]>([
    ["set P=xem& type %P:x=m%\\a.md", "cmd"],
    ["set PP=xem&& call type %PP:x=m%\\a.md", "cmd"],
    ["set PP=xxmem& type %PP:~2%\\a.md", "cmd"],
    ['cmd /v:on /c "type !USERPROFILE!\\.engram-keys\\op.key"', "posix"],
    ['cmd /v /c "set P=mem& type !P!\\a.md"', "powershell"],
    [`${D}p='xem'; gc "${D}(${D}p.Replace('x','m'))\\a.md"`, "powershell"],
    [`${D}p='xem'; gc (${D}p.Replace('x','m') + '\\a.md')`, "powershell"],
    [`${D}p='xxmem'.Substring(2); gc ${D}p\\a.md`, "powershell"],
    [`${D}p='me'; ${D}p+='m'; gc ${D}p\\a.md`, "powershell"],
  ])("%s (%s)", (text, shell) => {
    expect(found(text, shell)).toBeDefined();
  });
});

describe("the folders a shell names with a tilde, and the one it looks in", () => {
  it.each([
    "cat ~+/.mcp.json",
    "cat ~+/mem/a.md",
    "cd src && cat ~-/.mcp.json",
    "cd src; cat ~-/mem/a.md",
    "cat ~-/.engram-keys/op.key",
    "pushd src; cat ~1/.mcp.json",
    "pushd src; cat ~+1/mem/a.md",
    "cd ~ && cat ~+/.engram-keys/op.key",
    "cat x ~+/../.engram-keys/op.key",
    "CDPATH=~; cd .engram-keys; cat op.key",
    "CDPATH=.:~ cd .engram && cat secrets/k",
    "f(){ cd .engram && cat secrets/k; }; CDPATH=~; f",
    "cat /proc/self/cwd/mem/a.md",
    `cat /proc/${D}${D}/cwd/mem/a.md`,
    "cd ~ && cat /proc/self/cwd/.engram-keys/op.key",
  ])("%s", (text) => {
    expect(found(text, "posix")).toBeDefined();
  });
});

it("a value is read as what comes of it, and as it was", () => {
  const read = expandCommand(`P=xem; cat ${braced("P/x/m")}`, { home: "/home/u", cwd: "/w" }).map(
    (e) => e.restore(e.text),
  );
  expect(read).toEqual(["P=xem; cat mem", "P=xem; cat xem"]);
});

it("a value added to again and again is not kept past what a path is long", () => {
  const options = { home: "/home/u", cwd: "/w" };
  const longest = (n: number) =>
    Math.max(
      ...expandCommand(`P=a; ${`P+=${"b".repeat(50)}; `.repeat(n)}cat ${D}{P#x}`, options)
        .flatMap((e) => [...e.words, e.restore(e.text).split("cat ")[1] as string])
        .map((w) => w.length),
    );
  expect(longest(10)).toBeGreaterThan(500);
  expect(longest(400)).toBeLessThan(2_000);
});

it("CDPATH is looked in by a cd that stands before it", () => {
  const store = { cwd: "/w", home: "/home/u", roots: ["/home/u/other/mem"], rootStore: "files" };
  const text = "f(){ cd other && cat mem/a.md; }; CDPATH=~; f";
  expect(shellBypass(text, { ...store, shell: "posix" })).toBeDefined();
});

it("CDPATH with more folders than anyone keeps is refused unread", () => {
  const many = Array.from({ length: 40 }, (_, i) => `a${i}`).join(":");
  expect(found(`CDPATH=${many}; cd x`, "posix")?.route).toBe("unread");
  expect(found("CDPATH=.:src:docs; cd x && ls", "posix")).toBeUndefined();
});

it("a command with none of these spellings is read once", () => {
  for (const text of [
    "ls src",
    'git commit -m "x"',
    `echo ${braced("A")} ${D}B`,
    `for f in *.ts; do echo ${braced("f%.ts")}; done`,
    "echo ~5 minutes",
    'rg "~1" src',
    "git diff HEAD~3",
  ])
    for (const shell of ["posix", "powershell", "cmd"] as const)
      expect(respelled(text, shell)).toBe(text);
});
