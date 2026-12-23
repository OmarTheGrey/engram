// What an offboarding's erasure rewrites in the log (card E9.7, ADR 0010),
// in one place, so that the erasure (plane/offboard.ts) and the hash chain
// that must survive it (log/chain.ts, ADR 0038) cannot disagree about it. An
// erased item keeps everything but what was remembered: its content, its
// provenance ref and evidence hash, its session entry id, and since card GV9
// its label (a level and a category). A lint event
// about it keeps its lint id and severity, and loses its evidence.
//
// The chain's skeleton swaps exactly these parts for salted commitments (ADR
// 0038, decision 2, and its amendment of 2026-12-23 for the label); the
// drift test (packages/core/test/unit/log/drift.test.ts) redacts generated
// events with these functions, and through a real offboarding, and requires
// the skeleton unchanged. A new redaction added here or in offboard.ts that
// the skeleton does not know fails it.
import type { MemoryItem } from "../schema.ts";

/** What an erased item's content and evidence become in the log. */
export const REDACTED = "[erased]";
/** What an erased item's provenance hash becomes. */
export const REDACTED_HASH = `sha256:${"0".repeat(64)}`;

/**
 * The item as the log keeps it after erasure: everything but what was
 * remembered, and (card GV9) without its label: a level and a category
 * about a named subject, such as a sensitive health memory, is special
 * category data (GDPR Article 9), so neither outlives the erasure. The item
 * keeps its schema version: a version 2 item holds no label as well.
 */
export function redacted(item: MemoryItem): MemoryItem {
  const content = item.class === "procedural" ? { body: REDACTED, tools: [] } : REDACTED;
  const { session_entry_id: _entry, ...provenance } = item.provenance;
  const { sensitivity: _level, category: _category, ...kept } = item;
  return {
    ...kept,
    content,
    provenance: { ...provenance, ref: REDACTED, hash: REDACTED_HASH },
  } as MemoryItem;
}

/**
 * Whether `content` is what `redacted` leaves of an item's content: the log
 * no longer holds what the item held (card GV49: a read's second look then
 * cannot say what its snapshot matched).
 */
export function isRedactedContent(content: unknown): boolean {
  if (content === REDACTED) return true;
  if (content === null || typeof content !== "object" || Array.isArray(content)) return false;
  const c = content as Record<string, unknown>;
  return (
    Object.keys(c).length === 2 &&
    c.body === REDACTED &&
    Array.isArray(c.tools) &&
    c.tools.length === 0
  );
}

/** A lint event's reason head (plane/lint.ts writes `<lint_id> (<severity>): ...`). */
const LINT_HEAD = /^(\S+) \((info|warn|error)\): /;

/**
 * The head of a lint event's reason, `<lint_id> (<severity>): `, which an
 * erasure keeps, or null when the reason has none (then the whole reason is
 * evidence).
 */
export function lintHead(reason: string): string | null {
  return LINT_HEAD.exec(reason)?.[0] ?? null;
}

/**
 * A lint event's reason once the evidence is erased: its lint id and severity,
 * nothing else.
 */
export function redactedLintReason(reason: string): string {
  const head = LINT_HEAD.exec(reason);
  return head ? `${head[1]} (${head[2]}): ${REDACTED}` : REDACTED;
}
