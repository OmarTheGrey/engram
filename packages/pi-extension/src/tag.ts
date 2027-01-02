// Read path (ADR 0009, docs/architecture.md "Read path", decision D11): what
// reaches the model through a memory tool is only what this extension
// produced in this process, as it recorded it. The extension records every
// result it produces (keyed by tool call id: the actor, and for a read the
// read id and the admitted items) and every recall message it injects (keyed
// by read id). The `context` handler rebuilds a recorded result from the
// record, tagging a read with its read id and, per item, the rule that
// admitted it, and withholds every other result under a memory_* tool name:
// one whose call the extension never ran (another extension's tool of the
// same name, a call pi rejected or another handler blocked), one whose
// details, text or error flag differ from the record (another extension's
// tool_result handler rewrote it), one recorded for another actor, and every
// result of an earlier process (a resumed session). Item content is escaped,
// so stored text cannot open or close a tag or forge an attribute.
//
// Forged tags (review round 2, defect 3): every other message the model is
// sent (a file read, any other tool's result, a user message, an assistant
// message, a bash execution, another extension's custom message, a summary)
// has every tag opener defused: `<`, or a lookalike of it, followed by
// `engram` (after optional spaces, invisible characters and a `/`) becomes
// `&lt;`. So the only `<engram:` markup the model sees is what this handler
// rebuilt from its record. A per-session secret nonce in the tag was the
// other option; it was not taken because it protects nothing unless the
// model checks the nonce, and the model is what the forgery targets, whereas
// defusing does not depend on the model or on any text the attacker
// controls. Thinking blocks are left as they are (providers sign them), as
// are details, which pi never sends to the model.
//
// The session's messages carry no memory text (review round 2, defect 5): a
// read's tool result and a recall message are stored with a placeholder
// naming the read as their content, and the governed text lives only in the
// record and in the details, which pi never sends to a model. So a
// path that sends the session's messages to a model without the `context`
// event (pi's bug-report summary, compaction, branch summaries) never sends
// memory text, and the model still gets the tagged items through `context`.
//
// Card TW17: the twin responder's tools (registered only under the
// extension's twinAnswer option) are governed the same way: ProducedResults
// is told their names (`governs`), their results are stored in the session
// as a placeholder where they carry the person's items or the prose made
// from them, and rebuilt from the record, or withheld, like a memory result.
// The evidence block they show is built by card TW15's twinEvidenceBlock,
// whose content is escaped and every tag opener defused, so it is shown as
// built. With the option absent nothing here changes.
//
// What this does not cover: a `context` or later handler of another
// extension that runs after this one can still change what is sent; an
// extension is code in the same process and can reach the store itself, or
// write memory text into the session's messages itself (for example by
// rewriting a result in its tool_result handler). The system prompt is not
// among the messages and is not defused. A lookalike of `engram` spelled with
// another alphabet's letters is not defused.
import {
  neutraliseTags,
  type RecallDetails,
  type RecalledItem,
  recallDetails,
  tagRecall,
  tagUngovernedRead,
  WITHHELD,
} from "@engram/tag";
import type { AgentMessage } from "./vendor/pi-types.ts";

// The pure tag functions live in @engram/tag (card E8.14 review fix pass,
// finding E8.14-4); they are re-exported here for this package's importers.
export {
  neutraliseTags,
  type RecallDetails,
  type RecalledItem,
  recallDetails,
  tagRecall,
  tagUngovernedRead,
  WITHHELD,
};

/** Tool names whose results are memory: every memory_* name, registered by this extension or not. */
export const isMemoryTool = (toolName: string) => toolName.startsWith("memory_");
/** customType of the recall message before_agent_start injects. */
export const RECALL_MESSAGE = "engram.recall";

/** The plain text stored in the session: one `scope: content` line per item. */
export function renderRecall(details: RecallDetails): string {
  return details.items.map((i) => `${i.scope}: ${i.content}`).join("\n") || "no memories";
}

/**
 * What the session stores for a read, in place of the items' text (review
 * round 2, defect 5). The model never sees it while the extension runs: the
 * context handler replaces it with the tagged items.
 */
export function sessionPlaceholder(details: RecallDetails): string {
  const n = details.items.length;
  return `memory read ${details.read_id}: ${n} item${n === 1 ? "" : "s"} admitted, ${details.filtered} filtered; the Engram extension shows them to the model and keeps their text out of the session`;
}

/** Thinking blocks are signed by the provider and are left as they are. */
const SIGNED = new Set(["thinking", "redactedThinking", "redacted_thinking"]);

