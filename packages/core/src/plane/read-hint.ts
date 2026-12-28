// Card GV67: why a read asked a sentence finds nothing, in words a surface
// adds beside an empty answer (engram read, memory_read of the agent profile,
// the terminal interface). A read over a store with a search of its own is
// matched by it, and the files, Letta and MCP memory stores ask for every
// word of the query, "what" and "price?" with its mark among them; Plane.read
// keeps that match, since the registered conditions call it. Judged from the
// query's text alone, never from what the log or the reader's reach holds, so
// it says the same to someone who may not read a memory as to someone asking
// about none.

/** The words for an empty read of `text`; null for no text or a single word, which a read finds as it is. */
export function sentenceReadHint(text: string | undefined): string | null {
  const words = (text ?? "").split(/\s+/).filter(Boolean);
  return words.length < 2
    ? null
    : "a read over a store asks for every word of the query as written, so a sentence seldom finds anything: read with one or two words the memory would hold";
}
