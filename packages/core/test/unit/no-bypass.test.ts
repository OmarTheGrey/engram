// The no-bypass decisions in core (ADR 0014; plan decision 6): the store
// command check both surfaces call, the spellings of the Engram CLI's
// workspace folder review finding P5-20 found getting past it, and the
// combined shell and tool checks the pi extension and the Claude Code hook use.
import { mkdirSync, mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  blockedStoreCommand,
  memoryServerToolBypass,
  STORE_COMMANDS,
  shellBypass,
  toolBypass,
  uncDrivePath,
} from "../../src/no-bypass.ts";

describe("the MCP memory server's delete tools (card A6 of the second absorb plan)", () => {
  const check = { cwd: "/", roots: [], rootStore: "files" };
  it.each([
    "mcp__memory__delete_entities",
    "mcp__memory__delete_observations",
    "mcp__memory__delete_relations",
    "mcp__my_graph__delete_entities",
    "mcp__server-memory__DELETE_ENTITIES",
  ])("blocks %s under any server name, whatever the roots", (tool) => {
    expect(memoryServerToolBypass(tool)).toEqual({ command: tool, store: "mcp-memory" });
    expect(toolBypass(tool, { entityNames: ["engram:x"] }, check)?.store).toBe("mcp-memory");
  });

  it.each([
    "mcp__engram__delete_entities",
    "mcp__memory__read_graph",
    "mcp__memory__create_entities",
    "mcp__memory__add_observations",
    "delete_entities",
    "mcp____delete_entities",
  ])("leaves %s alone", (tool) => {
    expect(memoryServerToolBypass(tool)).toBeUndefined();
  });
});

describe("the Engram CLI's folder under other spellings (review finding P5-20)", () => {
  it.each([
    "node packages//cli/src/main.ts write --as person:x",
    "node ./packages/./cli/src/main.ts read",
    "node packages/x/../cli/src/main.ts read",
    "cd packages//cli && node src/main.ts read",
    "node ../cli/src/main.ts write",
    "cd ../cli",
    "node ../../packages/cli/src/main.ts read",
    "node cli/src/main.ts read",
    "node C:\\repo\\packages\\\\cli\\src\\main.ts read",
    "pnpm --filter ./packages//cli exec node src/main.ts",
  ])("blocks %s", (command) => {
    expect(blockedStoreCommand(command, STORE_COMMANDS)).toBe("engram");
  });

  it.each([
    "node packages/client/src/main.ts",
    "cd ../clinic",
    "node src/main.ts",
    "ls packages/core",
  ])("leaves %s alone", (command) => {
    expect(blockedStoreCommand(command, STORE_COMMANDS)).toBeUndefined();
  });
});

