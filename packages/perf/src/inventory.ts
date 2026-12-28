// The list of everything Engram does (card GV59a): what ./sources.ts reads
// from each surface, joined with what ./spec/ says of it. The names come
// from the sources alone and the annotations are looked up by name, so a
// thing added to a source without an annotation, and an annotation whose
// thing is gone, are both problems, and `inventory` refuses to answer with
// any: nothing is left out in silence, and nothing listed is not there.
import type { CommandSpec, OptionSpec } from "@engram/cli/registry";
import { specOfWords } from "@engram/cli/tui/asks";
import {
  BACKENDS,
  BUDGETS,
  type BudgetClass,
  type Input,
  SIZES,
  type Size,
  STORES,
} from "./budgets.ts";
import type { Entry, Frozen, Json, Log, Problem, Run, Spec, Surface, Variant } from "./entry.ts";
import { readSources, routeTools, type Sources } from "./sources.ts";
import { ALIASES, COMMANDS, HELP } from "./spec/commands.ts";
import * as library from "./spec/library.ts";
import * as processes from "./spec/processes.ts";
import { APPS, ROUTES } from "./spec/routes.ts";
import * as screens from "./spec/screens.ts";
import { NEEDS_STORE } from "./spec/stores.ts";
import * as tools from "./spec/tools.ts";
import { DANA_MEMBER, LOGS } from "./world.ts";

export interface Inventory {
  entries: readonly Entry[];
  problems: readonly Problem[];
}

/** The annotation tables, each of which a test may hand an altered copy of. */
export interface Tables {
  commands: Readonly<Record<string, Spec>>;
  routes: Readonly<Record<string, Spec>>;
}

/** The workspace's flags a command's own registry entry takes, and does not already have on its line. */
export function withWorkspace(
  command: CommandSpec,
  argv: readonly string[],
  log: Log = "main",
): string[] {
  const options = (command.parse ?? command.options) as Readonly<Record<string, OptionSpec>>;
  const has = (flag: string) => argv.includes(`--${flag}`);
  const takes = (flag: string) =>
    Object.hasOwn(command.options, flag) && Object.hasOwn(options, flag);
  const out = [...argv];
  // Over a server the log, the policy and the store are the server's own.
  const workspace = has("server") ? {} : LOGS[log];
  for (const [flag, value] of Object.entries({ ...workspace, owner: "dana" }))
    if (takes(flag) && !has(flag)) out.push(`--${flag}`, value);
  // Without --owner no actor is named by default, and --member then describes none (engram audit).
  if (takes("member") && takes("as") && takes("owner") && !has("as") && !has("member"))
    out.push(...DANA_MEMBER.flatMap((m) => ["--member", m]));
  return out;
}

/** What an entry is measured over, from what it opens: a log, a store's folder, or neither. `writes`: it is refused with no store. */
function over(
  surface: Surface,
  run: Run,
  writes: boolean,
): Pick<Entry, "sizes" | "backends" | "stores"> {
  const all = Object.keys(SIZES) as Size[];
  // One adapter by itself: its own records, no log.
  if (surface === "store" && run.by === "call") return { sizes: all, backends: [], stores: [] };
  const words = run.by === "process" || run.by === "lifecycle" ? run.argv : [];
  const opens =
    run.by === "none" || run.by === "make"
      ? false
      : run.by === "process" || run.by === "lifecycle"
        ? words.some((w) => /^\$(\w*[dD]b|server)$/.test(w))
        : true;
  if (!opens) return { sizes: [], backends: [], stores: [] };
  // VACUUM and a truncating checkpoint are SQLite's (engram erase --reclaim).
  const backends = words.includes("--reclaim") ? BACKENDS.slice(0, 1) : BACKENDS;
  // A command that takes no --root opens no store, and one that names a kind of store has its own.
  const stores = words.includes("--store")
    ? []
    : writes
      ? STORES.slice(1)
      : run.by === "process" && !words.includes("--root") && !words.includes("$server")
        ? STORES.slice(0, 1)
        : STORES;
  return { sizes: all, backends, stores };
}

