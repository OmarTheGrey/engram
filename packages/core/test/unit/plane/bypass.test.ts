// Plane.recordBypass (card PX1, ADR 0014): a blocked store command, a store
// path a file tool named, or a memory result the extension did not produce
// is one bypass_blocked event, decided and logged by the Plane, that never
// reaches the store. The reason keeps what was attempted, truncated and with
// secrets removed (finding R7-9), and the call is checked like every other
// Plane call (decision D6).
import { describe, expect, test } from "vitest";
import { InvalidCallError } from "../../../src/actor.ts";
import { currentItems } from "../../../src/events.ts";
import { ENGRAM_FILES, isSecretName, redactSecrets } from "../../../src/plane/bypass.ts";
import {
  BYPASS_ID,
  BYPASS_PATH_ID,
  BYPASS_RESULT_ID,
  bypassAttempt,
  MAX_ATTEMPT_LENGTH,
} from "../../../src/plane.ts";
import { SECRET_NAME } from "../../../src/policy/secrets.ts";
import { AT, fresh } from "./helpers.ts";

const agent = { id: "person:omar", level: "person" as const, memberships: ["person:omar"] };

describe("Plane.recordBypass", () => {
  test("appends one bypass_blocked deny event naming the store command", async () => {
    const { plane, adapter, db } = fresh();
    const event = await plane.recordBypass(agent, { command: "mem0 add x", store: "mem0" }, AT);
    expect(plane.events()).toEqual([event]);
    expect(event).toMatchObject({
      op: "bypass_blocked",
      decision: "deny",
      actor: "person:omar",
      item_id: null,
      scope_from: null,
      scope_to: null,
      policy_id: BYPASS_ID,
      ts: AT,
    });
    expect(BYPASS_ID).toBe("engram/bypass/store-command");
    expect(event.reason).toBe(
      "mem0 is a memory store command; use the Engram memory tools; attempted: mem0 add x",
    );
    expect(event.item).toBeUndefined();
    expect(adapter.writes).toBe(0);
    expect(currentItems(db)).toEqual([]);
  });

  test("one event per call, in order", async () => {
    const { plane } = fresh();
    await plane.recordBypass(agent, { command: "mem0 list", store: "mem0" }, AT);
    await plane.recordBypass(agent, { command: "letta agents list", store: "letta" }, AT);
    expect(plane.events().map((e) => [e.seq, e.op, e.reason.split(" ")[0]])).toEqual([
      [0, "bypass_blocked", "mem0"],
      [1, "bypass_blocked", "letta"],
    ]);
  });

  test("the log tells two commands on the same store apart (R7-9)", async () => {
    const { plane } = fresh();
    const del = await plane.recordBypass(
      agent,
      { command: "mem0 delete --all", store: "mem0" },
      AT,
    );
    const list = await plane.recordBypass(agent, { command: "mem0 list", store: "mem0" }, AT);
    expect(del.reason).toContain("attempted: mem0 delete --all");
    expect(list.reason).toContain("attempted: mem0 list");
    expect(del.reason).not.toBe(list.reason);
  });

  test("a store path and a foreign memory result have their own rule and reason", async () => {
    const { plane } = fresh();
    const path = await plane.recordBypass(
      agent,
      { command: "read /srv/memory/a.md", store: "files", route: "path" },
      AT,
    );
    expect(path).toMatchObject({ policy_id: BYPASS_PATH_ID, op: "bypass_blocked" });
    expect(path.reason).toBe(
      "the path is inside the root of store files; use the Engram memory tools; attempted: read /srv/memory/a.md",
    );
    const result = await plane.recordBypass(
      agent,
      { command: "memory_read result call-9", store: "fake", route: "result" },
      AT,
    );
    expect(result).toMatchObject({ policy_id: BYPASS_RESULT_ID, op: "bypass_blocked" });
    expect(result.reason).toBe(
      "a memory tool result the Engram extension did not produce was withheld from the model; attempted: memory_read result call-9",
    );
  });

  // Card GV51 (card GV18's sixth review, point 5): the hooks guard Engram's
  // own files (the log, keys, outputs, cuts, a harness's settings) under the
  // name ENGRAM_FILES, which is no store; the reason says what they are.
  test("a path among Engram's own files says so, not that it is a store's root", async () => {
    const { plane } = fresh();
    const own = await plane.recordBypass(
      agent,
      { command: "read /home/u/.engram/cuts/t/x.json.zst", store: ENGRAM_FILES, route: "path" },
      AT,
    );
    expect(own).toMatchObject({ policy_id: BYPASS_PATH_ID, op: "bypass_blocked" });
    expect(own.reason).toBe(
      "the path is one of Engram's own files (its log, keys, outputs, cuts or a harness's settings); use the Engram memory tools; attempted: read /home/u/.engram/cuts/t/x.json.zst",
    );
    expect(own.reason).not.toContain("root of store");
  });
});

