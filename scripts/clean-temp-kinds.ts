// What test runs left in the temporary folder before card GV59t gave each test
// file a folder of its own (scripts/test/temp.ts), for make clean-temp: each
// kind of folder by the exact name its test gave it, and everything such a
// folder may hold, by its exact path in it. Written from what the folders on the
// lead's machine held on 2027-01-02, some 300,000 of them. A folder holding
// anything else, or any link not named here, is refused and kept.

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}";

/** A SQLite database under one of these names, with the files SQLite keeps beside it. */
const sqlite = (names: string) => `(?:${names})(?:-wal|-shm|-journal)?`;
const LOG = sqlite("engram\\.db");
/** A file store's records: an item by its id, the index, and the fixture folder's four. */
const RECORD = `${UUID}\\.md`;
const FIXTURE =
  "(?:MEMORY|feedback_review_style|project_release_freeze|reference_runbook|user_role)\\.md";
/** A MemFS repository of the Letta adapter: git's own folder, and the memories. */
const MEMFS = [
  "\\.git/",
  "\\.git/.*",
  "engram/",
  `engram/(?:MEMORY|${UUID})\\.md`,
  "MEMORY\\.md",
  "\\.gitignore",
];
/** pi's stores, which must also be empty (clean-temp.ts). */
const PI = [
  "\\.pi-agent/",
  "\\.pi-agent/(?:auth|models-store)\\.json",
  "\\.pi-agent/(?:auth|models-store)\\.json\\.lock/",
];
const HOME = ["\\.engram/", `\\.engram/${LOG}`, "\\.engram/engram\\.db\\.lease"];

/**
 * Each kind: its folders are named engram-<kind>- and six letters or digits, and
 * may hold these entries and no other. A folder's path ends in a slash, a link's
 * begins with an @; a link is removed itself, and never followed.
 */