/** Joins the sources with the annotations: every entry, and every disagreement. */
export function build(sources: Sources, tables: Partial<Tables> = {}): Inventory {
  const commands = tables.commands ?? COMMANDS;
  const routes = tables.routes ?? ROUTES;
  const entries: Entry[] = [];
  const problems: Problem[] = [];

  const add = (
    surface: Surface,
    name: string,
    source: string,
    spec: Spec | Variant,
    more: Partial<Spec> = {},
    /** The route or the command it asks, when it is another name for one. */
    like?: string,
  ) => {
    const s = { ...more, ...spec } as Spec;
    entries.push({
      id: `${surface}/${name}`,
      surface,
      name,
      class: s.class,
      inputs: s.inputs,
      ...over(surface, s.run, NEEDS_STORE.has(like ?? name)),
      frozen: s.frozen ?? null,
      run: s.run,
      fresh: s.fresh === true,
      before: (s.before ?? []).map((argv) => {
        const command = specOfWords(argv);
        return command === undefined ? argv : withWorkspace(command, argv, s.log);
      }),
      log: s.log ?? "main",
      refused: s.refused === true,
      source,
      ...(s.note === undefined ? {} : { note: s.note }),
    });
  };
  /** A thing and its other paths; what a variant leaves out is the thing's own, but its note and what runs before it. */
  const addAll = (
    surface: Surface,
    name: string,
    source: string,
    spec: Spec,
    fix: (run: Run) => Run = (r) => r,
    frozen: Frozen | null = null,
  ) => {
    const { variants = {}, ...own } = spec;
    const base: Partial<Spec> = {
      class: own.class,
      inputs: own.inputs,
      ...(own.fresh === undefined ? {} : { fresh: own.fresh }),
      ...(own.log === undefined ? {} : { log: own.log }),
      ...(frozen === null ? {} : { frozen }),
    };
    add(surface, name, source, { ...own, run: fix(own.run) }, base);
    for (const [v, variant] of Object.entries(variants))
      add(surface, `${name}#${v}`, source, { ...variant, run: fix(variant.run) }, base);
  };
  /** Every found thing with its annotation, and what either side lacks. */
  const join = <F extends { name: string }, S>(
    surface: Surface,
    found: readonly F[],
    specs: Readonly<Record<string, S>>,
    each: (f: F, spec: S) => void,
  ) => {
    const seen = new Set<string>();
    for (const f of found) {
      if (seen.has(f.name)) problems.push({ surface, name: f.name, what: "two entries" });
      seen.add(f.name);
      if (Object.hasOwn(specs, f.name)) each(f, specs[f.name] as S);
      else problems.push({ surface, name: f.name, what: "no entry" });
    }
    for (const name of Object.keys(specs))
      if (!seen.has(name)) problems.push({ surface, name, what: "names nothing" });
  };

  // The CLI: every command with its variants, then its other spellings and its help.
  const registry = "packages/cli/src/registry.ts";
  join("cli", sources.commands, commands, (c, spec) =>
    addAll(
      "cli",
      c.name,
      registry,
      spec,
      (r) => (r.by === "process" ? { ...r, argv: withWorkspace(c, r.argv, spec.log) } : r),
      sources.frozen.get(c.name) ?? null,
    ),
  );
  for (const [alias, of] of Object.entries(ALIASES)) {
    const spec = commands[of];
    const command = sources.commands.find((c) => c.name === of);
    if (spec === undefined || command === undefined || spec.run.by !== "process") {
      problems.push({ surface: "cli", name: alias, what: "names nothing" });
      continue;
    }
    const rest = spec.run.argv.slice(of.split(" ").length);
    const frozen = sources.frozen.get(of);
    add("cli", `${alias} (alias)`, registry, {
      class: spec.class,
      inputs: spec.inputs,
      run: { ...spec.run, argv: withWorkspace(command, [...alias.split(" "), ...rest]) },
      note: `another spelling of ${of}`,
      ...(frozen === undefined ? {} : { frozen }),
    });
  }
  for (const [name, spec] of Object.entries(HELP))
    add("cli", name, "packages/cli/src/run.ts", spec);

  // The hooks: the two a harness runs, and the handler's own processes.
  const harnesses = sources.commands
    .map((c) => /^hook (.+)$/.exec(c.name)?.[1])
    .filter((h): h is string => h !== undefined && h !== "install");
  join(
    "hook",
    [
      ...harnesses.map((name) => ({ name, source: "packages/cli/src/hook-guard.ts" })),
      ...sources.hooks,
    ],
    processes.HOOKS,
    (h, spec) => addAll("hook", h.name, h.source, spec),
  );

  // The HTTP API, and what else the servers' apps answer.
  const named = (path: string) => (path === "/items" ? undefined : sources.frozen.get(path));
  join("http", sources.routes, routes, (r, spec) =>
    addAll(
      "http",
      r.name,
      r.source,
      spec,
      (run) =>
        run.by === "request"
          ? { ...run, method: r.method, path: `/api/v1${run.path === "" ? r.path : run.path}` }
          : run,
      named(r.path) ?? null,
    ),
  );
  join("http", sources.apps, APPS, (a, spec) => {
    if (spec !== null) addAll("http", a.name, a.source, spec);
  });

  // MCP: a tool costs what its route or its command costs, warm.
  const like = (name: string): { class: BudgetClass; inputs: readonly Input[] } | undefined => {
    const spec = routes[name] ?? commands[name] ?? APPS[name] ?? undefined;
    if (spec === undefined || spec === null) return undefined;
    return { class: spec.class === "command" ? "served" : spec.class, inputs: spec.inputs };
  };
  for (const [profile, specs] of [
    ["agent", tools.AGENT],
    ["c7", tools.C7],
  ] as const) {
    join(
      "mcp",
      sources.tools
        .filter((t) => t.profile === profile)
        .map((t) => ({ ...t, tool: t.name.slice(profile.length + 1), full: t.name }))
        .map((t) => ({ ...t, name: t.tool })),
      specs,
      (t, spec) => {
        const cost = like(spec.like);
        if (cost === undefined) {
          problems.push({
            surface: "mcp",
            name: `${t.full} like ${spec.like}`,
            what: "names nothing",
          });
          return;
        }
        const frozen = sources.frozen.get(t.tool);
        add(
          "mcp",
          t.full,
          t.source,
          {
            ...cost,
            run: {
              by: "mcp",
              profile,
              ...(t.flags.length === 0 ? {} : { flags: t.flags }),
              method: "tools/call",
              params: { name: t.tool, arguments: spec.args },
              ...(t.confirm ? { confirm: true as const } : {}),
            },
            ...(spec.fresh === undefined ? {} : { fresh: spec.fresh }),
            ...(spec.before === undefined ? {} : { before: spec.before }),
            ...(spec.log === undefined ? {} : { log: spec.log }),
            ...(spec.refused === undefined ? {} : { refused: spec.refused }),
            ...(spec.note === undefined ? {} : { note: spec.note }),
            ...(frozen === undefined ? {} : { frozen }),
          },
          {},
          spec.like,
        );
      },
    );
  }
  // What a session is asked before its first tool, and what lists the rest.
  for (const [name, method, inputs] of [
    ["agent/initialize", "initialize", ["tools"]],
    ["agent/tools/list", "tools/list", ["tools"]],
    ["agent/resources/list", "resources/list", []],
    ["agent/resources/templates/list", "resources/templates/list", []],
    ["agent/prompts/list", "prompts/list", []],
    ["c7/initialize", "initialize", []],
    ["c7/tools/list", "tools/list", []],
  ] as const)
    add("mcp", name, "packages/mcp/src/server.ts", {
      class: "served",
      inputs,
      run: { by: "mcp", profile: name.startsWith("c7") ? "c7" : "agent", method },
      note: name.endsWith("tools/list")
        ? "its size is what an agent pays for in tokens at every session"
        : undefined,
    } as Spec);
  for (const r of sources.resources) {
    const extra = tools.RESOURCE_ARGS[r.name];
    const params: Json =
      extra === undefined
        ? r.params
        : r.method === "prompts/get"
          ? { ...r.params, arguments: extra }
          : extra;
    if (JSON.stringify(params).includes("{" + "id}"))
      problems.push({ surface: "mcp", name: `agent/${r.name}`, what: "no entry" });
    add("mcp", `agent/${r.name}`, r.source, {
      class: "served",
      inputs: r.name === "resource item" ? ["items", "grants"] : [],
      run: { by: "mcp", profile: "agent", method: r.method, params },
      ...(/twin/.test(r.name) ? { frozen: "twin" as const } : {}),
    });
  }
  for (const name of Object.keys(tools.RESOURCE_ARGS))
    if (!sources.resources.some((r) => r.name === name))
      problems.push({ surface: "mcp", name, what: "names nothing" });

  // The terminal interface.
  const frozenView = (view: string): { frozen?: Frozen } =>
    screens.FROZEN_VIEWS.has(view) ? { frozen: "twin" } : {};
  for (const s of sources.screens) {
    const spec = commands[s.name];
    const frozen = sources.frozen.get(s.name);
    add("tui", `screen ${s.name}`, s.source, {
      class: "tui-key",
      inputs: spec?.inputs ?? [],
      run: { by: "keys", press: [";", "$title", "\r"], open: s.name },
      note: "the palette, the command's title, enter: the screen is drawn; what it then runs is the command's entry",
      ...(frozen === undefined ? {} : { frozen }),
    });
  }
  join("tui", sources.views, screens.VIEWS, (v, spec) => {
    if (spec.open !== undefined && !sources.screens.some((s) => s.name === spec.open))
      problems.push({
        surface: "tui",
        name: `${v.name} opens ${spec.open}`,
        what: "names nothing",
      });
    add("tui", `view ${v.name}`, v.source, {
      class: "tui-key",
      inputs: spec.inputs,
      run: { by: "keys", ...opened(spec), press: [screens.bytesOf("ctrl+l")] },
      note: [spec.note, "a full redraw of it, its content already there"]
        .filter(Boolean)
        .join("; "),
      ...frozenView(v.name),
    });
  });
  for (const k of sources.keys) {
    const view = screens.VIEWS[k.where];
    if (view === undefined) continue;
    const on = k.where === "surface" ? screens.SURFACE_ACTIONS[k.action.action] : undefined;
    add("tui", `key ${k.name}`, k.source, {
      class: "tui-key",
      inputs: view.inputs,
      run: {
        by: "keys",
        ...opened(on === undefined ? view : { ...view, open: on, before: [] }),
        press: [screens.bytesOf(k.action.keys[0] as string)],
      },
      ...(/^(accept|submit|rerun|run-step|choose|yes|approve|reject)$/.test(k.action.action)
        ? {
            note: "when it runs a command, the time to show that it is running; the answer is the command's entry",
          }
        : {}),
      ...frozenView(k.where),
    });
  }
  // A key that acts twice on one screen under one name is one entry a binding.
  dedupe(entries, "tui/key ");
  const buttonFiles = new Set(sources.buttons.map((b) => b.file));
  for (const file of Object.keys(screens.BUTTON_FILES))
    if (!buttonFiles.has(file))
      problems.push({ surface: "tui", name: file, what: "names nothing" });
  for (const b of sources.buttons) {
    const of = screens.BUTTON_FILES[b.file];
    const id = b.name.slice(b.file.length + 1);
    const open = typeof of === "string" ? of : of?.[id];
    if (open === undefined) {
      problems.push({ surface: "tui", name: b.name, what: "no entry" });
      continue;
    }
    const view = /^view (.+)$/.exec(open)?.[1];
    const frozen = screens.FROZEN_BUTTONS.has(b.name) ? "twin" : sources.frozen.get(open);
    add("tui", `button ${b.name}`, b.source, {
      class: "tui-key",
      inputs: (view === undefined ? commands[open] : screens.VIEWS[view])?.inputs ?? [],
      run: {
        by: "keys",
        ...(view === undefined ? { open } : { start: screens.VIEWS[view]?.start ?? [] }),
        before: [`focus ${id}`],
        press: ["\r"],
      },
      ...(frozen === undefined ? {} : { frozen }),
    });
  }
  for (const name of screens.FROZEN_BUTTONS)
    if (!sources.buttons.some((b) => b.name === name))
      problems.push({ surface: "tui", name, what: "names nothing" });

  // The console: each page opened first and opened later, and each control.
  const pages = [
    ...sources.pages.map((p) => ({ ...p, spec: screens.PAGES[p.name] })),
    ...Object.entries(screens.UNLISTED_PAGES).map(([name, spec]) => ({
      name,
      hash: spec.hash,
      parameter: false,
      frozen: false,
      source: spec.source,
      spec,
    })),
  ];
  for (const name of Object.keys(screens.PAGES))
    if (!sources.pages.some((p) => p.name === name))
      problems.push({ surface: "console", name, what: "names nothing" });
  const product = (page: string): Frozen => (page === "procedures" ? "distill" : "twin");
  for (const p of pages) {
    if (p.spec === undefined) {
      problems.push({ surface: "console", name: p.name, what: "no entry" });
      continue;
    }
    const buildOf = p.frozen ? "frozen" : "console";
    const frozen = p.frozen ? { frozen: product(p.name) } : {};
    const hashes: (readonly [string, string])[] = [["", p.hash]];
    if (p.parameter && p.spec.parameter !== undefined)
      hashes.push(["#one", `${p.hash}${p.spec.parameter}`]);
    if (p.parameter && p.spec.parameter === undefined)
      problems.push({ surface: "console", name: `${p.name} with its parameter`, what: "no entry" });
    for (const [suffix, hash] of hashes) {
      add("console", `first ${p.name}${suffix}`, p.source, {
        class: "console-first",
        inputs: p.spec.inputs,
        run: { by: "page", build: buildOf, hash },
        note: "the browser opened on this address, nothing cached",
        ...frozen,
      });
      add("console", `page ${p.name}${suffix}`, p.source, {
        class: "console-page",
        inputs: p.spec.inputs,
        run: { by: "page", build: buildOf, hash },
        note: "from another page of the console",
        ...frozen,
      });
    }
  }
  const files = new Set(sources.controls.map((c) => c.file));
  for (const file of Object.keys(screens.CONTROL_FILES))
    if (!files.has(file)) problems.push({ surface: "console", name: file, what: "names nothing" });
  const unused = new Set(Object.keys(screens.SELECTORS));
  for (const c of sources.controls) {
    unused.delete(c.name);
    const id = screens.CONTROL_FILES[c.file];
    const page = pages.find((p) => p.name === id);
    const selector = c.control.selector ?? screens.SELECTORS[c.name];
    if (id === undefined || page?.spec === undefined || selector === undefined) {
      problems.push({ surface: "console", name: c.name, what: "no entry" });
      continue;
    }
    const inFrozen = page.frozen || screens.FROZEN_FILES.has(c.file);
    add("console", `control ${c.name}`, c.source, {
      class: "console-key",
      inputs: page.spec.inputs,
      run: {
        by: "page",
        build: inFrozen ? "frozen" : "console",
        hash: `${page.hash}${page.spec.parameter ?? ""}`,
        act: { selector, event: c.control.event },
      },
      ...(inFrozen ? { frozen: product(page.name) } : {}),
    });
  }
  for (const name of unused) problems.push({ surface: "console", name, what: "names nothing" });

  // What is called in process.
  const called = (
    surface: Surface,
    module: string,
    prefix: string,
    found: readonly { name: string; source: string }[],
    specs: Readonly<Record<string, library.CallSpec>>,
    frozenOf: (spec: library.CallSpec, name: string) => Frozen | undefined,
  ) =>
    join(surface, found, specs, (f, spec) => {
      const cost = library.PI_LIKE[spec.like] ?? like(spec.like);
      if (cost === undefined) {
        problems.push({ surface, name: `${f.name} like ${spec.like}`, what: "names nothing" });
        return;
      }
      const frozen = frozenOf(spec, f.name);
      add(
        surface,
        f.name,
        f.source,
        {
          ...cost,
          run: { by: "call", module, call: `${prefix}${f.name}`, args: spec.args },
          ...(spec.fresh === undefined ? {} : { fresh: spec.fresh }),
          ...(spec.before === undefined ? {} : { before: spec.before }),
          ...(spec.refused === undefined ? {} : { refused: spec.refused }),
          ...(spec.note === undefined ? {} : { note: spec.note }),
          ...(frozen === undefined ? {} : { frozen }),
        },
        {},
        spec.like,
      );
      for (const [v, other] of Object.entries(spec.variants ?? {}))
        add(
          surface,
          `${f.name}#${v}`,
          f.source,
          {
            ...(like(other.like) ?? cost),
            run: { by: "call", module, call: `${prefix}${f.name}`, args: spec.args },
            note: other.note,
          },
          {},
          other.like,
        );
    });
  const byRoute = (spec: library.CallSpec) => named(spec.like.replace(/^[A-Z]+ /, ""));
  called("pi", "@engram/pi-extension", "", sources.pi, library.PI, (_s, name) =>
    /twin|interview|voice/.test(name) ? "twin" : undefined,
  );
  called("kit", "@engram/kit", "createKit(...).", sources.kit, library.KIT, () => undefined);
  called(
    "ai-sdk",
    "@engram/ai-sdk",
    "engramMemory(...).",
    sources.aiSdk,
    library.AI_SDK,
    () => undefined,
  );
  // expireRequests, planPersonAct and the like are the queue's and the acts', so a method is frozen as its route is.
  called("plane", "@engram/core", "createPlane(...).", sources.plane, library.PLANE, byRoute);

  const operations = new Set<string>();
  const stores = new Set<string>();
  for (const s of sources.stores) {
    operations.add(s.operation);
    stores.add(s.store);
    const op = library.STORE_OPERATIONS[s.operation];
    const store = library.STORES[s.store];
    if (op === undefined || store === undefined) {
      problems.push({ surface: "store", name: s.name, what: "no entry" });
      continue;
    }
    add("store", s.name, s.source, {
      class: "served",
      inputs: op.inputs,
      run:
        store.cannot === undefined
          ? {
              by: "call",
              module: "@engram/adapters",
              call: `${store.open}.${s.operation}`,
              args: op.args,
            }
          : {
              by: "none",
              why: store.cannot.why,
              standsIn: `${store.cannot.standsIn}/${s.operation}`,
            },
      ...(op.fresh === undefined ? {} : { fresh: op.fresh }),
      ...(store.note === undefined ? {} : { note: store.note }),
    });
  }
  for (const [name, all] of [
    ...Object.keys(library.STORE_OPERATIONS).map((n) => [n, operations] as const),
    ...Object.keys(library.STORES).map((n) => [n, stores] as const),
  ])
    if (!all.has(name)) problems.push({ surface: "store", name, what: "names nothing" });

  // What runs beside a call.
  const timers = new Map(
    Object.entries(processes.TASKS).flatMap(([name, t]) =>
      t.timer === undefined ? [] : [[t.timer, name] as const],
    ),
  );
  for (const r of sources.repeats)
    if (!timers.delete(r.name)) problems.push({ surface: "task", name: r.name, what: "no entry" });
  for (const timer of timers.keys())
    problems.push({ surface: "task", name: timer, what: "names nothing" });
  for (const [name, spec] of Object.entries(processes.TASKS))
    addAll("task", name, spec.at.source, spec);

  // The processes: each command that runs until it is stopped.
  join(
    "process",
    sources.commands.filter((c) => c.writes({}, {}) === "process"),
    processes.PROCESSES,
    (c, phases) => {
      for (const [phase, spec] of Object.entries(phases))
        add(
          "process",
          `${c.name}#${phase}`,
          `packages/cli/src/${c.name}.ts`.replace("src/tui.ts", "src/tui/main.ts"),
          spec,
        );
    },
  );

  // The Makefile: every target, the few that cannot be run for a timing with why.
  const makes = new Set(sources.make.map((m) => m.name));
  for (const name of [
    ...Object.keys(processes.MAKE_VARS),
    ...Object.keys(processes.MAKE_CANNOT),
    ...Object.keys(processes.MAKE_FROZEN),
  ])
    if (!makes.has(name)) problems.push({ surface: "make", name, what: "names nothing" });
  for (const m of sources.make) {
    const cannot = processes.MAKE_CANNOT[m.name];
    const vars = processes.MAKE_VARS[m.name];
    const frozen = processes.MAKE_FROZEN[m.name];
    if (m.help === "") problems.push({ surface: "make", name: m.name, what: "no entry" });
    add("make", m.name, m.source, {
      class: "developer",
      inputs: ["code"],
      run:
        cannot === undefined
          ? { by: "make", target: m.name, ...(vars === undefined ? {} : { vars }) }
          : { by: "none", ...cannot },
      ...(frozen === undefined ? {} : { frozen }),
    });
  }

  // Every id once, and every stand-in an entry that runs.
  const ids = new Map<string, Entry>();
  for (const e of entries) {
    if (ids.has(e.id)) problems.push({ surface: e.surface, name: e.name, what: "two entries" });
    ids.set(e.id, e);
  }
  for (const e of entries)
    if (e.run.by === "none" && e.run.standsIn !== null) {
      const other = ids.get(e.run.standsIn);
      if (other === undefined || other.run.by === "none")
        problems.push({ surface: e.surface, name: e.name, what: "stands in for nothing" });
    }
  return { entries, problems };
}

