// The commands and routes that are refused in a workspace with no store, by
// name (a variant by its own): they write an item, and an item's bytes are a
// store's, or, for a receipt, they check one. A tool is here by its own name
// when it does more than the route it costs like. Every other one is measured
// with no store too. packages/perf/test/stores.test.ts runs each with none, and holds this to it.
export const NEEDS_STORE: ReadonlySet<string> = new Set([
  ...["read", "read#everything", "read#purpose", "read --item"],
  ...["write", "write#export", "write#fact", "write#server", "check", "promote"],
  ...["supersede", "supersede#accept", "grants", "grants --facet", "grants --facet#confirm"],
  ...["review approve", "review approve#batch", "review reject", "review answer"],
  ...["import", "import#claude", "erase", "erase#reclaim", "ingest stage", "ingest stage#dry-run"],
  ...["twin confirm", "twin answer#reply", "twin interview", "twin interview#typed"],
  ...["twin held release", "twin held edit", "twin voice", "verify-receipt"],
  ...["POST /items", "POST /items/import", "POST /promote", "POST /grants", "POST /erase"],
  ...["POST /approvals/approve", "POST /approvals/answer", "POST /procedures/admit"],
  ...["POST /findings/resolve", "POST /knowledge/conflicts/resolve"],
  ...["POST /twin/answer", "POST /twin/held/release", "POST /twin/held/edit"],
  ...["POST /twin/interview/answer", "POST /twin/facts", "POST /twin/confirm"],
  ...["POST /twin/voice/write", "POST /twin/grants#act", "POST /approvals/batch#accept"],
  ...["agent/memory_approve_batch", "agent/twin_grant_facet"],
  ...["over a server/memory_write", "http/memory_write", "memory_simulate"],
  ...["sync before a read", "sync before a read#changed"],
  ...["background adoption", "background adoption#first"],
]);
