// What a source file says of itself, read from its syntax tree (card GV59a):
// for the surfaces that keep no list a program can import. Each function
// takes the file's text, so a test plants a thing into the source and not
// into the inventory. TypeScript 5.9's compiler API parses; nothing is
// type-checked and nothing is run.
import ts from "typescript";
import type { Act } from "./entry.ts";

function parse(path: string, text: string): ts.SourceFile {
  const kind = path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, kind);
}

function walk(node: ts.Node, visit: (n: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (n) => walk(n, visit));
}

/** The method names of an interface, in order, each once (an overload is one method). */
export function interfaceMethods(path: string, text: string, name: string): string[] {
  const out: string[] = [];
  walk(parse(path, text), (n) => {
    if (!ts.isInterfaceDeclaration(n) || n.name.text !== name) return;
    for (const m of n.members)
      if (m.name !== undefined && (ts.isMethodSignature(m) || ts.isPropertySignature(m)))
        out.push(m.name.getText());
  });
  if (out.length === 0) throw new Error(`${path}: no interface ${name}`);
  return [...new Set(out)];
}

/**
 * The operations an adapter's file gives its adapter: the members of each
 * object that has both `write` and `read`, and what is set on it afterwards
 * (`adapter.search = ...`), of those the contract names.
 */
export function operations(path: string, text: string, contract: readonly string[]): string[] {
  const out = new Set<string>();
  walk(parse(path, text), (n) => {
    if (ts.isObjectLiteralExpression(n)) {
      const names = n.properties.flatMap((p) => (p.name === undefined ? [] : [p.name.getText()]));
      if (names.includes("write") && names.includes("read")) for (const m of names) out.add(m);
    }
    if (
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(n.left) &&
      n.left.expression.getText() === "adapter"
    )
      out.add(n.left.name.text);
  });
  return contract.filter((m) => out.has(m));
}

/** A handler a server's app registers: the verb and the first argument as written. */
export interface Registration {
  verb: string;
  path: string;
}

/** Every handler and every piece of middleware a file gives its `app`, in order. */
export function registrations(path: string, text: string): Registration[] {
  const verbs = new Set(["get", "post", "put", "delete", "patch", "on", "all", "notFound", "use"]);
  const out: Registration[] = [];
  walk(parse(path, text), (n) => {
    if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression)) return;
    const { expression, name } = n.expression;
    if (expression.getText() !== "app" || !verbs.has(name.text)) return;
    // Middleware is named by what makes it; an inline one by its path alone.
    const args = n.arguments
      .filter((a) => !ts.isFunctionLike(a))
      .map((a) => (ts.isCallExpression(a) ? a.expression.getText() : a.getText()));
    out.push({ verb: name.text, path: args.join(" ") });
  });
  return out;
}

/** Every call of `<object>.on("<event>", ...)`: the events a pi extension handles. */
export function handled(path: string, text: string, object: string): string[] {
  const out: string[] = [];
  walk(parse(path, text), (n) => {
    if (!ts.isCallExpression(n) || n.expression.getText() !== `${object}.on`) return;
    const first = n.arguments[0];
    if (first !== undefined && ts.isStringLiteralLike(first)) out.push(first.text);
  });
  return [...new Set(out)];
}

/** The string literals a file compares `args[0]` with: the subcommands a handler takes itself. */
export function firstWords(path: string, text: string): string[] {
  const out: string[] = [];
  walk(parse(path, text), (n) => {
    if (
      ts.isBinaryExpression(n) &&
      n.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken &&
      n.left.getText() === "args[0]" &&
      ts.isStringLiteralLike(n.right)
    )
      out.push(n.right.text);
  });
  return [...new Set(out)];
}

/** The function a node stands in, by the nearest name; the file itself outside one. */
function within(node: ts.Node): string {
  for (let n: ts.Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.name !== undefined)
      return n.name.getText();
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer !== undefined) {
      if (ts.isFunctionLike(n.initializer) || ts.isObjectLiteralExpression(n.initializer))
        return n.name.text;
    }
  }
  return "(module)";
}