/** What opens a view: its command, what is pressed first. */
const opened = (
  view: screens.ViewSpec,
): { open?: string; start?: readonly string[]; before?: readonly string[] } => ({
  ...(view.open === undefined ? {} : { open: view.open }),
  ...(view.start === undefined ? {} : { start: view.start }),
  ...(view.before === undefined
    ? {}
    : { before: view.before.map((k) => (k.startsWith("focus ") ? k : screens.bytesOf(k))) }),
});

/** Gives the second and later entries of one name under `prefix` a count, so each binding is its own. */
function dedupe(entries: Entry[], prefix: string): void {
  const seen = new Map<string, number>();
  for (const [i, e] of entries.entries()) {
    if (!e.id.startsWith(prefix)) continue;
    const n = (seen.get(e.id) ?? 0) + 1;
    seen.set(e.id, n);
    if (n > 1) entries[i] = { ...e, id: `${e.id}~${n}`, name: `${e.name}~${n}` };
  }
}

/** The routes no agent tool asks, by id: the mcp surface's own test names why each is left out. */
export const toolOf = routeTools;

/** A problem in words, as the inventory refuses with it. */
export const problemText = (p: Problem): string => {
  const where = `${p.surface}: ${p.name}`;
  if (p.what === "no entry")
    return `${where} has no entry: add what its cost grows with and how to run it under packages/perf/src/spec/`;
  if (p.what === "names nothing")
    return `${where} is in packages/perf/src/spec/ and names nothing that exists now: remove it`;
  if (p.what === "two entries") return `${where} is there twice`;
  return `${where} names a stand-in that is no entry, or that cannot be run either`;
};

/** The whole inventory; throws, naming each problem, when a source and its annotations disagree. */
export async function inventory(): Promise<readonly Entry[]> {
  const { entries, problems } = build(await readSources());
  if (problems.length > 0) throw new Error(problems.map(problemText).join("\n"));
  return entries;
}

/** How many entries each surface has of each budget class, in the listing's order. */
export function counts(entries: readonly Entry[]): Map<Surface, Map<BudgetClass, number>> {
  const out = new Map<Surface, Map<BudgetClass, number>>();
  for (const e of entries) {
    const row = out.get(e.surface) ?? new Map<BudgetClass, number>();
    row.set(e.class, (row.get(e.class) ?? 0) + 1);
    out.set(e.surface, row);
  }
  return out;
}

export { BUDGETS };
