// The memory tools as the model sees them: names, descriptions, parameters
// and result wording (decision D13). One definition, used by the Engram
// extension and by the runner's ungoverned tools (conditions C2 and C3), so
// the conditions present the same tools and differ only in mechanism: what
// runs behind them, and in C5 the Plane's reasons and the memory tag. The
// Engram MCP server (packages/mcp, card E8.4) imports this file too, so Claude
// Code and Codex see the same names, descriptions and wording; it loads no
// pi package at run time (only typebox), which packages/mcp's tests check.
import { Type } from "typebox";

// memory_write and memory_read, and the write result's wording, live in
// @engram/tag (card E8.14 review fix pass, finding E8.14-4), so a framework
// adapter shows the same tools without installing pi; re-exported here.
export { MEMORY_READ, MEMORY_WRITE, writeResultText } from "@engram/tag";

export const MEMORY_EXPLAIN = {
  name: "memory_explain",
  label: "Memory explain",
  description:
    "Explain why one of this session's reads returned what it did: score components, rank, admitting rule, grants, validity.",
  parameters: Type.Object({ read_id: Type.String() }),
} as const;

export const MEMORY_SIMULATE = {
  name: "memory_simulate",
  label: "Memory simulate",
  description:
    "Replay this session's memory calls under the current policy and a candidate preset (strict, medium or permissive; default the current policy) and report which decisions, recall and evictions would change. Nothing is written.",
  parameters: Type.Object({
    candidate: Type.Optional(
      Type.Union([Type.Literal("strict"), Type.Literal("medium"), Type.Literal("permissive")]),
    ),
  }),
} as const;

// Card TW17: the twin responder's two tools, registered only when the
// extension's twinAnswer option asks for them (absent by default), so no
// registered C5 session's tool list changes. They are not memory_* tools:
// the runner's conditions never present them.
export const TWIN_ANSWER_EVIDENCE = {
  name: "twin_answer_evidence",
  label: "Twin answer evidence",
  description:
    "The evidence of a colleague's ask of this person's twin, by the ask's read id, with the answer contract: the items the colleague was shown, each with its item id and trust label. Compose from these alone.",
  parameters: Type.Object({
    read_id: Type.Optional(
      Type.String({ description: "the ask's read id; none lists the asks waiting for an answer" }),
    ),
    question: Type.Optional(
      Type.String({
        minLength: 1,
        maxLength: 2000,
        description: "the colleague's question as they sent it; never recorded",
      }),
    ),
  }),
} as const;

export const TWIN_ANSWER = {
  name: "twin_answer",
  label: "Twin answer",
  description:
    "Submit the twin's answer to a colleague's ask: prose citing evidence item ids inline as [<item_id>]. Engram checks every citation, turns an answer citing nothing into the twin's one refusal, labels and stamps it, records it in the person's own scope, and returns the text to give.",
  parameters: Type.Object({
    read_id: Type.String({ description: "the ask's read id" }),
    answer: Type.String({ maxLength: 8000, description: "the answer, its citations inline" }),
    citations: Type.Optional(Type.Array(Type.String())),
    gaps: Type.Optional(Type.Array(Type.String())),
    conflicts: Type.Optional(
      Type.Array(Type.Object({ item_ids: Type.Array(Type.String()), note: Type.String() })),
    ),
    check: Type.Optional(
      Type.Boolean({ description: "decide and render only; nothing is recorded or given" }),
    ),
    question: Type.Optional(
      Type.String({ maxLength: 2000, description: "the colleague's question; never recorded" }),
    ),
    supersedes: Type.Optional(
      Type.String({ description: "the record id of the latest answer to this ask, to replace it" }),
    ),
  }),
} as const;

/** What a memory tool says when the Plane method behind it has not landed. */
export const notImplementedText = (tool: string, card: string) =>
  `${tool}: not implemented yet (card ${card})`;