describe("bypassAttempt: what the reason keeps of an attempt", () => {
  test.each([
    ["OPENAI_API_KEY=sk-abc123def456ghi mem0 add x", "OPENAI_API_KEY=<redacted> mem0 add x"],
    ["MEM0_TOKEN='s3cr3t value' mem0 add x", "MEM0_TOKEN=<redacted> mem0 add x"],
    ["mem0 add x --api-key sk-abcdefghijklmnop", "mem0 add x --api-key <redacted>"],
    ["mem0 add x --token=abc", "mem0 add x --token=<redacted>"],
    ["mem0 --password hunter2 list", "mem0 --password <redacted> list"],
    [
      "curl -H 'Authorization: Bearer abc.def.ghi' https://api.mem0.ai",
      "curl -H 'Authorization: Bearer <redacted>' https://api.mem0.ai",
    ],
    ["letta --url https://me:pw@host/x list", "letta --url https://<redacted>@host/x list"],
    ["mem0 add sk-proj-0123456789abcdefABCDEF", "mem0 add <redacted>"],
    ["mem0 add 0123456789abcdef0123456789abcdef01", "mem0 add <redacted>"],
  ])("%s", (command, kept) => {
    expect(bypassAttempt(command)).toBe(kept);
  });

  test("newlines become spaces and a long command is cut with a marker", () => {
    expect(bypassAttempt("mem0 add x\nmem0 list")).toBe("mem0 add x mem0 list");
    const long = `mem0 add ${"word ".repeat(100)}`;
    const kept = bypassAttempt(long);
    expect(kept.length).toBe(MAX_ATTEMPT_LENGTH);
    expect(kept.endsWith("...")).toBe(true);
  });
});