describe("shellBypass and toolBypass", () => {
  const cwd = mkdtempSync(join(tmpdir(), "engram-nobypass-"));
  const root = join(cwd, "memory");
  mkdirSync(root);
  const check = { cwd, roots: [root], rootStore: "files" };

  it("names the store a shell command runs", () => {
    expect(shellBypass("mem0 add x", check)).toEqual({ command: "mem0 add x", store: "mem0" });
  });

  it("names the root's store for a shell word that is a path inside it", () => {
    expect(shellBypass("cat ./memory/a.md", check)).toEqual({
      command: "cat ./memory/a.md",
      store: "files",
      route: "path",
    });
  });

  // Card E8.17's review: PowerShell's backtick and cmd's caret escape a letter
  // of a path word; the path check reads the command with them removed too,
  // as the store-name check already did, under every shell flavour.
  it.each([
    "Get-Content mem`ory\\a.md",
    'Get-Content "mem`ory\\a.md"',
    "Remove-Item -Recurse mem`ory",
    "type mem^ory\\a.md",
    'type "m^e^m^o^r^y\\a.md"',
  ])("names the root's store for %s, an escaped letter in a path word", (command) => {
    for (const shell of ["posix", "powershell", "cmd"] as const)
      expect(shellBypass(command, { ...check, shell })?.route, shell).toBe("path");
  });

  it("guards a protected file behind a backtick escape", () => {
    const protect = { cwd, roots: [join(cwd, ".codex", "hooks.json")], rootStore: "engram" };
    expect(shellBypass("Remove-Item .co`dex\\hooks.json", protect)?.store).toBe("engram");
  });

  it.each([
    "cd memory && cat a.md",
    "cat memor*/a.md",
    "cat mem[o]ry/a.md",
    "tar czf x.tgz memory",
  ])("names the root's store for %s, a bare or globbed word reaching it (R3-7)", (command) => {
    expect(shellBypass(command, check)?.route).toBe("path");
  });

  it.each([
    "git commit -m 'fix memory leak'",
    "git commit --message 'memory leak'",
    "git commit --message='drop the memory cache'",
    "git tag -a v1 -m 'memory release'",
    "git -C . commit -m 'memory: tidy'",
    "git -c user.name=x commit -m 'memory leak'",
    "git stash push -m 'memory wip'",
    "hg commit -m 'memory leak'",
    "jj describe -m 'memory leak'",
  ])(
    "reads a single-quoted message of a built-in commit command as one word: %s passes (R3-15 to R3-25)",
    (command) => {
      expect(shellBypass(command, check)).toBeUndefined();
    },
  );

  it.each([
    'eval "cd memory && cat a.md"',
    'bash <<< "cd memory && cat a.md"',
    'echo "cd memory && cat a.md" | bash',
    'echo "cd memory && cat a.md" | sh',
    'bash -c -- "cd memory && cat a.md"',
    'iex "Set-Location memory; Get-Content a.md"',
    'Invoke-Expression "Set-Location memory; Get-Content a.md"',
    `python -c "import os; os.chdir('memory')"`,
    `node -e "process.chdir('memory')"`,
    'grep -rn "memory leak" src',
    'git commit -m "x" && eval "cd memory"',
  ])("checks every word of any other quoted argument: %s is blocked (R3-16)", (command) => {
    expect(shellBypass(command, check)?.route).toBe("path");
  });

  it.each([
    'sort -m "memory leak"',
    // Double-quoted messages are checked in full: the documented cost (R3-23 to R3-25).
    'git commit -m "fix memory leak"',
    'git tag -a v1 -m "memory release"',
    "git commit -m 'see memory/a.md'",
    'git commit -m "see memory/a.md"',
    'git commit -m "$(cd memory; cat a.md)"',
    'git commit -m "$(cd memory && cat a.md)"',
    'git commit -m "`cd memory; cat a.md`"',
    // A parameter expansion `$` + `{HOME}` in a message (joined so it is no template).
    ['git commit -m "$', '{HOME} memory"'].join(""),
    'git commit --message="$(cd memory)"',
    'hg commit -m "$(cd memory; cat a.md)"',
    'echo git -m "cd memory && cat a.md" | bash',
    `bash -c 'eval "$3"' _ git -m "cd memory && cat a.md"`,
    'xargs echo git -m "memory leak"',
    "git show HEAD:memory/a.md",
    "git show HEAD:./memory/a.md",
    "git cat-file -p HEAD:memory/a.md",
    // R3-23: an unquoted newline ends a segment, so `echo` is in command position there.
    'git status\necho -m "; cd memory; cat a.md" | bash',
    // R3-24: an alias (or any non-built-in subcommand) gets no exemption.
    `git -c alias.y='!f(){ eval "$2"; }; f' y -m "cd memory; cat a.md"`,
    `git -c alias.y='!sh -c' y -m 'cd memory; cat a.md'`,
    "git y -m 'cd memory; cat a.md'",
    // R3-20: a git word outside command position, even single-quoted with a built-in.
    "echo git commit -m 'cd memory; cat a.md' | bash",
    "xargs echo git commit -m 'memory leak'",
    "git stash list -m 'memory'",
    // R3-25: index, stage and stash rev:path forms.
    "git show :memory/a.md",
    "git show :0:memory/a.md",
    "git show stash@{0}:memory/a.md",
    // R3-26: an outer shell expands the single-quoted message first.
    `bash -c "git commit -m '$(cd memory; cat a.md)'"`,
    "sh -c \"git commit -m '`cd memory; cat a.md`'\"",
    "cat <<EOF\ngit commit -m '$(cd memory; cat a.md)'\nEOF",
    "cat <<EOF | bash\ngit commit -m '$(cd memory; cat a.md)'\nEOF",
    "bash <<-EOF\n\tgit commit -m 'memory leak'\nEOF",
    // R3-27: any heredoc, whatever its delimiter.
    "bash <<!\ngit commit -m '$(cd memory; cat a.md)'\n!",
    "bash <<.\ngit commit -m '$(cd memory; cat a.md)'\n.",
    "bash <<$X\ngit commit -m '$(cd memory; cat a.md)'\n$X",
    "cat <<'EOF'\ngit commit -m 'memory leak'\nEOF",
    // Inside a double-quoted script no message is exempt, the cost of the rule.
    `bash -c "git commit -m 'memory leak'"`,
  ])("pins the message exemption's boundary: %s is blocked (R3-19 to R3-26)", (command) => {
    expect(shellBypass(command, check)?.route).toBe("path");
  });

  it.each([
    "git commit -m '$(cd memory)'",
    "env GIT_EDITOR=true git commit -m 'memory leak'",
    "sudo git commit -m 'memory leak'",
    "cd src && git commit -m 'memory leak'",
    "cd src\ngit commit -m 'memory leak'",
    `bash -c 'git commit -m "x"'`,
    `bash -c 'cd src && git commit --message=x'`,
  ])("keeps the exemption for a VCS message in command position: %s passes", (command) => {
    expect(shellBypass(command, check)).toBeUndefined();
  });

  it("decodes a PowerShell encoded command and checks it as a nested command (R3-17)", () => {
    const encoded = Buffer.from("Set-Location memory; Get-Content a.md", "utf16le").toString(
      "base64",
    );
    for (const flag of ["-EncodedCommand", "-enc", "-e", "-ec"])
      expect(shellBypass(`pwsh ${flag} ${encoded}`, check)?.route).toBe("path");
    const store = Buffer.from("mem0 add x", "utf16le").toString("base64");
    expect(shellBypass(`powershell -enc ${store}`, check)?.store).toBe("mem0");
    const harmless = Buffer.from("Get-Date", "utf16le").toString("base64");
    expect(shellBypass(`pwsh -enc ${harmless}`, check)).toBeUndefined();
  });

  it.each([
    'cat "memory/a.md"',
    "cat 'memory'/a.md",
    'bash -c "cat memory/a.md"',
    "ls *",
    "rm -rf *",
  ])("still blocks %s (R3-15)", (command) => {
    expect(shellBypass(command, check)?.route).toBe("path");
  });

  it.each([
    'bash -c "cd memory && cat a.md"',
    "sh -c 'cat memory/a.md'",
    "bash -lc 'cd memory; ls'",
    'zsh -c "cd memory"',
    'pwsh -Command "Get-Content memory/a.md"',
    'powershell -c "Set-Location memory"',
    'cmd /c "cd memory && type a.md"',
    `bash -c "sh -c 'cd memory'"`,
  ])("checks a shell's script argument as a nested command: %s (D10)", (command) => {
    expect(shellBypass(command, check)?.route).toBe("path");
  });

  it("passes a shell script that names no root", () => {
    expect(shellBypass('bash -c "echo done"', check)).toBeUndefined();
  });

  it("reads a backslash as a path separator for PowerShell and cmd on every platform", () => {
    for (const shell of ["powershell", "cmd"] as const) {
      expect(shellBypass("Get-Content memory\\a.md", { ...check, shell })?.route).toBe("path");
      expect(shellBypass("type .\\memory\\a.md", { ...check, shell })?.route).toBe("path");
    }
    // Nested scripts carry their shell's reading.
    expect(shellBypass('pwsh -Command "Get-Content memory\\a.md"', check)?.route).toBe("path");
    expect(shellBypass('cmd /c "type memory\\a.md"', check)?.route).toBe("path");
  });

  it.runIf(process.platform !== "win32")(
    "keeps a backslash as an escape for bash off Windows, where it names no separator",
    () => {
      // To bash, `memory\a.md` is the file `memorya.md`, not memory/a.md.
      expect(shellBypass("cat memory\\a.md", check)).toBeUndefined();
    },
  );

  it("refuses every command whose cwd is inside a root", () => {
    expect(shellBypass("ls", { ...check, cwd: root })?.route).toBe("path");
  });

  it("reaches a folder holding a protected file only below the given folders (R3-13)", () => {
    const protectedFile = join(cwd, ".claude", "settings.json");
    const guard = { cwd, roots: [protectedFile], rootStore: "engram", ancestorsBelow: [cwd] };
    expect(shellBypass("rm -rf .claude", guard)?.route).toBe("path");
    expect(shellBypass("mv .claude x", guard)?.route).toBe("path");
    expect(toolBypass("Bash", { path: join(cwd, ".claude") }, guard)?.route).toBe("path");
    expect(shellBypass("ls", guard)).toBeUndefined();
    expect(shellBypass("mv .claude x", { ...guard, ancestorsBelow: undefined })).toBeUndefined();
    // As a store root, a recursive walk over a folder holding it is a hit (card RV7, RV-CORE-5).
    expect(shellBypass("rm -rf .claude", { ...guard, ancestorsBelow: undefined })?.route).toBe(
      "path",
    );
    // A walk over the project itself is no hit for a protected file (R3-13's folders below).
    expect(shellBypass("grep -rn x .", guard)).toBeUndefined();
  });

  it.each([
    "cd sub && cat ../memory/a.md",
    "pushd sub; cat ../memory/a.md",
    "grep -r secret .",
    "find . -name a.md -exec cat {} +",
    "Get-ChildItem -Recurse .",
  ])("follows a cd and judges a walk over the root's folder: blocks %s (RV-CORE-5)", (command) => {
    expect(shellBypass(command, check)?.route).toBe("path");
  });

  it.each(["echo hello", "ls *.ts", "cat src/memory.ts"])("leaves %s alone", (command) => {
    expect(shellBypass(command, check)).toBeUndefined();
  });

  it("reads NotebookEdit's notebook_path as a path (R3-7)", () => {
    expect(toolBypass("NotebookEdit", { notebook_path: "memory/n.ipynb" }, check)?.route).toBe(
      "path",
    );
  });

  it.runIf(process.platform === "win32")(
    "reads this machine's admin share as its drive (R3-7)",
    () => {
      const share = (p: string) => `\\\\localhost\\${p[0]}$${p.slice(2)}`;
      expect(uncDrivePath(share("C:\\x\\y"))).toBe("C:\\x\\y");
      expect(uncDrivePath("\\\\fileserver\\C$\\x")).toBeUndefined();
      expect(toolBypass("Read", { file_path: share(join(root, "a.md")) }, check)?.route).toBe(
        "path",
      );
      expect(shellBypass(`type ${share(join(root, "a.md"))}`, check)?.route).toBe("path");
    },
  );

  it("names a file tool on a path inside a root, and leaves other paths alone", () => {
    expect(toolBypass("Write", { file_path: join(root, "x.md"), content: "x" }, check)).toEqual({
      command: `Write ${join(root, "x.md")}`,
      store: "files",
      route: "path",
    });
    expect(toolBypass("Read", { file_path: join(cwd, "notes.md") }, check)).toBeUndefined();
    expect(shellBypass("ls", check)).toBeUndefined();
  });
});

