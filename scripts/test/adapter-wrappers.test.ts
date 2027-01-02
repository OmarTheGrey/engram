// Card GV71: no wrapper of a store forgets an optional method of the Adapter
// contract. The contract's optional methods (a conditional delete, a search)
// are how a store says what it can do, and the plane falls back without a
// word where one is missing, so a wrapper that lists the methods it forwards
// and leaves one out takes a guarantee away unseen: the opener's sealing
// wrapper did, and an outside edit was lost. The optional methods are read
// from the contract itself (packages/core/src/adapter.ts), so a new one is
// asked of every wrapper from the day it is added.
//
// Judged: every object literal, and every class, in the repository's
// TypeScript that spells out `write`, `read`, `delete` and `list`. A literal
// that spreads the store it wraps (`{ ...inner, ... }`) or lies over it
// (`Object.assign(Object.create(inner), { ... })`) inherits what it does not
// name. Every other one is a wrapper that must have each optional method, or
// say why not in a comment inside it, `no <method>: <reason>`, unless it is a
// store of its own, listed below: one not on that list is judged as a wrapper,
// so a new one is never passed over.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import type * as TS from "../../packages/cli/node_modules/typescript/lib/typescript.js";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
// The compiler API is TypeScript 5's, which packages/cli has; the native 7 that `make lint` runs does not ship
// it (docs/deps.md), and this folder sees only that one, for the types too.
const ts = createRequire(join(ROOT, "packages", "cli", "package.json"))("typescript") as typeof TS;

/** The adapters that hold the records themselves and wrap no store: a file, and what declares each in it. */
const STORES = [
  "packages/adapters/src/fake/index.ts#createFakeAdapter",
  "packages/adapters/src/files/index.ts#createFilesAdapter",
  "packages/adapters/src/letta/index.ts#createLettaAdapter",
  "packages/adapters/src/mcp-memory/index.ts#createMcpMemoryAdapter",
  "packages/adapters/src/mem0/index.ts#createMem0Adapter",
  "packages/adapters/test/conformance/validity.ts#createValidityAdapter",
  "packages/core/src/plane/simulate.ts#scratchStore",
  "packages/server/src/workspace.ts#NO_STORE",
];

const REQUIRED = ["write", "read", "delete", "list"];

const parse = (path: string, text: string) =>
  ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

function walk(node: TS.Node, visit: (n: TS.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (n) => walk(n, visit));
}

/** The optional methods of the `Adapter` interface in `text`, in its order. */
function optionalMethods(text: string): string[] {
  const out: string[] = [];
  walk(parse("adapter.ts", text), (n) => {
    if (!ts.isInterfaceDeclaration(n) || n.name.text !== "Adapter") return;
    for (const m of n.members)
      if (m.questionToken !== undefined && m.name !== undefined) out.push(m.name.getText());
  });
  return out;
}

