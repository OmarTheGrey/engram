// The list of everything Engram does (card GV59a): what ./sources.ts reads
// from each surface, joined with what ./spec/ says of it. The names come
// from the sources alone and the annotations are looked up by name, so a
// thing added to a source without an annotation, and an annotation whose
// thing is gone, are both problems, and `inventory` refuses to answer with
// any: nothing is left out in silence, and nothing listed is not there.
import type { CommandSpec, OptionSpec } from "@engram/cli/registry";
import { specOfWords } from "@engram/cli/tui/asks";
import { printable } from "@engram/cli/tui/keys";
import {
  BACKENDS,
  BUDGETS,
  type BudgetClass,
  type Input,
  SIZES,
  type Size,
  STORES,
} from "./budgets.ts";
import type {
  Answer,
  Entry,
  Frozen,
  Json,
  Log,
  Problem,
  Run,
  Spec,
  Surface,
  Variant,
} from "./entry.ts";
import { readSources, routeTools, type Sources } from "./sources.ts";
import { ANSWERS } from "./spec/answers.ts";
import { ALIASES, COMMANDS, HELP } from "./spec/commands.ts";
import * as library from "./spec/library.ts";
import { OPTIONS, WORKSPACE_OPTIONS } from "./spec/options.ts";
import * as processes from "./spec/processes.ts";
import { APPS, ROUTES } from "./spec/routes.ts";
import * as screens from "./spec/screens.ts";
import { BEARER, type ServerName, serverOn, sessionOn } from "./spec/servers.ts";
import { NEEDS_STORE } from "./spec/stores.ts";
import * as tools from "./spec/tools.ts";
import { DANA_MEMBER, LOGS, namesIn } from "./world.ts";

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
  /** The answers no entry has asked for yet. */
  const answers = new Set(Object.keys(ANSWERS));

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
    const id = `${surface}/${name}`;
    const answer = s.answer ?? ANSWERS[id];
    answers.delete(id);
    if (answer === undefined && s.run.by !== "none")
      problems.push({ surface, name, what: "no answer" });
    // A command that names the server's address is asked of the plain one unless it says which.
    const asks =
      s.server ?? (namesIn(s.run).includes("server") && s.run.by === "process" ? "waiver" : null);
    entries.push({
      id,
      surface,
      name,
      class: s.class,
      inputs: s.inputs,
      // A hook guards a store's folder: with none there is nothing it would block.
      ...over(
        surface,
        s.run,
        surface === "hook" ||
          NEEDS_STORE.has(like ?? name) ||
          NEEDS_STORE.has(name) ||
          (s.run.by === "keys" && screens.needsStore(s.run)),
      ),
      frozen: s.frozen ?? null,
      run: s.run,
      fresh: s.fresh === true,
      before: (s.before ?? []).map((argv) => {
        const command = specOfWords(argv);
        return command === undefined ? argv : withWorkspace(command, argv, s.log);
      }),
      log: s.log ?? "main",
      refused: s.refused === true,
      answer: answer ?? {},
      server: asks === null ? null : serverOn(asks, s.log ?? "main"),
      env: s.env ?? {},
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
    fix: (run: Run, of: Pick<Spec, "server" | "log">) => Run = (r) => r,
    frozen: Frozen | null = null,
  ) => {
    const { variants = {}, ...own } = spec;
    const base: Partial<Spec> = {
      class: own.class,
      inputs: own.inputs,
      ...(own.fresh === undefined ? {} : { fresh: own.fresh }),
      ...(own.log === undefined ? {} : { log: own.log }),
      ...(own.server === undefined ? {} : { server: own.server }),
      ...(frozen === null ? {} : { frozen }),
    };
    add(surface, name, source, { ...own, run: fix(own.run, own) }, base);
    for (const [v, variant] of Object.entries(variants)) {
      const run = fix(variant.run, { ...base, ...variant });
      add(surface, `${name}#${v}`, source, { ...variant, run }, base);
    }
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
      (r, { log }) => (r.by === "process" ? { ...r, argv: withWorkspace(c, r.argv, log) } : r),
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
  join("http", sources.routes, routes, (r, spec) => {
    // A route that refuses an actor who only says who they are is asked with that actor's key.
    const server: ServerName = spec.server ?? (r.unverified === undefined ? "waiver" : "keys");
    addAll(
      "http",
      r.name,
      r.source,
      { ...spec, server },
      (run, { server: asked }) => {
        if (run.by !== "request") return run;
        const asker = (run.body as { actor?: Json } | undefined)?.actor;
        const authorization = BEARER[asker === "$sam" ? "person:sam" : "person:dana"];
        return {
          ...run,
          method: r.method,
          path: `/api/v1${run.path === "" ? r.path : run.path}`,
          ...(asked === "keys" && run.headers === undefined ? { headers: { authorization } } : {}),
        };
      },
      named(r.path) ?? null,
    );
  });
  join("http", sources.apps, APPS, (a, spec) => {
    if (typeof spec !== "string") addAll("http", a.name, a.source, spec);
  });

  // MCP: a tool costs what its route or its command costs, warm.
  const like = (name: string): { class: BudgetClass; inputs: readonly Input[] } | undefined => {
    const spec = routes[name] ?? commands[name] ?? APPS[name];
    if (spec === undefined || typeof spec === "string") return undefined;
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
              transport: "stdio",
              argv: sessionOn(profile, [...t.flags, ...(spec.flags ?? [])], spec.log ?? "main"),
              method: "tools/call",
              params: { name: t.tool, arguments: spec.args },
              ...(t.confirm ? { confirm: true as const } : {}),
              ...(spec.first === undefined ? {} : { first: spec.first }),
            },
            ...(spec.server === undefined ? {} : { server: spec.server }),
            ...(spec.env === undefined ? {} : { env: spec.env }),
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
  // Every other request the server has a handler for: a tool, a resource and a prompt have their own entries.
  const named_ = new Set(["tools/call", "resources/read", "prompts/get"]);
  for (const m of sources.methods.filter((x) => !named_.has(x.name)))
    add("mcp", `${m.profile}/${m.name}`, m.source, {
      class: "served",
      inputs: /initialize|tools/.test(m.name) ? ["tools"] : [],
      run: {
        by: "mcp",
        profile: m.profile,
        transport: "stdio",
        argv: sessionOn(m.profile, [], "main"),
        method: m.name,
      },
      ...(m.name === "tools/list"
        ? { note: "its size is what an agent pays for in tokens at every session" }
        : {}),
    });
  // The other ways a session is held, by a few requests that stand for the rest.
  for (const [way, held] of Object.entries(tools.WAYS))
    for (const id of held.asks) {
      const of = entries.find((e) => e.id === `mcp/agent/${id}`);
      if (of?.run.by !== "mcp") {
        problems.push({ surface: "mcp", name: `${way}/${id}`, what: "names nothing" });
        continue;
      }
      add("mcp", `${way}/${id}`, of.source, {
        class: of.class,
        inputs: of.inputs,
        run: {
          ...of.run,
          transport: held.transport,
          argv: held.transport === "http" ? [] : sessionOn("agent", held.flags, "main"),
        },
        ...(held.server === undefined ? {} : { server: held.server }),
        note: held.note,
      });
    }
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
      run: {
        by: "mcp",
        profile: "agent",
        transport: "stdio",
        argv: sessionOn("agent", [], "main"),
        method: r.method,
        params,
      },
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
      run: keysOn({ before: [";", `type ${s.title}`] }, "\r", "open a screen"),
      answer: DRAWN,
      note: "enter in the palette, the command's title typed: the screen is drawn; what it then runs is the command's entry",
      ...(frozen === undefined ? {} : { frozen }),
    });
  }
  const offered = new Set([
    "home",
    "first-run",
    "workspace",
    ...sources.screens.map((s) => s.name),
  ]);
  /** The screen a way starts on, checked to be one that is offered. */
  const way = (name: string, w: screens.Way): screens.Way => {
    if (w.screen !== undefined && !offered.has(w.screen))
      problems.push({ surface: "tui", name: `${name} opens ${w.screen}`, what: "names nothing" });
    return w;
  };
  const unusedWays = new Set([...Object.keys(screens.WAYS), ...Object.keys(screens.NOTHING)]);
  /** What a key or a button does on its screen: its own way there, and whether it is one that does nothing. */
  const acting = (name: string, otherwise: screens.Way) => {
    unusedWays.delete(name);
    const nothing = name.endsWith("/redraw") ? REDRAWN : screens.NOTHING[name];
    const on = way(name, screens.WAYS[name] ?? otherwise);
    return { on, answer: nothing === undefined ? drawn(on) : { empty: nothing } };
  };
  join("tui", sources.views, screens.VIEWS, (v, spec) => {
    const on = way(v.name, spec);
    const said = { class: "tui-key" as const, inputs: spec.inputs, ...frozenView(v.name) };
    add("tui", `view ${v.name}`, v.source, {
      ...said,
      run: keysOn(on, screens.bytesOf("ctrl+l"), "redraw"),
      answer: { empty: REDRAWN },
      note: [spec.note, "a full redraw of it, its content already there"]
        .filter(Boolean)
        .join("; "),
    });
    // A terminal sends no key for these three, so the key table has none of them.
    add("tui", `resize ${v.name}`, v.source, {
      ...said,
      run: keysOn(on, v.name === "too-small" ? "size 120x36" : "size 100x30", "resize"),
      answer: drawn(on),
    });
    const field = screens.TYPED[v.name];
    if (field !== undefined)
      add("tui", `type ${v.name}`, v.source, {
        ...said,
        run: keysOn({ ...on, before: [...(on.before ?? []), `focus ${field}`] }, "a", "type"),
        answer: drawn(on),
        note: "one character typed into its field",
      });
    if (screens.WHEELED.includes(v.name))
      add("tui", `wheel ${v.name}`, v.source, {
        ...said,
        // From the top, so that there is somewhere to go.
        run: keysOn(
          {
            ...on,
            before: [
              ...(on.before ?? []),
              ...(spec.list === undefined
                ? []
                : spec.list === ""
                  ? ["home"]
                  : [`focus ${spec.list}`, "home"]),
            ],
          },
          screens.mouse(65, 12),
          "wheel",
        ),
        ...(screens.NOTHING[`${v.name}/down`] === undefined
          ? { answer: drawn(on) }
          : { answer: { empty: screens.NOTHING[`${v.name}/down`] as string } }),
      });
  });
  for (const name of [...Object.keys(screens.TYPED), ...screens.WHEELED])
    if (!sources.views.some((v) => v.name === name))
      problems.push({ surface: "tui", name, what: "names nothing" });
  add("tui", "click home", "packages/cli/src/tui/screens/home.ts", {
    class: "tui-key",
    inputs: ["commands"],
    run: keysOn({ before: [screens.mouse(0, 8)] }, screens.mouse(0, 8, true), "click"),
    answer: DRAWN,
    note: "the button let go on a row, which selects it; a click elsewhere is pi-tui's text selection",
  });
  for (const k of sources.keys) {
    const view = screens.VIEWS[k.where];
    if (view === undefined) continue;
    const on = k.where === "surface" ? screens.SURFACE_ACTIONS[k.action.action] : undefined;
    const acted = acting(k.name, on === undefined ? view : { screen: on });
    const own = screens.WAYS[k.name] !== undefined || on !== undefined;
    const key = k.action.keys[0] as string;
    const { action } = k.action;
    const typed = printable(key) || INERT.has(action);
    // Where a key that moves in a list, chooses, or types a letter must be to act, and that a move has room.
    const at = own
      ? []
      : MOVES[action] !== undefined && view.list !== undefined
        ? [...(view.list === "" ? [] : [`focus ${view.list}`]), MOVES[action]]
        : CHOOSES.has(action) && view.choice !== undefined
          ? [`focus ${view.choice}`, ...(action === "choose-prev" ? ["right"] : [])]
          : typed && view.outside !== undefined
            ? [`focus ${view.outside}`]
            : [];
    add("tui", `key ${k.name}`, k.source, {
      class: "tui-key",
      inputs: view.inputs,
      run: keysOn(
        { ...acted.on, before: [...(acted.on.before ?? []), ...at] },
        screens.bytesOf(key),
        k.action.action,
      ),
      answer: acted.answer,
      ...(/^(accept|submit|rerun|run-step|choose|yes|approve|reject)$/.test(k.action.action)
        ? {
            note: "when it runs a command, the time to show that it is running; the answer is the command's entry",
          }
        : {}),
      ...frozenView(k.where),
    });
  }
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
    const frozen =
      screens.FROZEN_BUTTONS.has(b.name) || screens.FROZEN_VIEWS.has(view ?? "")
        ? "twin"
        : sources.frozen.get(open);
    // The screen as its keys are pressed on it, when it is one of theirs: what it shows is there.
    const shown = Object.entries(screens.VIEWS).find(
      ([name, v]) => name !== "confirm" && v.screen === open,
    )?.[1];
    const acted = acting(b.name, screens.VIEWS[view ?? ""] ?? shown ?? { screen: open });
    const before = [...(acted.on.before ?? []), `focus ${id}`];
    add("tui", `button ${b.name}`, b.source, {
      class: "tui-key",
      inputs: (view === undefined ? commands[open] : screens.VIEWS[view])?.inputs ?? [],
      run: keysOn({ ...acted.on, before }, "\r", id),
      answer: acted.answer,
      ...(frozen === undefined ? {} : { frozen }),
    });
  }
  for (const name of unusedWays) problems.push({ surface: "tui", name, what: "names nothing" });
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
    const server = p.spec.server ?? "waiver";
    const signed = server === "keys" ? { steps: screens.SIGN_IN } : {};
    const answer: Answer = { says: p.spec.says };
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
        server,
        answer: server === "keys" ? { says: "needs a credential", fails: "answered 401" } : answer,
        note: `the browser opened on this address, nothing cached${server === "keys" ? ": to the page that asks for a key" : ""}`,
        ...frozen,
      });
      add("console", `page ${p.name}${suffix}`, p.source, {
        class: "console-page",
        inputs: p.spec.inputs,
        run: { by: "page", build: buildOf, hash, ...signed },
        server,
        answer,
        note: "from another page of the console, signed in where it asks for a key",
        ...frozen,
      });
    }
  }
  const files = new Set(sources.controls.map((c) => c.file));
  for (const file of Object.keys(screens.CONTROL_FILES))
    if (!files.has(file)) problems.push({ surface: "console", name: file, what: "names nothing" });
  const unused = new Set([...Object.keys(screens.SELECTORS), ...Object.keys(screens.CONTROLS)]);
  for (const c of sources.controls) {
    unused.delete(c.name);
    const own = screens.CONTROLS[c.name] ?? {};
    const id = screens.CONTROL_FILES[c.file];
    const page = pages.find((p) => p.name === id);
    const selector = screens.SELECTORS[c.name] ?? c.control.selector;
    if (id === undefined || page?.spec === undefined || selector === null) {
      problems.push({ surface: "console", name: c.name, what: "no entry" });
      continue;
    }
    const inFrozen = page.frozen || screens.FROZEN_FILES.has(c.file);
    const server = own.server ?? page.spec.server ?? "waiver";
    const steps = [
      ...(server === "keys" && own.server === undefined ? screens.SIGN_IN : []),
      ...(own.steps ?? []),
    ];
    add("console", `control ${c.name}`, c.source, {
      class: "console-key",
      inputs: page.spec.inputs,
      run:
        own.cannot === undefined
          ? {
              by: "page",
              build: inFrozen ? "frozen" : "console",
              hash: `${page.hash}${page.spec.parameter ?? ""}`,
              ...(steps.length === 0 ? {} : { steps }),
              act: {
                selector,
                event: own.event ?? c.control.event,
                ...(own.text === undefined ? {} : { text: own.text }),
              },
              ...(own.width === undefined ? {} : { width: own.width }),
            }
          : { by: "none", why: own.cannot, standsIn: null },
      server,
      ...(own.log === undefined ? {} : { log: own.log }),
      ...(own.fresh === undefined ? {} : { fresh: own.fresh }),
      answer: own.nothing === undefined ? DRAWN : { empty: own.nothing },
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
          run: {
            by: "call",
            module,
            call: `${prefix}${f.name}`,
            args: spec.args,
            ...(spec.first === undefined ? {} : { first: spec.first }),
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
      // The same call on something built another way.
      for (const [v, other] of Object.entries(spec.variants ?? {}))
        add(
          surface,
          `${f.name}#${v}`,
          f.source,
          {
            ...(library.PI_LIKE[other.like] ?? like(other.like) ?? cost),
            ...(other.refused === undefined ? {} : { refused: other.refused }),
            run: {
              by: "call",
              module,
              call: `${prefix}${f.name}`,
              args: other.args ?? spec.args,
            },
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
  const known = (found: readonly { name: string }[], names: readonly string[]) => {
    const left = new Set(names);
    for (const f of found)
      if (!names.includes(f.name))
        problems.push({ surface: "task", name: f.name, what: "no entry" });
      else left.delete(f.name);
    for (const name of left) problems.push({ surface: "task", name, what: "names nothing" });
  };
  known(
    sources.repeats,
    Object.values(processes.TASKS).flatMap((t) => t.timers ?? []),
  );
  known(sources.opening, Object.keys(processes.OPENING));
  for (const [name, spec] of Object.entries(processes.TASKS))
    addAll("task", name, spec.at.source, spec);
  for (const [step, task] of Object.entries(processes.OPENING))
    if (!task.startsWith("(") && !entries.some((e) => e.id === `task/${task}`))
      problems.push({ surface: "task", name: `${step}: ${task}`, what: "names nothing" });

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
      ...(cannot === undefined ? { answer: { judged: "it exits 0" } } : {}),
      ...(frozen === undefined ? {} : { frozen }),
    });
  }

  // Each command's own options are listed, so that a new one is looked at: whether it is another path.
  for (const c of sources.commands) {
    const own = Object.keys({ ...c.options, ...c.parse }).filter((f) => !WORKSPACE_OPTIONS.has(f));
    const listed = (OPTIONS[c.name] ?? "").split(" ").filter((f) => f !== "");
    if (OPTIONS[c.name] === undefined && commands[c.name] === undefined) continue;
    for (const f of own)
      if (!listed.includes(f))
        problems.push({ surface: "cli", name: `${c.name} --${f}`, what: "no entry" });
    for (const f of listed)
      if (!own.includes(f))
        problems.push({ surface: "cli", name: `${c.name} --${f}`, what: "names nothing" });
  }
  for (const id of answers)
    problems.push({
      surface: id.split("/")[0] as Surface,
      name: `${id}'s answer`,
      what: "names nothing",
    });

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

/** The actions whose keys move the cursor or type in a text field, printable or not (packages/cli/src/tui/keys.ts). */
const INERT = new Set(["toggle", "choose-prev", "choose-next", "first", "last"]);
const CHOOSES = new Set(["toggle", "choose-prev", "choose-next"]);
/** The keys that move in a list, each with the one that goes to the end it moves from. */
const MOVES: Readonly<Record<string, string>> = {
  ...{ down: "home", "page-down": "home", last: "home" },
  ...{ up: "down", "page-up": "pageDown", first: "end" },
};

/** What every key does that does something: another screen than before it. */
const DRAWN: Answer = { changes: true };
const drawn = (on: screens.Way): Answer =>
  on.fails === undefined ? DRAWN : { ...DRAWN, fails: on.fails };
const REDRAWN = "the same screen is drawn again, whole: what it shows does not change";

/** One press on a screen, come to as `on` says. */
const keysOn = (on: screens.Way, press: string, group: string): Run => ({
  by: "keys",
  argv: screens.tuiOn(on.screen),
  before: (on.before ?? []).map((k) =>
    /^(type|focus|size|see) /.test(k) || k.startsWith("\u001b") ? k : screens.bytesOf(k),
  ),
  press,
  group,
});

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
  if (p.what === "no answer")
    return `${where} says nothing of what a right answer is: add it to packages/perf/src/spec/answers.ts`;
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
