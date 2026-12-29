// What this process's connections hold of the log's pages in memory (card
// GV59d1). A SQLite connection keeps the pages it read until it needs the room
// or finds, at its next transaction, that another connection has committed. So
// after an erasure a connection that is not used again would keep the erased
// words, up to its cache's size: the second one a batch of guards reads on
// (sqlite.ts) above all. An offboarding therefore has every connection of its
// process let go of them (plane/offboard.ts).
//
// What this does not reach: another process's connections, each until its own
// next transaction or its close, and memory the allocator took back, which is
// not overwritten.

/** A way to have one open connection let go of the pages it holds. */
export type Release = () => void;

const open = new Set<Release>();

/** Registers an open connection's release; the answer takes it back, when the connection closes. */
export function holdsPages(release: Release): () => void {
  open.add(release);
  return () => {
    open.delete(release);
  };
}

/** Has every connection this process has open let go of the pages it holds; how many there were. */
export function releasePages(): number {
  for (const release of [...open]) release();
  return open.size;
}
