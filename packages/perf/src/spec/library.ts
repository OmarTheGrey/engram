// What the inventory says of what is called in process: the Plane's methods,
// each store adapter's operations, the adapter kit, the AI SDK adapter, and
// the pi extension and package. Card GV59's budget table has no row for a
// call inside a process: each takes the row of the surface that waits on it
// (docs/log/2026-12-28-gv59a-decision-classes.md).
import type { Input } from "../budgets.ts";
import type { Json, Log } from "../entry.ts";
import { ANSWER, item, QUESTION, ROTATES, SAMPLES, TO_SAM, VOICE } from "./routes.ts";

/** A call whose class and inputs are a route's: the route is what waits on it. */
export interface CallSpec {
  like: string;
  args: readonly Json[];
  fresh?: true;
  before?: readonly (readonly string[])[];
  refused?: true;
  log?: Log;
  note?: string;
  /** The tools a pi session has called before it, untimed. */
  first?: readonly { name: string; arguments: Json }[];
  /** The same call on an object built another way (./../calls.ts builds it), or with other arguments. */
  variants?: Readonly<
    Record<string, { like: string; note: string; args?: readonly Json[]; refused?: true }>
  >;
}
const c = (like: string, args: readonly Json[], more: Partial<CallSpec> = {}): CallSpec => ({
  like,
  args,
  ...more,
});
const used = { fresh: true } as const;
const dana = "$dana";
const now = "$now";