/** The names a literal gives its object, those of a literal it spreads on a condition included. */
function namesOf(node: TS.ObjectLiteralExpression | TS.ClassLikeDeclaration): {
  names: Set<string>;
  inherits: boolean;
} {
  const names = new Set<string>();
  let inherits = false;
  if (ts.isClassLike(node)) {
    for (const m of node.members) if (m.name !== undefined) names.add(m.name.getText());
    inherits = node.heritageClauses?.some((h) => h.token === ts.SyntaxKind.ExtendsKeyword) ?? false;
    return { names, inherits };
  }
  const spread = (e: TS.Expression): void => {
    if (ts.isParenthesizedExpression(e)) spread(e.expression);
    else if (ts.isConditionalExpression(e)) {
      spread(e.whenTrue);
      spread(e.whenFalse);
    } else if (ts.isBinaryExpression(e)) spread(e.right);
    else if (ts.isObjectLiteralExpression(e)) for (const n of namesOf(e).names) names.add(n);
    // `...inner`, `...workspace.adapter`: every method of the object spread.
    else inherits = true;
  };
  for (const p of node.properties)
    if (ts.isSpreadAssignment(p)) spread(p.expression);
    else if (p.name !== undefined) names.add(p.name.getText().replace(/^["']|["']$/g, ""));
  return { names, inherits };
}

/** `Object.assign(<anything>, literal)`: the literal lies over an object that has the rest. */
function assigned(node: TS.Node): boolean {
  const call = node.parent;
  return (
    ts.isCallExpression(call) &&
    call.expression.getText() === "Object.assign" &&
    call.arguments[0] !== node
  );
}

/** The outermost function, class or variable `node` is declared in. */
function declaredIn(node: TS.Node): string {
  let name = "";
  for (let n: TS.Node | undefined = node; n !== undefined; n = n.parent)
    if (
      (ts.isFunctionDeclaration(n) || ts.isVariableDeclaration(n) || ts.isClassDeclaration(n)) &&
      n.name !== undefined
    )
      name = n.name.getText();
  return name;
}

interface Found {
  within: string;
  /** The optional methods it neither has nor says it leaves out. */
  missing: string[];
}

/** Every adapter `text` spells out that inherits nothing, with what it forgets of `optional`. */
function adaptersIn(path: string, text: string, optional: readonly string[]): Found[] {
  const source = parse(path, text);
  const found: Found[] = [];
  walk(source, (n) => {
    if (!ts.isObjectLiteralExpression(n) && !ts.isClassLike(n)) return;
    const { names, inherits } = namesOf(n);
    if (inherits || assigned(n) || !REQUIRED.every((m) => names.has(m))) return;
    const body = n.getFullText(source);
    found.push({
      within: declaredIn(n),
      missing: optional.filter(
        (m) => !names.has(m) && !new RegExp(String.raw`//\s*no ${m}: \S`).test(body),
      ),
    });
  });
  return found;
}

/**
 * The repository's TypeScript under `dir`, as git lists it: every tracked file
 * that is there, and every new one git does not ignore. Not as the folder lists
 * it: pi-import-rule.test.ts writes probes beside the sources, which git
 * ignores, and takes them away while this reads.
 */
function sources(dir: string): string[] {
  const listed = execFileSync(
    "git",
    ["ls-files", "-z", "--cached", "--others", "--exclude-standard", "--", dir],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 2 ** 26 },
  );
  return [...new Set(listed.split("\0"))]
    .filter((f) => /\.(ts|mts|tsx)$/.test(f) && !f.endsWith(".d.ts"))
    .filter((f) => !f.split("/").includes("vendor"))
    .map((f) => join(ROOT, f))
    .filter((p) => existsSync(p));
}

const CONTRACT = readFileSync(join(ROOT, "packages", "core", "src", "adapter.ts"), "utf8");
const OPTIONAL = optionalMethods(CONTRACT);

describe("card GV71: what the scan sees", () => {
  const judge = (literal: string, optional: readonly string[] = ["deleteIf", "search"]) =>
    adaptersIn("probe.ts", literal, optional).map((f) => f.missing);
  const four = "write: a, read: b, delete: c, list: d";

  test("the optional methods come from the contract, and a new one joins them by being declared", () => {
    expect(OPTIONAL).toEqual([
      "deleteIf",
      "search",
      "history",
      "diagnostics",
      "derivedFields",
      "survey",
      "matches",
    ]);
    const more = CONTRACT.replace("  search?(", "  brandNew?(): void;\n  search?(");
    expect(optionalMethods(more)).toContain("brandNew");
    expect(judge(`const x = { ${four}, deleteIf: e, search: f };`, optionalMethods(more))).toEqual([
      ["brandNew", ...OPTIONAL.filter((m) => m !== "deleteIf" && m !== "search")],
    ]);
  });

  test("a wrapper that leaves one out is named, however the method is given elsewhere", () => {
    expect(judge(`const x = { ${four} };`)).toEqual([["deleteIf", "search"]]);
    expect(judge(`mark<Adapter>({ ${four}, ...(i.search ? { search: f } : {}) });`)).toEqual([
      ["deleteIf"],
    ]);
    expect(judge(`const x = { ${four}, ...(i.search && { search: f }), deleteIf };`)).toEqual([[]]);
    expect(
      judge("class W { write() {} async read() {} delete() {} list() {} search() {} }"),
    ).toEqual([["deleteIf"]]);
  });

  test("a wrapper that says why it leaves one out passes, and an empty reason does not", () => {
    expect(
      judge(`const x = { ${four}, search: f,\n // no deleteIf: the store is read only\n };`),
    ).toEqual([[]]);
    expect(judge(`const x = { ${four}, search: f,\n // no deleteIf:\n };`)).toEqual([["deleteIf"]]);
  });

  test("a literal over the store it wraps inherits the rest, and an object that is no adapter is passed over", () => {
    expect(judge(`const x = { ...inner, ${four} };`)).toEqual([]);
    expect(judge(`const x = Object.assign(Object.create(inner), { ${four} });`)).toEqual([]);
    expect(judge("const x = { read: a, write: b };")).toEqual([]);
  });
});

test("card GV71: every wrapper of a store in the repository has each optional method, or says why not", () => {
  const forgotten: string[] = [];
  const stores: string[] = [];
  let wrappers = 0;
  // The listing is whole: this file is in it, and a source of each kind it is to read.
  expect(sources("scripts")).toContain(join(ROOT, "scripts", "test", "adapter-wrappers.test.ts"));
  expect(sources("packages").length).toBeGreaterThan(1000);
  for (const dir of ["packages", "scripts", "test"])
    for (const path of sources(dir)) {
      const text = readFileSync(path, "utf8");
      if (!/\bdelete\b/.test(text) || !/\blist\b/.test(text)) continue;
      const name = relative(ROOT, path).split(sep).join("/");
      if (name === "scripts/test/adapter-wrappers.test.ts") continue;
      for (const f of adaptersIn(path, text, OPTIONAL)) {
        const declared = `${name}#${f.within}`;
        if (STORES.includes(declared)) stores.push(declared);
        else {
          wrappers++;
          if (f.missing.length > 0) forgotten.push(`${declared} drops ${f.missing.join(", ")}`);
        }
      }
    }
  expect(forgotten).toEqual([]);
  // The list of stores is exact: no name on it is stale, and none covers two adapters.
  expect(stores.sort()).toEqual(STORES);
  expect(wrappers).toBeGreaterThanOrEqual(3);
});
