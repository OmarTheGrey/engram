// Where card E8.20's MCP tools keep secrets (ADR XXXX), named once so the
// tools that write them and the PreToolUse hook that guards them agree:
// created API keys in `secrets/` beside the SQLite log (or <home>/.engram
// when the log is not a file here), operator and signing keys in
// <home>/.engram-keys, outside the log's folder and any repository as ADR
// 0051 asks of an operator key.
import { dirname, join } from "node:path";

/** The folder beside the log a created API key's file goes in. */
export const SECRETS_FOLDER = "secrets";
/** The folder under the home an operator or signing key goes in by default. */
export const KEY_FOLDER = ".engram-keys";

/**
 * The folders that hold secrets for a log at `logPath` (a SQLite file, or
 * undefined for none here) and a home: each a root the hook guards.
 */
export function secretFolders(logPath: string | undefined, home: string): string[] {
  const folders = [join(home, ".engram", SECRETS_FOLDER), join(home, KEY_FOLDER)];
  if (logPath !== undefined) folders.unshift(join(dirname(logPath), SECRETS_FOLDER));
  return [...new Set(folders)];
}