/** The enclosing functions of a node by name, nearest first. */
function enclosing(node: ts.Node): string[] {
  const out: string[] = [];
  for (let n: ts.Node | undefined = node.parent; n !== undefined; n = n.parent) {
    if ((ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.name !== undefined)
      out.push(n.name.getText());
    if (
      ts.isVariableDeclaration(n) &&
      ts.isIdentifier(n.name) &&
      n.initializer !== undefined &&
      ts.isFunctionLike(n.initializer)
    )
      out.push(n.name.text);
  }
  return out;
}

/**
 * Where a file starts work that repeats beside the calls, by the function it
 * is started in: `setInterval` under any object, a clock's `every(<ms>, run)`,
 * `watch` and `watchFile` of node:fs, and a `setTimeout` that calls again the
 * function it stands in. A timer handed on under another name is not seen.
 */
export function repeats(path: string, text: string): string[] {
  const file = parse(path, text);
  const watched = new Set<string>();
  walk(file, (n) => {
    if (
      ts.isImportSpecifier(n) &&
      /^watch(File)?$/.test((n.propertyName ?? n.name).text) &&
      /fs/.test(n.parent.parent.parent.getText())
    )
      watched.add(n.name.text);
  });
  const out: string[] = [];
  walk(file, (n) => {
    if (!ts.isCallExpression(n)) return;
    const callee = n.expression;
    const name = ts.isPropertyAccessExpression(callee)
      ? callee.name.text
      : ts.isIdentifier(callee)
        ? callee.text
        : "";
    const [first, second] = n.arguments;
    const every =
      name === "every" && second !== undefined && first !== undefined && !ts.isFunctionLike(first);
    const watches =
      watched.has(callee.getText()) || /^(fs|promises)\.watch(File)?$/.test(callee.getText());
    const again =
      name === "setTimeout" &&
      first !== undefined &&
      enclosing(n).some((f) => new RegExp(`\\b${f}\\b`).test(first.getText()));
    if (name === "setInterval" || every || watches || again) out.push(within(n));
  });
  return out;
}

/** The functions a function of a file calls by their plain names, each once: the steps of a long one. */
export function steps(path: string, text: string, name: string): string[] {
  const out = new Set<string>();
  walk(parse(path, text), (n) => {
    if (!ts.isVariableDeclaration(n) || n.name.getText() !== name) return;
    if (n.initializer === undefined || !ts.isFunctionLike(n.initializer)) return;
    walk(n.initializer, (c) => {
      if (ts.isCallExpression(c) && ts.isIdentifier(c.expression)) out.add(c.expression.text);
    });
  });
  if (out.size === 0) throw new Error(`${path}: no function ${name} that calls anything`);
  return [...out];
}

/**
 * The ids of a terminal screen's buttons, each once: every string
 * `button:<name>` of the file, and the id of every `{ kind: "button", id }`.
 */
export function buttons(path: string, text: string): string[] {
  const out = new Set<string>();
  walk(parse(path, text), (n) => {
    if (ts.isStringLiteralLike(n) && /^button:[a-z-]+$/.test(n.text)) out.add(n.text);
    if (!ts.isObjectLiteralExpression(n)) return;
    const of = (name: string) => {
      const p = n.properties.find(
        (x): x is ts.PropertyAssignment => ts.isPropertyAssignment(x) && x.name.getText() === name,
      )?.initializer;
      return p !== undefined && ts.isStringLiteralLike(p) ? p.text : undefined;
    };
    const id = of("id");
    if (of("kind") === "button" && id !== undefined) out.add(id);
  });
  return [...out].sort();
}

/** A control of the console: an element with a handler of its own. */
export interface Control {
  /**
   * Its test id; with none, its tag and event with what tells it apart: the
   * first test id inside it, its id, its class, or the component it is in. A
   * count comes only after all that, so a control put before it moves no name.
   */
  name: string;
  /** How a browser finds it, or null when nothing in the source tells it apart. */
  selector: string | null;
  /** The event a person makes: click, change, submit, keydown. */
  event: Act["event"];
}

/** The event that stands for an element's handlers: what a person does to it, never a hover or a focus. */
const EVENTS = ["submit", "click", "change", "keydown"] as const;

/** A test id written in the source, as a CSS selector and a name: a template's fixed parts when it is one. */
function testId(element: ts.JsxOpeningLikeElement): { name: string; selector: string } | null {
  const attr = element.attributes.properties.find(
    (a): a is ts.JsxAttribute => ts.isJsxAttribute(a) && a.name.getText() === "data-testid",
  );
  const value = attr?.initializer;
  if (value === undefined) return null;
  if (ts.isStringLiteral(value))
    return { name: value.text, selector: `[data-testid="${value.text}"]` };
  // A template's fixed parts: `${prefix}filter-${key}` is found by "filter-".
  let fixed = "";
  walk(value, (n) => {
    if (
      ts.isStringLiteralLike(n) ||
      ts.isTemplateHead(n) ||
      ts.isTemplateMiddle(n) ||
      ts.isTemplateTail(n)
    ) {
      if (n.text.length > fixed.length) fixed = n.text;
    }
  });
  return fixed === "" ? null : { name: `*${fixed}*`, selector: `[data-testid*="${fixed}"]` };
}

/** Every host element of a console file with a handler, in order, and every key listener on the window. */
export function controls(path: string, text: string): Control[] {
  const found: (Control & { tag: string })[] = [];
  const add = (name: string, selector: string | null, event: Act["event"], tag = "") =>
    found.push({ name, selector, event, tag });
  walk(parse(path, text), (n) => {
    if (
      ts.isCallExpression(n) &&
      /^(window|document)\.addEventListener$/.test(n.expression.getText())
    ) {
      const [event, listener] = n.arguments;
      if (event !== undefined && ts.isStringLiteral(event) && event.text === "keydown")
        add(`keys ${listener?.getText() ?? ""}`, "body", "keydown");
      return;
    }
    if (!ts.isJsxOpeningElement(n) && !ts.isJsxSelfClosingElement(n)) return;
    const tag = n.tagName.getText();
    if (!/^[a-z]/.test(tag)) return;
    const on = new Set(
      n.attributes.properties
        .filter(ts.isJsxAttribute)
        .map((a) => /^on([A-Z]\w*)$/.exec(a.name.getText())?.[1]?.toLowerCase()),
    );
    const event = EVENTS.find((e) => on.has(e));
    if (event === undefined) return;
    const own = testId(n);
    if (own !== null) return void add(own.name, own.selector, event, tag);
    // With no test id of its own, by the first one inside it: a form by its field.
    let inner: ReturnType<typeof testId> = null;
    if (ts.isJsxOpeningElement(n))
      walk(n.parent, (c) => {
        if (inner !== null || c === n) return;
        if (ts.isJsxOpeningElement(c) || ts.isJsxSelfClosingElement(c)) inner = testId(c);
      });
    const by = inner as ReturnType<typeof testId>;
    const attribute = (name: string) => {
      const value = n.attributes.properties
        .filter(ts.isJsxAttribute)
        .find((a) => a.name.getText() === name)?.initializer;
      return value !== undefined && ts.isStringLiteral(value) ? value.text : undefined;
    };
    const told = by?.name ?? attribute("id") ?? attribute("className") ?? enclosing(n)[0] ?? "";
    add(`${tag}.${event}(${told})`, by === null ? null : `${tag}:has(${by.selector})`, event, tag);
  });
  // One name on two elements: each with its tag, and a count only when that is the same too.
  const twice = (all: readonly { name: string }[], name: string) =>
    all.filter((c) => c.name === name).length > 1;
  const tagged = found.map((c) => ({
    ...c,
    name: twice(found, c.name) ? `${c.name}(${c.tag})` : c.name,
  }));
  const seen = new Map<string, number>();
  return tagged.map(({ name, selector, event }) => {
    const n = (seen.get(name) ?? 0) + 1;
    seen.set(name, n);
    return { name: n === 1 ? name : `${name}~${n}`, selector, event };
  });
}

/** A Makefile's targets, in order, each with its `##` line when it has one. */
export function targets(text: string): { name: string; help: string }[] {
  const out: { name: string; help: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Za-z0-9][A-Za-z0-9_.-]*)\s*:(?![=])[^#]*(?:##\s*(.*))?$/.exec(line);
    if (m !== null && !out.some((t) => t.name === m[1]))
      out.push({ name: m[1] as string, help: m[2] ?? "" });
  }
  return out;
}

/** The names in the first cell of each row of a Markdown table whose first header is `kind`. */
export function tableNames(text: string, kind: string): string[] {
  const lines = text.split(/\r?\n/);
  const at = lines.findIndex((l) => l.startsWith(`| ${kind} |`));
  if (at < 0) throw new Error(`no table of ${kind}`);
  const out: string[] = [];
  for (const line of lines.slice(at + 2)) {
    if (!line.startsWith("|")) break;
    const cell = line.split("|")[1] ?? "";
    out.push(...[...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1] as string));
  }
  return out;
}