/** `value` with every string defused; the same reference when nothing changed. */
function defuse(value: unknown): unknown {
  if (typeof value === "string") return neutraliseTags(value);
  if (Array.isArray(value)) {
    const out = value.map(defuse);
    return out.some((v, i) => v !== value[i]) ? out : value;
  }
  if (value && typeof value === "object") {
    if (SIGNED.has(String((value as { type?: unknown }).type))) return value;
    const entries = Object.entries(value);
    const out = entries.map(([k, v]) => [k, defuse(v)] as const);
    return out.some(([, v], i) => v !== entries[i]?.[1]) ? Object.fromEntries(out) : value;
  }
  return value;
}

/** A message, or a session entry, with every tag opener outside its details defused. */
export function defuseMessage<M extends object>(m: M): M {
  let changed = false;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(m)) {
    const d = k === "details" ? v : defuse(v);
    if (d !== v) changed = true;
    out[k] = d;
  }
  return changed ? (out as M) : m;
}

/** What a summary sees in place of memory (compaction, branch summaries). */
export const SUMMARY_NOTICE =
  "<engram:memory omitted>governed memory is not carried into summaries; call memory_read again</engram:memory>";

/** One result the extension produced, as it recorded it. */
interface Produced {
  toolName: string;
  actor: string;
  isError: boolean;
  /** A read's details; the model is shown them tagged. */
  recall?: RecallDetails;
  /** Any other result's text, shown as it is. */
  text?: string;
  /**
   * A result the session holds as `placeholder` and the model is shown as
   * `shown`, built by this extension with every content escaped (card TW17).
   */
  placeholder?: string;
  shown?: string;
}

/**
 * Every result this extension produced in this process, and every recall it
 * injected. In memory only: a resumed session's earlier results are not here,
 * so they are withheld, and the model reads again.
 */
export class ProducedResults {
  private readonly calls = new Map<string, Produced[]>();
  private readonly recalls = new Map<string, Produced>();
  private readonly extra: ReadonlySet<string>;

  /** `governed`: tool names beyond memory_* whose results are governed as memory (card TW17). */
  constructor(governed: readonly string[] = []) {
    this.extra = new Set(governed);
  }

  /** Whether results of `toolName` are memory: every memory_* name, and the names given. */
  governs(toolName: string): boolean {
    return isMemoryTool(toolName) || this.extra.has(toolName);
  }

  private add(toolCallId: string, produced: Produced): void {
    const list = this.calls.get(toolCallId) ?? [];
    list.push(produced);
    this.calls.set(toolCallId, list);
  }

  addRead(toolCallId: string, actor: string, recall: RecallDetails): void {
    this.add(toolCallId, { toolName: "memory_read", actor, isError: false, recall });
  }

  addText(toolCallId: string, toolName: string, actor: string, text: string, isError: boolean) {
    this.add(toolCallId, { toolName, actor, isError, text });
  }

  /** A result the session holds as `placeholder` and the model is shown as `shown` (card TW17). */
  addShown(
    toolCallId: string,
    toolName: string,
    actor: string,
    placeholder: string,
    shown: string,
  ) {
    this.add(toolCallId, { toolName, actor, isError: false, placeholder, shown });
  }

  addRecall(actor: string, recall: RecallDetails): void {
    this.recalls.set(recall.read_id, { toolName: RECALL_MESSAGE, actor, isError: false, recall });
  }

  forCall(toolCallId: string): readonly Produced[] {
    return this.calls.get(toolCallId) ?? [];
  }

  forRecall(readId: string): Produced | undefined {
    return this.recalls.get(readId);
  }
}

/** A message's text: a string, or its text blocks joined. */
function messageText(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  const parts = content.map((c) =>
    c && typeof c === "object" && (c as { type?: unknown }).type === "text"
      ? String((c as { text?: unknown }).text)
      : null,
  );
  return parts.includes(null) ? undefined : parts.join("");
}

/** What two reads' details share exactly when they are one: the read id, the rule, the count and the items. */
function recallKey(details: unknown): string | undefined {
  if (!details || typeof details !== "object") return undefined;
  const d = details as Partial<RecallDetails>;
  if (typeof d.read_id !== "string" || typeof d.policy_id !== "string") return undefined;
  if (typeof d.filtered !== "number") return undefined;
  try {
    return JSON.stringify([d.read_id, d.policy_id, d.filtered, JSON.stringify(d.items) ?? null]);
  } catch {
    // Details no JSON holds are no read's of this extension.
    return undefined;
  }
}

/** The read's details equal the recorded ones (recallKey). */
const sameRecall = (recorded: RecallDetails, details: unknown): boolean =>
  recallKey(details) !== undefined && recallKey(details) === recallKey(recorded);