describe("redactSecrets and isSecretName: the table on its own (card D1)", () => {
  test("redacts as the attempt does but keeps lines and length", () => {
    const text = `line one KEY=abc\n${"word ".repeat(40)}Bearer xyz`;
    expect(redactSecrets(text)).toBe(
      `line one KEY=<redacted>\n${"word ".repeat(40)}Bearer <redacted>`,
    );
  });

  test("is idempotent", () => {
    const once = redactSecrets("TOKEN=abc https://u:p@h sk-abcdefghijkl");
    expect(redactSecrets(once)).toBe(once);
  });

  test("a name is a secret's by the table's name rule", () => {
    const secret = ["api_key", "api-key", "GITHUB_TOKEN", "password", "authHeader"];
    expect(secret.filter((n) => !isSecretName(n))).toEqual([]);
    expect(["url", "path", "command", "file name"].filter(isSecretName)).toEqual([]);
  });

  test("pass as a word of a name is a secret's, as the flag rule reads --pass", () => {
    expect(
      [
        "pass",
        "PASS",
        "db_pass",
        "db-pass",
        "dbPass",
        "pass_word",
        "gpg_passphrase",
        "pw",
        "db_pw",
        "Cookie",
        "sessionCookie",
      ].filter((n) => !isSecretName(n)),
    ).toEqual([]);
    expect(
      ["bypass", "passage", "compass", "passes", "power", "cookies_count"].filter(isSecretName),
    ).toEqual([]);
  });

  // Card E2.16: the name rule reads a name's words, so a count or a word that
  // merely contains KEY, TOKEN or AUTH keeps its value; its review (finding
  // E2.16-1) pinned that it still takes every secret name the substring rule
  // before it took: a missed secret is worse than a kept count.
  test("the name rule reads a name's words, not its substrings (card E2.16)", () => {
    const kept = [
      "max_tokens",
      "MAX_TOKENS",
      "maxTokens",
      "MAXTOKENS",
      "prompt_tokens",
      "input_tokens",
      "output_tokens",
      "completion_tokens",
      "total_tokens",
      "num_tokens",
      "cached_tokens",
      "tokens_used",
      "keyword",
      "MONKEY",
      "monkey_count",
      "AUTHOR",
      "author",
      "authority",
      "turnkey",
      "hotkey",
      "donkey",
      "whiskey",
      "hockey",
      "jockey",
      "tokenizer",
    ];
    expect(kept.filter(isSecretName)).toEqual([]);
    const secret = [
      "KEY",
      "TOKEN",
      "API_KEY",
      "OPENAI_API_KEY",
      "GITHUB_TOKEN",
      "SECRET_KEY_BASE",
      "DB_PASSWORD",
      "PGPASSWD",
      "PGPASSWORD",
      "clientSecret",
      "PWD",
      "AUTH",
      "auth_header",
      "AUTHHEADER",
      "authToken",
      "dbPassword",
      "APIKey",
      "OpenAIKey",
      "APIKEY",
      "NGROK_AUTHTOKEN",
      "ACCESS_TOKEN2",
      "GOOGLE_APPLICATION_CREDENTIALS",
      "credential",
      "x_api_key",
      "keys",
      "aws_secrets",
      "passwords",
      "passwords_seen",
      "token_count",
      // The names the review found the first word rule missed (E2.16-1).
      "tokens",
      "TOKENS",
      "API_TOKENS",
      "refreshTokens",
      "accessTokens",
      "bearer_tokens",
      "authorization",
      "Authorization",
      "AUTHORIZATION",
      "proxy_authorization",
      "OAUTH",
      "oauth",
      "SSHKEY",
      "GPGKEY",
      "MASTERKEY",
      "ENCRYPTIONKEY",
      "privkey",
      "APIKEYS",
      "apikeys",
      "AWSSECRETACCESSKEY",
      "mysqlpwd",
      "secretsmanager",
      // One-word compounds the substring rule took: still taken.
      "myauth",
      "BASICAUTH",
      "APIKEYID",
      "TOKENID",
      "pwdx",
      "keystore",
      "metakeywordtoken",
    ];
    expect(secret.filter((n) => !isSecretName(n))).toEqual([]);
    expect(bypassAttempt("max_tokens=100 keyword=x MONKEY=y AUTHOR=jane mem0 list")).toBe(
      "max_tokens=100 keyword=x MONKEY=y AUTHOR=jane mem0 list",
    );
    expect(
      bypassAttempt("API_KEY=a authToken=b NGROK_AUTHTOKEN=c SECRET_KEY_BASE=d mem0 list"),
    ).toBe(
      "API_KEY=<redacted> authToken=<redacted> NGROK_AUTHTOKEN=<redacted> SECRET_KEY_BASE=<redacted> mem0 list",
    );
    for (const name of ["API_TOKENS", "AUTHORIZATION", "OAUTH", "SSHKEY", "ENCRYPTIONKEY"])
      expect(bypassAttempt(`${name}=abc,def mem0 list`), name).toBe(`${name}=<redacted> mem0 list`);
    // A kept name whose value holds an assignment of a secret's name: the
    // whole value goes, as it did before the card.
    expect(bypassAttempt("MONKEY=TOKEN=abc mem0 list")).toBe("MONKEY=<redacted> mem0 list");
  });

  test("every generated name the substring rule took is still taken (card E2.16 review)", () => {
    // The rule before card E2.16, as it was: any name holding a stem, any case.
    const before = new RegExp(`^${SECRET_NAME}$`, "i");
    const heads = ["", "db", "API", "my", "refresh", "Access", "x2", "proxy", "basic"];
    const stems = [
      "key",
      "KEY",
      "Key",
      "keys",
      "token",
      "TOKEN",
      "Tokens",
      "secret",
      "Secrets",
      "password",
      "PASSWD",
      "pwd",
      "auth",
      "Auth",
      "OAUTH",
      "credential",
      "CREDENTIALS",
      "authorization",
      "Authorization",
    ];
    const tails = ["", "_value", "Id", "ID", "2", "_file", "s", "Header"];
    const missed: string[] = [];
    for (const head of heads)
      for (const stem of stems)
        for (const tail of tails)
          for (const sep of ["_", ""]) {
            const name = head === "" ? `${stem}${tail}` : `${head}${sep}${stem}${tail}`;
            if (before.test(name) && !isSecretName(name)) missed.push(name);
          }
    expect(missed).toEqual([]);
  });

  // Verification of the fix pass (finding N1): a stem split by a case change
  // (`passWord`, `KEYid`) is a secret's, as it was before card E2.16.
  test("a stem split by case is still a secret's, in the bypass reason and as a name", () => {
    const split = ["passWord", "PassWd", "APIKEYvalue", "KEYid", "TOKENid", "SECRETvalue"];
    expect(split.filter((n) => !isSecretName(n))).toEqual([]);
    for (const name of split)
      expect(bypassAttempt(`${name}=abc12345 mem0 list`), name).toBe(
        `${name}=<redacted> mem0 list`,
      );
  });

  test("every case form of every stem the substring rule took is still taken (finding N1)", () => {
    const before = new RegExp(`^${SECRET_NAME}$`, "i");
    /** Every way of writing `word` with each letter in either case. */
    const caseForms = (word: string): string[] =>
      [...word].reduce<string[]>(
        (forms, ch) => forms.flatMap((f) => [f + ch.toLowerCase(), f + ch.toUpperCase()]),
        [""],
      );
    const stems = ["key", "token", "secret", "password", "passwd", "pwd", "auth", "credential"];
    const heads = ["", "db_", "API", "my", "x2"];
    const tails = ["", "value", "Id", "ID", "_file", "s"];
    const missed: string[] = [];
    let swept = 0;
    for (const stem of stems)
      for (const form of caseForms(stem))
        for (const head of heads)
          for (const tail of tails) {
            const name = `${head}${form}${tail}`;
            if (!before.test(name)) continue;
            swept++;
            if (!isSecretName(name) || !bypassAttempt(`${name}=v1 x`).includes("<redacted>"))
              missed.push(name);
          }
    expect(swept).toBeGreaterThan(40_000);
    expect(missed).toEqual([]);
  });

  test("longTokens false leaves out only the rule for a run of 32 or more key characters", () => {
    const long = "mcp__a_very_long_server_name__and_a_long_tool_name";
    expect(redactSecrets(long)).toBe("<redacted>");
    expect(redactSecrets(long, { longTokens: false })).toBe(long);
    expect(redactSecrets("TOKEN=abc sk-abcdefghijkl", { longTokens: false })).toBe(
      "TOKEN=<redacted> <redacted>",
    );
  });
});

