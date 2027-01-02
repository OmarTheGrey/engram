// The words the registry's flags offer or name that other packages own (card
// GV59c). The registry is read by every command, the help and a mistyped word
// included, and importing these from their owners loaded the whole plane, the
// ingest readers and the server for a few lists. The types hold each list to
// its owner's, neither a word short nor one too many, and test/choices.test.ts
// holds the values.
import type {
  GUARD_AUDIENCE_MAX as CoreAudience,
  GUARD_CANDIDATES_MAX as CoreCandidates,
  Facet as CoreFacet,
  ProvenanceKind as CoreKind,
  ScopeLevel as CoreLevel,
} from "@engram/core";
import type { Mode as GatewayMode, GATEWAY_PORT as GatewayPort } from "@engram/gateway";
import type { MIN_CHARS as IngestMinChars, ReaderName } from "@engram/ingest";

/** `list` when it names every word of T and no other; otherwise a type error naming the words left out. */
const all =
  <T extends string>() =>
  <const L extends readonly T[]>(
    list: L & ([Exclude<T, L[number]>] extends [never] ? unknown : Exclude<T, L[number]>),
  ): L =>
    list;

export const SCOPE_LEVELS = all<CoreLevel>()(["person", "role", "team", "org"]);
export const PROVENANCE_KINDS = all<(typeof CoreKind.options)[number]>()([
  "user",
  "document",
  "tool",
  "model",
  "import",
  "compaction",
  "external",
]);
export const FACETS = all<CoreFacet>()([
  "identity",
  "expertise",
  "projects",
  "people",
  "decisions",
  "preferences",
  "tone",
  "boundaries",
  "employment",
]);
export const READER_NAMES = all<ReaderName>()([
  "claude-code",
  "codex",
  "pi",
  "chatgpt-export",
  "claude-export",
  "mbox",
  "eml",
  "ics",
  "slack",
  "telegram",
  "whatsapp",
  "line",
  "signal",
]);
/** The work interview's questions, by id, in the script's order (core's INTERVIEW). */
export const INTERVIEW_QUESTIONS = [
  "role",
  "team",
  "title",
  "skills",
  "newcomers",
  "current",
  "collaborators",
  "decisions",
  "checks",
  "requests",
  "writing",
  "never",
  "asked",
] as const;
export const GUARD_CANDIDATES_MAX: typeof CoreCandidates = 200;
export const GUARD_AUDIENCE_MAX: typeof CoreAudience = 1000;
/** The shortest prompt an ingest stages unless told (@engram/ingest's). */
export const MIN_CHARS: typeof IngestMinChars = 12;
/** What engram gateway does with a reply, and its port unless told (@engram/gateway's). */
export const GATEWAY_MODES = all<GatewayMode>()(["annotate", "strict"]);
export const GATEWAY_PORT: typeof GatewayPort = 7315;
/** The harnesses `engram mcp install` knows, in the order help lists them. */
export const MCP_HARNESSES = [
  "claude-code",
  "codex",
  "cursor",
  "vscode",
  "gemini",
  "devin",
  "opencode",
  "claude-desktop",
  "generic",
] as const;
export type McpHarness = (typeof MCP_HARNESSES)[number];
/** Other names a harness is known by: Windsurf is Devin Desktop now (docs.devin.ai/desktop). */
export const HARNESS_ALIASES: Readonly<Record<string, McpHarness>> = { windsurf: "devin" };
/** The variable that names a server when --server is not given. */
export const SERVER_URL_ENV = "ENGRAM_SERVER_URL";