/** The Plane's methods (packages/core/src/plane.ts), by name, each with its positional arguments. */
export const PLANE: Readonly<Record<string, CallSpec>> = {
  write: c("POST /items", [dana, item("The build queue drains at noon."), now]),
  checkWrite: c("POST /items/check", [dana, item("The build queue drains."), now]),
  read: c("POST /read", [dana, { text: "release freeze", at: now }], {
    note: "with no sweep and no adoption: syncBeforeRead (the task surface) is what the route adds",
  }),
  readById: c("POST /read/{itemId}", [dana, "$item", { at: now }]),
  guard: c("POST /guard", [dana, { question: QUESTION, at: now }]),
  viewAs: c("POST /guard/view-as", [dana, { actor: "$sam", question: ROTATES, at: now }]),
  listScopes: c("POST /scopes", [dana, now]),
  promote: c("POST /promote", [dana, "$candidate", "person:dana", now, { review: true }], used),
  changeGrants: c("POST /grants", [dana, "$item", { add: [TO_SAM] }, now], used),
  declareConsent: c(
    "POST /consent/declare",
    [dana, { scope: "person:dana", topic: "holiday" }, now],
    used,
  ),
  confirm: c("POST /twin/confirm", [dana, "$guess", now], used),
  checkConfirm: c("POST /twin/confirm/check", [dana, "$guess", now]),
  withdrawConsent: c("POST /consent/withdraw", [dana, "$optOut", now], used),
  consent: c("POST /consent", [dana, "person:dana", now]),
  seeConsent: c("POST /consent/seen", [dana, "$agentOptOut", now], used),
  withhold: c("POST /withhold", [dana, { facet: "tone" }, now], used),
  release: c("POST /withhold/release", [dana, "$withhold", now], used),
  pause: c("POST /pause", [dana, now, { until: "$later" }], used),
  resume: c("POST /resume", [dana, now], { ...used, before: [["pause", "--for", "1d"]] }),
  withholds: c("POST /withholds", [dana, now]),
  voiceLock: c("POST /twin/voice", [dana, now]),
  lockVoice: c("POST /twin/voice/lock", [dana, now, { locked: true }], used),
  hideVoiceLabel: c(
    "POST /twin/voice/label-hidden",
    [dana, now, { audience: "person:dana" }],
    used,
  ),
  voicePaths: c("POST /twin/voice", [dana, ["$voice"]]),
  seeVoiceNotice: c("POST /twin/voice/seen", [dana, now], { ...used, log: "shred" }),
  planPersonAct: c("POST /acts/plan", [dana, { act: "consent-withdraw", id: "$optOut" }, now]),
  importAsPerson: c("POST /items/import", [dana, item("The old wiki moved."), now]),
  recordKey: c(
    "POST /keys/record",
    [dana, { id: "$keyId", actor: "person:dana", source: "user", expires: "$later" }, now],
    {
      ...used,
      refused: true,
      note: "with no key file to look the key up in, which the route gives it, it is refused and recorded",
    },
  ),
  notices: c("POST /notices", [dana, now]),
  seeNotice: c("POST /notices/seen", [dana, "$notice", now], used),
  approvals: c("POST /approvals", [dana, now]),
  refuse: c("POST /approvals/refuse", [dana, "$queued", "unclear", now], used),
  askPerson: c("POST /twin/ask-person", [dana, "person:sam", "Who runs the stand-up?", now], used),
  answerAsk: c("POST /approvals/answer", [dana, "$ask", { note: "The platform team." }, now], used),
  asks: c("POST /twin/asks", ["$sam", now]),
  expireRequests: c("POST /approvals", [dana, "team:x", now], {
    note: "the sweep's own step over the queue; nothing of the world has expired",
  }),
  revalidate: c("POST /procedures/check", [dana, "$procedure", now, { replay: "$replay" }], {
    refused: true,
    note: "the world's procedure is a candidate still, so it is judged and refused; only the runner calls it",
  }),
  retain: c("POST /retain", [dana, "person:dana", now]),
  lint: c("POST /lint", [dana, now, "person:dana"]),
  simulate: c("POST /simulate", ["$workloadBody", "$strict"]),
  distill: c("POST /distill", [[], { id: "awm", model: "scripted/model", seed: 1 }], {
    refused: true,
    note: "not built: it rejects",
  }),
  recordBypass: c(
    "POST /bypass",
    ["$danaAgent", { command: "mem0 add 'a fact'", store: "mem0" }, now],
    { refused: true, note: "the record of a block is itself a deny" },
  ),
  explain: c("POST /explain/{readId}", [dana, "$read"]),
  explainAbsent: c("POST /explain-absent", [dana, "$item", { text: "quarterly figures", at: now }]),
  export: c("POST /export", [dana, now]),
  whoCanReadItem: c("POST /who-can-read/item", [dana, "$shared", now]),
  whoCanRead: c("POST /who-can-read/scope", [dana, "team:x", now]),
  events: c("POST /audit/export", [], { note: "the whole log, read into memory" }),
};

/** An adapter's operation: what it costs, and what it is called with ($ref is a record the harness wrote). */
export const STORE_OPERATIONS: Readonly<
  Record<string, { inputs: readonly Input[]; args: readonly Json[]; fresh?: true }>
> = {
  write: { inputs: ["records", "text"], args: [item("The build queue drains at noon.")] },
  read: { inputs: ["records"], args: ["$ref"] },
  delete: { inputs: ["records"], args: ["$ref"], fresh: true },
  deleteIf: { inputs: ["records"], args: ["$ref", "$digest"], fresh: true },
  list: { inputs: ["records", "results"], args: ["person:dana"] },
  search: { inputs: ["records", "results", "text"], args: ["queue", ["person:dana"]] },
  history: { inputs: ["records", "versions"], args: ["$ref"] },
  diagnostics: { inputs: ["records"], args: [] },
  derivedFields: { inputs: ["records"], args: ["$stored"] },
  // Offered by a store asked for it alone, as the product's opener asks: the
  // files, Letta and MCP memory stores' cost is in every read before which it runs.
  survey: { inputs: ["records"], args: [] },
  matches: { inputs: ["text"], args: ["The build queue drains at noon.", "queue"] },
};

/** How each store is opened, and why one cannot be run as a surface opens it. */
export const STORES: Readonly<
  Record<string, { open: string; note?: string; cannot?: { why: string; standsIn: string } }>
