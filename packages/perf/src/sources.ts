// What Engram does, read from the sources that define it (card GV59a): the
// registry the CLI dispatches from, the route table the server mounts, the
// tools the MCP server lists, the pages the console routes, the key table the
// terminal interface matches, and so on. A surface with no list a program can
// import is read from its source's syntax tree (./scan.ts). Nothing here is a
// copy: a thing added to one of these sources is in the next inventory, and
// the inventory refuses one it has no annotation for (./inventory.ts).
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createFakeAdapter } from "@engram/adapters";
import { engramMemory } from "@engram/ai-sdk";
import { mcpExtraTools } from "@engram/cli/mcp-tools";
import { type CommandSpec, REGISTRY } from "@engram/cli/registry";
import { offered } from "@engram/cli/tui/asks";
import { EVERYWHERE, KEYS, type KeyAction } from "@engram/cli/tui/keys";
import { loadPreset, migrate, openSqlite } from "@engram/core";
import { createKit } from "@engram/kit";
import { AGENT_TOOLS, type AgentTool, createMcpServer, ROUTE_TOOLS, toolList } from "@engram/mcp";
import { createEngramExtension } from "@engram/pi-extension";
import type { EngramClient } from "@engram/sdk";
import { ROUTES } from "@engram/server";
import { CONSOLE_PAGES, type ConsolePage, FROZEN_PAGES } from "@engram/view";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Found, Frozen } from "./entry.ts";
import * as scan from "./scan.ts";
import { DANA_AGENT, REPO } from "./world.ts";

/** The files the scans read: the repository's, or a test's with something planted in one. */
export interface Disk {
  /** A file's text, by its path from the repository's root. */
  read(path: string): string;
  /** The files under a folder, at any depth, as paths from the root. */
  list(folder: string): string[];
}