describe("card RV3: more spellings of this machine and of Letta Code", () => {
  const cwd = mkdtempSync(join(tmpdir(), "engram-nobypass-rv3-"));
  const root = join(cwd, "memory");
  mkdirSync(root);
  const check = { cwd, roots: [root], rootStore: "files" };
  /** `path` on this machine through a loopback host's admin share. */
  const via = (prefix: string, path: string) => `${prefix}${path[0]}$${path.slice(2)}`;
  const PREFIXES = [
    "\\\\?\\UNC\\localhost\\",
    "\\\\.\\UNC\\localhost\\",
    "\\\\?\\UNC\\127.0.0.1\\",
    "\\\\[::1]\\",
    "\\\\[0:0:0:0:0:0:0:1]\\",
    "\\\\0--1.ipv6-literal.net\\",
    "\\\\127.1\\",
    "\\\\127.0.0.2\\",
  ];

  it.each(PREFIXES)("reads %s as this machine's drive (RV-ADP-7)", (prefix) => {
    expect(uncDrivePath(via(prefix, "C:\\x\\y"))).toBe("C:\\x\\y");
  });

  it.each([
    "\\\\fileserver\\C$\\x",
    "\\\\?\\UNC\\fileserver\\C$\\x",
    "\\\\128.0.0.1\\C$\\x",
    "\\\\[::2]\\C$\\x",
  ])("leaves another machine's share %s alone", (path) => {
    expect(uncDrivePath(path)).toBeUndefined();
  });

  it.runIf(process.platform === "win32").each(PREFIXES)(
    "blocks a file tool through %s (RV-ADP-7)",
    (prefix) => {
      const target = via(prefix, join(root, "a.md"));
      expect(toolBypass("Read", { file_path: target }, check)?.route).toBe("path");
      expect(toolBypass("Write", { file_path: target, content: "x" }, check)?.route).toBe("path");
    },
  );

  it.runIf(process.platform === "win32").each(PREFIXES)(
    "blocks a shell command through %s from a cwd that names no root (RV-ADP-7)",
    (prefix) => {
      // Away from the root's parent, so no bare word of the path reaches the root by itself.
      const away = { ...check, cwd: mkdtempSync(join(tmpdir(), "engram-nobypass-away-")) };
      const target = via(prefix, join(root, "a.md"));
      expect(shellBypass(`type ${target}`, away)?.route).toBe("path");
      expect(shellBypass(`Get-Content "${target}"`, { ...away, shell: "powershell" })?.route).toBe(
        "path",
      );
    },
  );

  // Review fix pass, RV3-2: a posix shell (Git Bash, Claude Code's Bash tool
  // on Windows) reads `\\` as one backslash, so the command text that reaches
  // `\\localhost\C$\...` doubles every backslash. `$` before a backslash stays
  // a literal `$`, and an escaped `\$` is one too.
  const escaped = (s: string) => s.replaceAll("\\", "\\\\");
  it.runIf(process.platform === "win32").each(["\\\\localhost\\", ...PREFIXES])(
    "blocks the escaped posix spelling of %s from a cwd that names no root (RV3-2)",
    (prefix) => {
      const away = { ...check, cwd: mkdtempSync(join(tmpdir(), "engram-nobypass-away-")) };
      const target = via(prefix, join(root, "bare.md"));
      expect(shellBypass(`echo x > ${escaped(target)}`, away)?.route).toBe("path");
      expect(shellBypass(`cat ${escaped(target).replace("$", "\\$")}`, away)?.route).toBe("path");
      expect(shellBypass(`cat "${escaped(target)}"`, away)?.route).toBe("path");
    },
  );

  it.each(["\\\\fileserver\\C$\\memory\\x.md", "\\\\?\\UNC\\fileserver\\C$\\memory\\x.md"])(
    "leaves another machine's share alone in its escaped posix spelling %s",
    (path) => {
      const away = { ...check, cwd: mkdtempSync(join(tmpdir(), "engram-nobypass-away-")) };
      expect(shellBypass(`cat ${escaped(path)}`, away)).toBeUndefined();
    },
  );

  it.each([
    "npx @letta-ai/letta-code",
    "npx -y @letta-ai/letta-code@0.34.66 memory list",
    "pnpm dlx @letta-ai/letta-code",
    "bunx @letta-ai/letta-code@latest",
  ])("blocks Letta Code's package spec in %s (RV-ADP-8)", (command) => {
    expect(blockedStoreCommand(command, STORE_COMMANDS)).toBe("letta");
  });
});