> = {
  fake: {
    open: "createFakeAdapter({ survey: { stamps: new Map(), reads: [] } })",
    note: "in memory: the plane's cost with no store's",
  },
  files: { open: 'createFilesAdapter({ root: "$mem", owner: "dana" })' },
  letta: {
    open: 'createLettaAdapter({ root: "$out/memfs" })',
    note: "each write and delete starts git; needs git on the path",
  },
  "mcp-memory": { open: 'createMcpMemoryAdapter({ file: "$out/memory.jsonl", owner: "dana" })' },
  mem0: {
    open: 'createMem0Adapter({ embedder: createHashingEmbedder(), dbPath: ":memory:" })',
    note: "no surface opens Mem0; its first instance loads mem0ai",
  },
  "sealed files": {
    open: "openWorkspace over $shredDb and $shredPolicy with a files root: its store's adapter",
    note: "under erasure.mode shred",
  },
  "sealed letta": {
    open: "openWorkspace over $shredDb and $shredPolicy with --store letta: its store's adapter",
    note: "under erasure.mode shred; needs git on the path",
  },
  "sealed mem0": {
    open: "sealMem0Adapter",
    cannot: {
      why: "no surface opens a sealed Mem0, and it needs a person scope's data key the opener alone unwraps",
      standsIn: "store/sealed files",
    },
  },
};

/** The adapter kit's calls (createKit), over the generated client. */
export const KIT: Readonly<Record<string, CallSpec>> = {
  ready: c("GET /viewer", [], {
    note: "the credential check, which the first call otherwise waits for; asked once, then answered from the kit",
  }),
  recall: c("POST /read", ["release freeze"], {
    note: "a read, as a kit built with no guard makes it",
    variants: { guard: { like: "POST /guard", note: "a kit built with a guard and its deadline" } },
  }),
  remember: c("POST /items", [
    { scope: "person:dana", content: "The queue drains at noon.", ref: "perf:example" },
  ]),
  check: c("POST /items/check", [
    { scope: "person:dana", content: "The queue drains.", ref: "perf:example" },
  ]),
  explain: c("POST /explain/{readId}", ["$read"]),
  get: c("POST /read/{itemId}", ["$item"]),
  scopes: c("POST /scopes", []),
};

/** The AI SDK adapter's (engramMemory): what it adds to one model call, and its two tools. */
export const AI_SDK: Readonly<Record<string, CallSpec>> = {
  "middleware.transformParams": c(
    "POST /guard",
    [
      {
        type: "generate",
        params: { prompt: [{ role: "user", content: [{ type: "text", text: QUESTION }] }] },
      },
    ],
    {
      note: "built with a guard, as a product is: the whole time it adds before the model",
      variants: {
        read: {
          like: "POST /read",
          note: "built with no guard: a read before the model, which matches every word asked",
          args: [
            {
              type: "generate",
              params: {
                prompt: [{ role: "user", content: [{ type: "text", text: "release freeze" }] }],
              },
            },
          ],
        },
      },
    },
  ),
  "tools.remember": c("POST /items", [
    { content: "The queue drains at noon." },
    { toolCallId: "t1" },
  ]),
  "tools.recall": c("POST /read", [{ query: "release freeze" }, { toolCallId: "t2" }]),
};

/** A session's messages, a memory it was given among them. */
const SAID: Json = [
  { role: "user", content: QUESTION, timestamp: 0 },
  {
    role: "toolResult",
    toolCallId: "t0",
    toolName: "memory_read",
    content: [{ type: "text", text: "The release freeze starts on Friday." }],
    isError: false,
    timestamp: 1,
  },
];