/** A memory result withheld from the model, for its one deny event. */
export interface Withheld {
  /** Logged once per key. */
  key: string;
  toolName: string;
  toolCallId: string | null;
}

/**
 * The results recorded under one call's id, by what a message of it must
 * hold to be one: the first recorded of those alike, as a search in order
 * gives (card GV66). A model may give many calls one id, and each message of
 * it was compared with every result.
 */
class Recorded {
  private readonly first = new Map<string, number>();
  private readonly all: readonly Produced[];
  constructor(all: readonly Produced[], actor: string) {
    this.all = all;
    for (const [i, p] of all.entries()) {
      if (p.actor !== actor) continue;
      const key = Recorded.key(
        p.toolName,
        p.isError,
        p.recall ? "recall" : p.placeholder !== undefined ? "placeholder" : "text",
        p.recall ? recallKey(p.recall) : (p.placeholder ?? p.text),
      );
      if (!this.first.has(key)) this.first.set(key, i);
    }
  }
  private static key(toolName: string, isError: unknown, as: string, holds: string | undefined) {
    return JSON.stringify([toolName, isError, as, holds]);
  }
  find(toolName: string, isError: unknown, shown: string | undefined, details: unknown) {
    const recall = recallKey(details);
    const at = [
      ...(recall === undefined ? [] : [Recorded.key(toolName, isError, "recall", recall)]),
      ...(shown === undefined
        ? []
        : ["placeholder", "text"].map((as) => Recorded.key(toolName, isError, as, shown))),
    ].flatMap((key) => this.first.get(key) ?? []);
    return at.length === 0 ? undefined : this.all[Math.min(...at)];
  }
}

/**
 * Rebuilds every memory result the extension produced, for `actor`, from its
 * record, and withholds every other memory result and recall message.
 */
export function tagMemoryResults(
  messages: readonly AgentMessage[],
  record: ProducedResults,
  actor: string,
): { messages: AgentMessage[]; withheld: Withheld[] } {
  const withheld: Withheld[] = [];
  const byCall = new Map<string, Recorded>();
  const recorded = (toolCallId: string) => {
    let r = byCall.get(toolCallId);
    if (r === undefined) {
      r = new Recorded(record.forCall(toolCallId), actor);
      byCall.set(toolCallId, r);
    }
    return r;
  };
  const out = messages.map((m): AgentMessage => {
    if (m.role === "toolResult" && record.governs(m.toolName)) {
      const shown = messageText(m.content);
      const match = recorded(m.toolCallId).find(m.toolName, m.isError, shown, m.details);
      if (!match) {
        withheld.push({
          key: `call:${m.toolCallId}`,
          toolName: m.toolName,
          toolCallId: m.toolCallId,
        });
        return { ...m, content: [{ type: "text", text: WITHHELD }], details: {} };
      }
      // A recorded text (a write result, a refusal, an explanation) may quote
      // what the model or a store supplied, so it is defused like the rest.
      const textOut = match.recall
        ? tagRecall(match.recall)
        : match.shown !== undefined
          ? match.shown
          : neutraliseTags(match.text as string);
      return { ...m, content: [{ type: "text", text: textOut }] };
    }
    if (m.role === "custom" && m.customType === RECALL_MESSAGE) {
      const readId = (m.details as { read_id?: unknown } | undefined)?.read_id;
      const p = typeof readId === "string" ? record.forRecall(readId) : undefined;
      if (!p?.recall || p.actor !== actor || !sameRecall(p.recall, m.details)) {
        withheld.push({
          key: `recall:${String(readId)}`,
          toolName: RECALL_MESSAGE,
          toolCallId: null,
        });
        return { ...m, content: WITHHELD, details: {} };
      }
      return { ...m, content: tagRecall(p.recall) };
    }
    return defuseMessage(m);
  });
  return { messages: out, withheld };
}

/**
 * The messages a summary is made from, with every memory result and recall
 * message replaced by a notice (finding R7-15). Pi's compaction and branch
 * summaries send session messages to the model without the `context` event,
 * so memory is kept out of them altogether rather than tagged, and every
 * other message has its tag openers defused.
 */
export function withoutMemory<M extends AgentMessage>(
  messages: readonly M[],
  governs: (toolName: string) => boolean = isMemoryTool,
): M[] {
  return messages.map((m) => {
    if (m.role === "toolResult" && governs(m.toolName))
      return { ...m, content: [{ type: "text", text: SUMMARY_NOTICE }], details: {} };
    if (m.role === "custom" && m.customType === RECALL_MESSAGE)
      return { ...m, content: SUMMARY_NOTICE, details: {} };
    return defuseMessage(m);
  });
}