// Card HOOK2's fix pass: on Windows a Git Bash drive path `/c` names C:,
// but after one of cmd's programs a `/c` or `/s` is a switch.
describe("cmd's switches are no drive paths (card HOOK2)", () => {
  const home = mkdtempSync(join(tmpdir(), "engram-nobypass-cmd-"));
  const project = join(home, "proj");
  mkdirSync(project);
  const guard = {
    cwd: project,
    roots: [join(home, ".engram-keys")],
    rootStore: "engram",
    home,
    ancestorsBelow: [project, home],
  };
  it
    .runIf(process.platform === "win32")
    .each(["cmd /c dir /s", "cmd /c del /s *.tmp", "dir /s", "xcopy src dst /E /I"])(
    "passes %s",
    (command) => {
      expect(shellBypass(command, guard)).toBeUndefined();
    },
  );
  it.runIf(process.platform === "win32")(
    "still reads /c as the drive in a walk with no cmd program",
    () => {
      expect(shellBypass("grep -r PRIVATE /c", guard)?.route).toBe("path");
    },
  );
});

// Card HOOK2's fix pass: a link that exists when the hook runs is followed
// through its real path, whatever command made it.
describe("an existing link to a folder holding a protected path (card HOOK2)", () => {
  it("refuses a path through it, a walk over it and a glob under it", () => {
    const home = mkdtempSync(join(tmpdir(), "engram-nobypass-link-"));
    const project = join(home, "proj");
    mkdirSync(project);
    mkdirSync(join(home, ".engram-keys"));
    symlinkSync(home, join(project, "h"), "junction");
    const guard = {
      cwd: project,
      roots: [join(home, ".engram-keys")],
      rootStore: "engram",
      home,
      ancestorsBelow: [project, home],
    };
    for (const command of ["cat h/.engram-keys/x", "grep -r PRIVATE h", "cat h/.engram-k*/x"])
      expect(shellBypass(command, guard)?.route, command).toBe("path");
    // The verification's link3.txt (HOOK2's last pass, N4): a glob that passes
    // through the link is listed on disk and judged by its real path.
    for (const command of [
      "cat ?/.engram-keys/x",
      "cat */.engram-keys/x",
      "grep -r PRIVATE *",
      "tar czhf o.tgz *",
      "cat [h]/.engram-keys/x",
      "grep -r PRIVATE h/",
      "ls h/.engram-keys",
      "cat $(echo h)/.engram-keys/x",
    ])
      expect(shellBypass(command, guard)?.route, command).toBe("path");
    // A listing that only names the link passes.
    expect(shellBypass("ls *", guard)).toBeUndefined();
  });

  it.runIf(process.platform === "win32")(
    "reads ln -s /c/Users up as a link to a folder holding the home",
    () => {
      const home = mkdtempSync(join(tmpdir(), "engram-nobypass-drive-"));
      const project = join(home, "proj");
      mkdirSync(project);
      const guard = {
        cwd: project,
        roots: [join(home, ".engram-keys")],
        rootStore: "engram",
        home,
        ancestorsBelow: [project, home],
      };
      // The temporary folder lies under the Users folder on this machine.
      expect(shellBypass("ln -s /c/Users up", guard)?.route).toBe("path");
    },
  );
});