/** A pi command's, tool's or handler's: `args` are a tool's input, or the event a handler is given. */
export const PI: Readonly<Record<string, CallSpec>> = {
  load: c("start", [], {
    note: "a session's start waits on it: the workspace opened, then every tool, command and handler registered; the time to load the modules is a fresh pi's",
  }),
  memory_write: c("POST /items", [{ scope: "person:dana", content: "The queue drains at noon." }]),
  memory_read: c("POST /read", [{ query: "release freeze" }]),
  memory_explain: c("POST /explain/{readId}", [{ read_id: "$read" }]),
  memory_simulate: c("POST /simulate", [{ candidate: "strict" }], {
    first: [
      { name: "memory_write", arguments: { scope: "person:dana", content: "A replayed note." } },
      { name: "memory_read", arguments: { query: "release freeze" } },
    ],
    note: "it replays the session's own calls, so its cost is the session's length",
  }),
  twin_answer_evidence: c("POST /twin/answer/evidence", [
    { read_id: "$askRead", question: ROTATES },
  ]),
  twin_answer: c("POST /twin/answer", [{ read_id: "$askRead", answer: ANSWER }], used),
  twin_voice_learn: c("POST /twin/voice/write", [{ voice: VOICE, samples: SAMPLES }], used),
  twin_voice_draft: c("POST /twin/voice/prompt", [{ intent: "say the numbers come on Thursday" }]),
  twin_voice_label: c("POST /twin/voice/label", [
    { draft: "Hi Sam, the numbers come on Thursday.", audience: "person:sam" },
  ]),
  tool_call: c(
    "hook",
    [{ type: "tool_call", toolCallId: "t1", toolName: "bash", input: { command: "ls" } }],
    {
      note: "every tool call of the session waits on it: the bypass check, then the write's check",
      variants: {
        blocked: {
          like: "hook",
          refused: true,
          note: "a store's own command, blocked and recorded",
          args: [
            {
              type: "tool_call",
              toolCallId: "t1",
              toolName: "bash",
              input: { command: "mem0 add 'a fact'" },
            },
          ],
        },
      },
    },
  ),
  user_bash: c("hook", [{ type: "user_bash", command: "ls", cwd: "$dir" }]),
  before_agent_start: c(
    "POST /guard",
    [
      {
        type: "before_agent_start",
        messageType: "user",
        prompt: QUESTION,
        systemPrompt: "",
      },
    ],
    {
      note: "every prompt waits on it: the retention sweep of the session's scopes, then the recall",
    },
  ),
  context: c(
    "tag",
    [{ type: "context", messages: [{ role: "user", content: QUESTION, timestamp: 0 }] }],
    { note: "every model call waits on it; its cost is the conversation's length" },
  ),
  session_before_compact: c("tag", [
    {
      type: "session_before_compact",
      preparation: { messagesToSummarize: SAID, turnPrefixMessages: [] },
    },
  ]),
  session_before_tree: c("tag", [
    {
      type: "session_before_tree",
      preparation: {
        entriesToSummarize: (SAID as readonly Json[]).map((message) => ({
          type: "message",
          message,
        })),
      },
    },
  ]),
  session_shutdown: c("stop", [{ type: "session_shutdown" }], {
    ...used,
    note: "the package closes the workspace; the extension has no handler of its own",
  }),
  "engram-interview": c("POST /twin/interview", [""], {
    note: "one of its reads and the first question on screen; the person's typing is not timed",
  }),
  "engram-voice": c("POST /twin/voice", [""]),
  "engram-full-check": c("POST /read", [""], {
    note: "every file of the store read, asked for by the person: no share of a prompt",
  }),
};

/** What a pi handler costs that no route does. */
export const PI_LIKE: Readonly<
  Record<string, { class: "served" | "start"; inputs: readonly Input[] }>
> = {
  start: { class: "start", inputs: ["events", "records", "items"] },
  // In the session's own process, so a warm call: the hook's row is a fresh process.
  hook: { class: "served", inputs: ["text", "rules"] },
  tag: { class: "served", inputs: ["text", "results"] },
  stop: { class: "served", inputs: [] },
};