export const disk: Disk = {
  read: (path) => readFileSync(join(REPO, path), "utf8"),
  list: (folder) =>
    readdirSync(join(REPO, folder), { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile() && !e.parentPath.includes("node_modules"))
      .map((e) =>
        join(e.parentPath, e.name)
          .slice(REPO.length + 1)
          .replaceAll("\\", "/"),
      )
      .sort(),
};

export interface McpTool extends Found {
  profile: "agent" | "c7";
  /** engram mcp's flags it is listed under, when not by default. */
  flags: readonly string[];
  toolset?: string;
  /** The CLI command it runs, for a tool the CLI supplies. */
  extra: boolean;
  confirm: boolean;
}

export interface Page extends Found {
  hash: string;
  parameter: boolean;
  frozen: boolean;
}

export interface Sources {
  commands: readonly CommandSpec[];
  /** Each route, and why it refuses a self-asserted actor when it does (its `unverified`). */
  routes: readonly (Found & { method: string; path: string; unverified: string | undefined })[];
  /** What the three servers' apps answer beside the route table. */
  apps: readonly (Found & { server: "serve" | "gateway" | "mcp" })[];
  tools: readonly McpTool[];
  /** The other requests an MCP session answers: each resource, template and prompt by its name. */
  resources: readonly (Found & { method: string; params: Record<string, string> })[];
  /** The hook's own processes: the subcommands its handler takes itself. */
  hooks: readonly Found[];
  /** The commands the terminal interface offers a screen for, and the screens and overlays with no command. */
  screens: readonly (Found & { title: string })[];
  views: readonly Found[];
  buttons: readonly (Found & { file: string })[];
  keys: readonly (Found & { where: string; action: KeyAction })[];
  pages: readonly Page[];
  controls: readonly (Found & { file: string; control: scan.Control })[];
  pi: readonly (Found & { kind: "tool" | "command" | "handler" })[];
  kit: readonly Found[];
  aiSdk: readonly Found[];
  stores: readonly (Found & { store: string; operation: string })[];
  plane: readonly Found[];
  /** Where a product package starts work that repeats, by its file and function. */
  repeats: readonly Found[];
  /** What opening a workspace's log calls, by name. */
  opening: readonly Found[];
  /** What the MCP server answers in each profile, as its own table of request handlers holds it. */
  methods: readonly (Found & { profile: "agent" | "c7" })[];
  make: readonly (Found & { help: string })[];
  /** The names of the frozen products' own register, and which product each is of. */
  frozen: ReadonlyMap<string, Frozen>;
}

/** The packages whose repeating work is a user's: not the benchmarks', the runner's or the tests'. */
const PRODUCT = [
  ...["adapters", "ai-sdk", "cli", "core", "gateway", "ingest", "kit", "mcp"],
  ...["pi-extension", "pi-package", "server", "tag", "twin-agpl", "ui", "view"],
];

/** A client no listing calls; one that is called says so. */
const NO_CLIENT = new Proxy({} as EngramClient, {
  get: () => () => {
    throw new Error("the inventory's client answers no call: listing a surface makes none");
  },
});
const NOW = () => "2026-01-01T00:00:00.000Z";
const ID = () => "01950000-0000-7000-8000-000000000000";

/**
 * The requests a server answers, ping among them. The SDK keeps its handlers
 * in a private map: read as it is, and refused if it is gone.
 */
function answered(server: ReturnType<typeof createMcpServer>): string[] {
  const held = (server as unknown as { _requestHandlers?: Map<string, unknown> })._requestHandlers;
  if (held === undefined) throw new Error("the MCP SDK's server no longer keeps _requestHandlers");
  return [...held.keys()];
}

/** What the MCP server answers to its listings, asked through a client as a harness asks. */
async function mcpListings(extraTools: readonly AgentTool[]) {
  const options = { client: NO_CLIENT, actor: DANA_AGENT, now: NOW, newId: ID };
  const server = createMcpServer({ ...options, tools: "agent", extraTools });
  const methods = { agent: answered(server), c7: answered(createMcpServer(options)) };
  const [there, here] = InMemoryTransport.createLinkedPair();
  await server.connect(there);
  const client = new Client({ name: "engram-perf", version: "0" });
  await client.connect(here);
  try {
    const { tools } = await client.listTools();
    const { resources } = await client.listResources();
    const { resourceTemplates } = await client.listResourceTemplates();
    const { prompts } = await client.listPrompts();
    return { tools, resources, resourceTemplates, prompts, methods };
  } finally {
    await client.close();
  }
}

/** What the pi extension and the pi package register, on a stand-in for pi that keeps what it is given. */
async function piRegistered(files: Disk) {
  const tools: string[] = [];
  const events: string[] = [];
  const pi = {
    registerTool: (t: { name: string }) => void tools.push(t.name),
    on: (event: string) => void events.push(event),
    appendEntry: () => undefined,
    getAllTools: () => [],
  };
  const db = openSqlite(":memory:");
  migrate(db);
  try {
    await createEngramExtension({
      db,
      adapter: createFakeAdapter(),
      policy: loadPreset("medium"),
      actor: DANA_AGENT,
      twinAnswer: true,
      voice: true,
    })(pi as never);
  } finally {
    db.close();
  }
  // The package's own part opens a workspace, so its registrations are read from its source.
  const extension = "packages/pi-package/src/extension.ts";
  const more = scan.handled(extension, files.read(extension), "pi");
  const commands: { name: string; source: string }[] = [];
  for (const source of files.list("packages/pi-package/src"))
    for (const m of files.read(source).matchAll(/export const \w*_COMMAND = "([a-z-]+)"/g))
      commands.push({ name: m[1] as string, source });
  return { tools, events, more: more.map((name) => ({ name, source: extension })), commands };
}

const STORE_FILES: Readonly<Record<string, string>> = {
  fake: "packages/adapters/src/fake/index.ts",
  files: "packages/adapters/src/files/index.ts",
  letta: "packages/adapters/src/letta/index.ts",
  "mcp-memory": "packages/adapters/src/mcp-memory/index.ts",
  mem0: "packages/adapters/src/mem0/index.ts",
};

/** Each store and each sealing wrapper @engram/adapters makes, with the operations its file gives it. */
function storeOperations(files: Disk) {
  const contractFile = "packages/core/src/adapter.ts";
  const contract = scan
    .interfaceMethods(contractFile, files.read(contractFile), "Adapter")
    .filter((m) => m !== "name" && m !== "capabilities");
  const index = files.read("packages/adapters/src/index.ts");
  const kebab = (s: string) => s.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
  const made = [...new Set([...index.matchAll(/\b(create|seal)(\w+)Adapter\b/g)].map((m) => m[0]))];
  // A sealing wrapper gives what its own file does, of what the store it wraps does.
  const wrapper = "packages/adapters/src/sealing.ts";
  const sealing = scan.operations(wrapper, files.read(wrapper), contract);
  return made.flatMap((creator) => {
    const [, how, name] = /^(create|seal)(\w+)Adapter$/.exec(creator) ?? [];
    const store = kebab(name ?? "");
    const source = STORE_FILES[store] ?? `packages/adapters/src/${store}/index.ts`;
    const own = scan.operations(source, files.read(source), contract);
    return (how === "seal" ? own.filter((o) => sealing.includes(o)) : own).map((operation) => ({
      name: `${how === "seal" ? "sealed " : ""}${store}/${operation}`,
      store: `${how === "seal" ? "sealed " : ""}${store}`,
      operation,
      source,
    }));
  });
}

/** Reads every source. A caller may give its own disk, or change what an array holds before it is read. */
export async function readSources(files: Disk = disk): Promise<Sources> {
  const extraTools = mcpExtraTools({ io: {} as never, flags: {}, allowPaths: [] });
  const listed = await mcpListings(extraTools);
  const known = new Map([...AGENT_TOOLS, ...extraTools].map((t) => [t.name, t]));
  const extra = new Set(extraTools.map((t) => t.name));
  const c7 = toolList().map((t) => t.name);
  const optional = [
    ["--supersede", toolList({ supersede: true })],
    ["--why-not", toolList({ whyNot: true })],
    ["--review", toolList({ review: true })],
  ] as const;
  const pi = await piRegistered(files);
  const kit = createKit({ client: NO_CLIENT, actor: DANA_AGENT, now: NOW, newId: ID });
  const memory = engramMemory({
    ...{ client: NO_CLIENT, actor: DANA_AGENT, now: NOW, newId: ID },
    namespace: "person:dana",
  });
  const planeFile = "packages/core/src/plane.ts";
  const workspaceFile = "packages/server/src/workspace.ts";
  const uiFiles = files
    .list("packages/ui/src")
    .filter((f) => /\.tsx?$/.test(f) && !f.startsWith("packages/ui/src/api/"));
  const screenFiles = files.list("packages/cli/src/tui/screens");
  const register = files.read("docs/design/frozen-products.md");
  const page = (p: ConsolePage, frozen: boolean): Page => ({
    name: p.id,
    hash: p.hash,
    parameter: p.parameter === true,
    frozen,
    source: `packages/view/src/${frozen ? "frozen-pages" : "govern"}.ts`,
  });
  const views = new Set<string>([...EVERYWHERE, ...KEYS.flatMap((k) => k.where)]);

  return {
    commands: REGISTRY,
    routes: ROUTES.map((r) => ({
      name: `${r.method.toUpperCase()} ${r.path}`,
      method: r.method.toUpperCase(),
      path: r.path,
      unverified: r.unverified,
      source: "packages/server/src/routes.ts",
    })),
    apps: (
      [
        ["serve", "packages/server/src/app.ts"],
        ["gateway", "packages/gateway/src/app.ts"],
        ["mcp", "packages/mcp/src/transports.ts"],
      ] as const
    ).flatMap(([server, source]) =>
      scan
        .registrations(source, files.read(source))
        .map((r) => ({ name: `${server} ${r.verb} ${r.path}`.trim(), server, source })),
    ),
    tools: [
      ...listed.tools.map((t): McpTool => {
        const tool = known.get(t.name);
        return {
          name: `agent/${t.name}`,
          profile: "agent",
          flags: [],
          extra: extra.has(t.name),
          confirm: tool?.confirm !== undefined,
          source: extra.has(t.name)
            ? "packages/cli/src/tools/index.ts"
            : "packages/mcp/src/agent/tools.ts",
          ...(tool === undefined ? {} : { toolset: tool.toolset }),
        };
      }),
      ...[
        ...c7.map((name) => ({ name, flags: [] as string[] })),
        ...optional.flatMap(([flag, with_]) =>
          with_.filter((t) => !c7.includes(t.name)).map((t) => ({ name: t.name, flags: [flag] })),
        ),
      ].map(
        ({ name, flags }): McpTool => ({
          name: `c7/${name}`,
          profile: "c7",
          flags,
          extra: false,
          confirm: false,
          source: "packages/mcp/src/server.ts",
        }),
      ),
    ],
    resources: [
      ...listed.resources.map((r) => ({
        name: `resource ${r.name}`,
        method: "resources/read",
        params: { uri: r.uri },
        source: "packages/mcp/src/resources.ts",
      })),
      ...listed.resourceTemplates.map((r) => ({
        name: `resource ${r.name}`,
        method: "resources/read",
        params: { uri: r.uriTemplate },
        source: "packages/mcp/src/resources.ts",
      })),
      ...listed.prompts.map((p) => ({
        name: `prompt ${p.name}`,
        method: "prompts/get",
        params: { name: p.name },
        source: "packages/mcp/src/skill.ts",
      })),
    ],
    hooks: scan
      .firstWords("packages/cli/src/hook.ts", files.read("packages/cli/src/hook.ts"))
      .filter((w) => w !== "install")
      .map((name) => ({ name, source: "packages/cli/src/hook.ts" })),
    screens: offered().map(({ name, title }) => ({
      name,
      title,
      source: "packages/cli/src/tui/asks.ts",
    })),
    views: [...views].map((name) => ({ name, source: "packages/cli/src/tui/keys.ts" })),
    buttons: screenFiles.flatMap((source) =>
      scan.buttons(source, files.read(source)).map((name) => ({
        name: `${source.split("/").at(-1)}/${name}`,
        file: source.split("/").at(-1) as string,
        source,
      })),
    ),
    keys: KEYS.flatMap((action) =>
      action.where.map((where) => ({
        name: `${where}/${action.action}`,
        where,
        action,
        source: "packages/cli/src/tui/keys.ts",
      })),
    ),
    pages: [...CONSOLE_PAGES.map((p) => page(p, false)), ...FROZEN_PAGES.map((p) => page(p, true))],
    controls: uiFiles.flatMap((source) => {
      const file = source.slice("packages/ui/src/".length);
      return scan
        .controls(source, files.read(source))
        .map((control) => ({ name: `${file}/${control.name}`, file, control, source }));
    }),
    pi: [
      // What pi loads, by the package's own manifest.
      ...(
        JSON.parse(files.read("packages/pi-package/package.json")) as {
          pi: { extensions: string[] };
        }
      ).pi.extensions.map((e, i) => ({
        name: i === 0 ? "load" : `load ${e}`,
        kind: "handler" as const,
        source: `packages/pi-package/${e.slice(2)}`,
      })),
      ...pi.tools.map((name) => ({ name, kind: "tool" as const })),
      ...[...new Set(pi.events)].map((name) => ({ name, kind: "handler" as const })),
    ]
      .map((x) => ({ ...x, source: "packages/pi-extension/src/extension.ts" }))
      .concat(
        pi.more.map((x) => ({ ...x, kind: "handler" as const })),
        pi.commands.map((x) => ({ ...x, kind: "command" as const })) as never[],
      ),
    kit: Object.entries(kit).flatMap(([name, value]) =>
      typeof value === "function" ? [{ name, source: "packages/kit/src/index.ts" }] : [],
    ),
    aiSdk: [
      ...Object.entries(memory.middleware).flatMap(([k, v]) =>
        typeof v === "function" ? [`middleware.${k}`] : [],
      ),
      ...Object.keys(memory.tools).map((k) => `tools.${k}`),
    ].map((name) => ({ name, source: "packages/ai-sdk/src/index.ts" })),
    stores: storeOperations(files),
    plane: scan
      .interfaceMethods(planeFile, files.read(planeFile), "Plane")
      .map((name) => ({ name, source: planeFile })),
    repeats: PRODUCT.flatMap((p) => files.list(`packages/${p}/src`))
      .filter((f) => /\.tsx?$/.test(f) && !f.includes("/api/"))
      .flatMap((source) =>
        /setInterval|setTimeout|every\(|watch/.test(files.read(source))
          ? scan.repeats(source, files.read(source)).map((fn) => ({
              name: `${source.slice("packages/".length)} ${fn}`,
              source,
            }))
          : [],
      ),
    opening: scan
      .steps(workspaceFile, files.read(workspaceFile), "open")
      .map((name) => ({ name, source: workspaceFile })),
    methods: (["agent", "c7"] as const).flatMap((profile) =>
      listed.methods[profile].map((name) => ({
        name,
        profile,
        source: "packages/mcp/src/server.ts",
      })),
    ),
    make: scan.targets(files.read("Makefile")).map((t) => ({ ...t, source: "Makefile" })),
    frozen: new Map(
      ["Route", "MCP tool", "Command"].flatMap((kind) =>
        scan.tableNames(register, kind).map((name) => [name, productOf(name)] as const),
      ),
    ),
  };
}

/** Which frozen product a name of the register is of: Distill's are its procedures. */
const productOf = (name: string): Frozen => (/distill|procedure/.test(name) ? "distill" : "twin");

/** The route each agent tool asks, by route id; a tool that asks several is under its last. */
export const routeTools: Readonly<Record<string, string>> = ROUTE_TOOLS;
