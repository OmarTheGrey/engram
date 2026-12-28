// The servers and the sessions the entries are asked through, each by its
// command line, so a harness starts exactly what an entry needs: which
// waiver or credentials, which options, and which of the world's logs. An
// entry carries the whole line (Entry.server, Run's `argv`), not this name.
import type { Log, Server } from "../entry.ts";
import { DANA_MEMBER, LOGS } from "../world.ts";

/** The flags that name one of the world's logs, its policy and its store, and their owner. */
export const workspaceFlags = (log: Log): string[] =>
  Object.entries({ ...LOGS[log], owner: "dana" }).flatMap(([k, v]) => [`--${k}`, v]);

const MEMBER = DANA_MEMBER.flatMap((m) => ["--member", m]);
/** Dana's team lead is the auditor who is shown every policy change. */
const AUDIT = ["--audit-scope", "role:lead"];
/** Under the waiver: the console's viewer is dana, and an audience's ids resolve from the key file. */
const WAIVED = [
  ...["serve", "--insecure-loopback", "--port", "0", "--as", "person:dana", ...MEMBER],
  ...["--audience-keys", "$keys", ...AUDIT],
];

/** Each server by a short name: its command line before the workspace's flags, and what makes it another path. */
export const SERVERS = {
  waiver: { argv: WAIVED, says: "listening on" },
  batch: { argv: [...WAIVED, "--guard-batch", "5,64"], says: "guards batched" },
  noninterference: { argv: [...WAIVED, "--noninterference"], says: "noninterference" },
  export: {
    argv: [...WAIVED, "--export-jsonl", "$out/served.jsonl"],
    says: "exporting decisions|listening on",
  },
  store: { argv: [...WAIVED, "--retrieval", "store"], says: "the store's own search" },
  keys: {
    argv: ["serve", "--keys", "$keys", "--port", "0", "--stats-reader", "person:dana", ...AUDIT],
    says: "authenticated",
  },
  jwt: {
    argv: [
      ...["serve", "--issuer", "$issuer", "--jwks", "$jwks", "--subjects", "$subjects"],
      ...["--audience", "engram", "--port", "0", ...AUDIT],
    ],
    says: "authenticated",
  },
  gateway: {
    argv: [
      ...["gateway", "--insecure-loopback", "--port", "0", "--upstream", "$upstream"],
      ...["--as", "person:dana", ...MEMBER],
    ],
    says: "listening on",
  },
  mcp: {
    argv: [
      ...["mcp", "--http", "0", "--insecure-loopback", "--as", "person:dana", ...MEMBER],
      ...["--allow-path", "$dir", ...AUDIT],
    ],
    says: "streamable HTTP on",
  },
} as const satisfies Readonly<Record<string, { argv: readonly string[]; says: string }>>;
export type ServerName = keyof typeof SERVERS;

/** A server's whole line over one of the world's logs. */
export const serverOn = (name: ServerName, log: Log): Server => ({
  name,
  argv: [...SERVERS[name].argv, ...workspaceFlags(log)],
  ready: SERVERS[name].says,
});

/** The `Authorization` a request carries on a server with credentials, by who asks. */
export const BEARER = {
  "person:dana": "Bearer $danaKey",
  "person:sam": "Bearer $samKey",
} as const;

/** `engram mcp` over stdio, as a harness launches it, for a profile and the flags that add its tools. */
export const sessionOn = (
  profile: "agent" | "c7",
  flags: readonly string[],
  log: Log,
): readonly string[] => [
  ...["mcp", "--as", "person:dana", ...MEMBER],
  ...(profile === "c7" ? ["--tools", "c7"] : ["--allow-path", "$dir"]),
  ...flags,
  // Over a server the log and the audit scope are the server's.
  ...(flags.includes("--server") ? [] : [...AUDIT, ...workspaceFlags(log)]),
];