export const KINDS: Readonly<Record<string, readonly string[]>> = {
  db: [sqlite("(?:plane|log|template)\\.sqlite")],
  e913: [sqlite("(?:plane|other)\\.sqlite")],
  e914: [sqlite("log\\.sqlite")],
  "e914-ro": [sqlite("log\\.sqlite")],
  "e914-cases": [sqlite("log(?:-\\d+)?\\.sqlite")],
  former: [sqlite("log\\.sqlite")],
  gv6: [sqlite("plane\\.sqlite")],
  gv49: [sqlite("plane\\.sqlite")],
  race: [sqlite("plane\\.sqlite")],
  restored: [sqlite("(?:log|backup)\\.sqlite")],
  slack: [sqlite("(?:c|w|log)\\.sqlite")],
  gv21: [
    sqlite("log\\.sqlite"),
    "log\\.sqlite\\.lease(?:-journal)?",
    "store/",
    `store/${RECORD}`,
    "store/\\.engram\\.lock",
  ],
  "pi-chain": [LOG],
  "okp-pi": [LOG],
  "health-log": [LOG, "engram\\.db\\.lease"],
  cli: [LOG, sqlite("e\\.db"), "mem/", `mem/${RECORD}`, ...HOME, "home/"],
  "chain-home": HOME,
  "digest-home": HOME,
  "okp-log": [LOG, "[a-z]+\\.key", "keys/", "keys/[a-z]+\\.key"],
  "okp-keys": ["[a-z]+\\.key"],
  "okp-case": ["logdir/", "logdir/op\\.key"],
  "okp-repo": ["\\.git/", "config/", "config/op\\.key"],
  "okp-links": ["@keys", "@config"],
  "okp-policy": ["shred\\.yaml"],
  "okp-root": [RECORD],
  "okp-home": [],
  "okp-cwd": [],
  "okp-mcp": [],
  "okp-letta": MEMFS,
  "letta-conformance": [...MEMFS, "u\\.txt"],
  "letta-template": MEMFS,
  "doctor-letta": MEMFS,
  "runner-letta": MEMFS,
  "chain-root": [RECORD],
  "attest-root": [RECORD, FIXTURE],
  "files-conformance": [RECORD],
  e816: [RECORD],
  "mcp-memory-conformance": ["memory\\.jsonl"],
  "sealed-mem0": ["vectors(?:_entities)?\\.db"],
  mem0: [
    "(?:shared|vectors)(?:_entities)?\\.db",
    "entities/",
    "entities/vectors(?:_entities)?\\.db",
    "mem0-home(?:-[a-z0-9-]+)?/",
    "mem0-home(?:-[a-z0-9-]+)?/config\\.json",
  ],
  "gv31-keys": ["keys\\.json"],
  "contract-keys": ["keys\\.json"],
  root: ["memory/", "memory/a\\.md", "notes\\.md"],
  paths: ["memory/", "memory/a\\.md", "work/", "@work/link"],
  hook: ["memory/"],
  "codex-hook": ["memory/"],
  nobypass: ["memory/"],
  "nobypass-rv3": ["memory/"],
  "nobypass-cmd": ["proj/"],
  "nobypass-drive": ["proj/"],
  "nobypass-link": ["\\.engram-keys/", "proj/", "@proj/h"],
  "nobypass-away": [],
  "hook-away": [],
  "cli-home": [],
  "cli-cwd": [],
  health: [],
  durability: [],
  revocation: [],
  conformance: [],
  protect: [
    LOG,
    "notes\\.md",
    "@elsewhere",
    "(?:project|home)/",
    "(?:project|home)/\\.pi/",
    "project/\\.pi/settings\\.json",
    "home/\\.pi/agent/",
    "home/\\.pi/agent/settings\\.json",
  ],
  forged: ["notes\\.md"],
  cwd: ["\\.pi/", "notes\\.md", ...PI],
  "x1-test": PI,
  "x1-retrieval": PI,
  cassettes: ["[0-9a-f]{64}\\.json"],
  "b7-cassettes": ["kept\\.json"],
  "b7-config": ["c\\.json"],
  "b7-guard": [
    "config\\.json",
    "not-a-checkout/",
    "not-a-checkout/merit/",
    "not-a-checkout/merit/runner\\.py",
  ],
  lme: ["(?:s\\.json|questions\\.jsonl|part\\.jsonl)"],
  "lme-sizes": ["q\\.jsonl"],
  "check-claims": [
    "README\\.md",
    "docs/",
    "docs/log/",
    "docs/log/(?:a|b|_template)\\.md",
    "docs/research/",
    "docs/research/positioning\\.md",
    "research/",
    "research/configs/",
    "research/configs/claims\\.json",
    "research/thesis/",
    "research/thesis/drafts/",
    "research/thesis/drafts/[a-z]+\\.md",
  ],
  // An embedded Postgres server's folder: its cluster, and the certificate of one that spoke TLS.
  pg: ["data/", "data/.*", "server\\.(?:cert|key)"],
};

const NAME = /^engram-([a-z0-9]+(?:-[a-z0-9]+)*)-[A-Za-z0-9]{6}$/;
const compiled = new Map<string, RegExp>();

/** The kind a folder of this name is, or undefined when it is none of them. */
export function kindOf(name: string): string | undefined {
  const kind = NAME.exec(name)?.[1];
  return kind !== undefined && Object.hasOwn(KINDS, kind) ? kind : undefined;
}

/** Whether a folder of `kind` may hold this entry, by its path in the folder with forward slashes. */
export function mayHold(kind: string, rel: string, what: "file" | "folder" | "link"): boolean {
  let re = compiled.get(kind);
  if (re === undefined) {
    re = new RegExp(`^(?:${(KINDS[kind] ?? []).join("|") || "(?!)"})$`);
    compiled.set(kind, re);
  }
  return re.test(what === "link" ? `@${rel}` : what === "folder" ? `${rel}/` : rel);
}