describe("Plane.recordBypass checks the call (decision D6)", () => {
  test.each([
    ["an actor without an id", { level: "person", memberships: [] }, AT],
    ["an actor with an empty id", { id: "", level: "person", memberships: [] }, AT],
    ["a time without a zone", agent, "2026-10-25T12:00:00"],
    ["no time", agent, undefined],
  ])("refuses %s and appends nothing", async (_name, actor, at) => {
    const { plane } = fresh();
    await expect(
      plane.recordBypass(actor as never, { command: "mem0 list", store: "mem0" }, at as never),
    ).rejects.toBeInstanceOf(InvalidCallError);
    expect(plane.events()).toEqual([]);
  });

  test("refuses a bypass without a command or a store", async () => {
    const { plane } = fresh();
    await expect(
      plane.recordBypass(agent, { command: "", store: "mem0" }, AT),
    ).rejects.toBeInstanceOf(InvalidCallError);
    await expect(
      plane.recordBypass(agent, { command: "mem0 list", store: "" }, AT),
    ).rejects.toBeInstanceOf(InvalidCallError);
    await expect(
      plane.recordBypass(agent, { command: "x", store: "mem0", route: "other" as never }, AT),
    ).rejects.toBeInstanceOf(InvalidCallError);
    expect(plane.events()).toEqual([]);
  });
});
