// Card GV70: the other names a guarded path has, and a drive or a share a
// command names for itself, are read as the plain path (ADR 0014). Each name
// below was tried on a scratch store on Windows 11, with PowerShell, cmd,
// .NET, Python, Node and Git Bash, and opened the file with one of them at
// least. What a name stands for is worked out from its text, so that half is
// tested on every platform; the checks over real folders, on Windows.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { type BypassCheck, type ShellFlavor, shellBypass, toolBypass } from "../../src/index.ts";
import { namesFolder } from "../../src/no-bypass/computed.ts";
import { otherNames, windowsPath } from "../../src/no-bypass/names.ts";

const WINDOWS = process.platform === "win32";
const D = "$";
const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "engram-names-")));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const home = join(dir, "home");
const project = join(home, "work", "proj");
const store = join(project, "mem");
const keys = join(home, ".engram-keys");
for (const d of [store, join(project, "src"), keys]) mkdirSync(d, { recursive: true });
for (const f of [
  join(store, "a.md"),
  join(keys, "op.key"),
  join(project, ".mcp.json"),
  join(project, "src", "a.ts"),
])
  writeFileSync(f, "x");
const CHECKS: BypassCheck[] = [
  { cwd: project, home, roots: [store], rootStore: "files" },
  {
    cwd: project,
    home,
    roots: [keys, join(project, ".mcp.json")],
    rootStore: "engram",
    ancestorsBelow: [project, home],
  },
];
const command = (text: string, shell: ShellFlavor) =>
  CHECKS.map((c) => shellBypass(text, { ...c, shell })).find((f) => f !== undefined);
const file = (path: string) =>
  CHECKS.map((c) => toolBypass("read", { file_path: path }, c)).find((f) => f !== undefined);

describe("what a name stands for, by its text", () => {
  const place = {
    cwd: "C:\\w\\proj",
    home: "C:\\Users\\me",
    roots: ["D:\\mem"],
    platform: "win32",
  };
  it.each([
    ["mem.\\a.md", "mem\\a.md"],
    ["mem\\a.md.", "mem\\a.md"],
    ["mem\\a.md . .", "mem\\a.md"],
    ["C:\\x\\a.md ", "C:\\x\\a.md"],
    [`x\\a.md::${D}DATA`, "x\\a.md"],
    [`mem:${D}I30:${D}INDEX_ALLOCATION\\a.md`, "mem\\a.md"],
    ["\\??\\C:\\x\\a.md", "C:\\x\\a.md"],
    ["\\\\?\\GLOBALROOT\\??\\C:\\x\\a.md", "C:\\x\\a.md"],
    ["\\\\?\\GLOBALROOT\\DosDevices\\C:\\x\\a.md", "C:\\x\\a.md"],
    ["\\\\.\\Global\\C:\\x\\a.md", "C:\\x\\a.md"],
    ["\\\\.\\pipe\\..\\C:\\x\\a.md", "C:\\x\\a.md"],
    ["//?/GLOBALROOT/??/C:/x/a.md", "C:\\x\\a.md"],
    ["\\\\?\\GLOBALROOT\\Device\\HarddiskVolume3\\x\\a.md", "D:\\x\\a.md"],
    ["\\\\.\\HarddiskVolume3\\x\\a.md", "C:\\x\\a.md"],
    ["\\\\?\\Volume{be8c51f7-8298-45e3-8733-e2a0044bcbf4}\\x\\a.md", "D:\\x\\a.md"],
    ["\\\\?\\GLOBALROOT\\Device\\HarddiskVolumeShadowCopy8\\x\\a.md", "C:\\x\\a.md"],
    [`\\\\;LanmanRedirector\\localhost\\C${D}\\x`, `\\\\localhost\\C${D}\\x`],
    [`\\\\?\\GLOBALROOT\\Device\\Mup\\localhost\\C${D}\\x`, `\\\\localhost\\C${D}\\x`],
    ["FileSystem::C:\\x\\a.md", "C:\\x\\a.md"],
    ["Microsoft.PowerShell.Core\\FileSystem::mem\\a.md", "mem\\a.md"],
    ["/proc/cygdrive/c/x/a.md", "/cygdrive/c/x/a.md"],
    ["/proc/sys/DosDevices/C:/x/a.md", "C:\\x\\a.md"],
    ["/proc/self/root/c/x/a.md", "/c/x/a.md"],
    ["/dev/../c/x/a.md", "/c/x/a.md"],
  ])("%s is %s", (path, plain) => {
    expect(otherNames(path, place)).toContain(plain);
  });

  it("a process's own folder is the command's, on every platform", () => {
    for (const platform of ["win32", "linux"])
      for (const who of ["self", "1234", "thread-self"])
        expect(otherNames(`/proc/${who}/cwd/mem/a.md`, { ...place, platform })).toContain(
          join(place.cwd, "/mem/a.md"),
        );
  });

  it("an ordinary path has no other name, and a name alone is left to who asks", () => {
    for (const path of [
      "src/a.ts",
      "C:\\x\\a.md",
      "../a",
      "mem.",
      "https://x.invalid/a",
      "\\\\.\\COM3",
    ])
      expect(otherNames(path, place), path).toEqual([]);
    expect(otherNames("mem./a.md", { ...place, platform: "linux" })).toEqual([]);
    expect(windowsPath("..\\..")).toBe("..\\..");
    expect(windowsPath("mem.")).toBe("mem");
  });
});

/** A path below the home folder by each name: as a tool is given it, and as each shell reads it in quotes. */
const deep = "/.engram-keys/op.key".replaceAll("/", "\\");
const rest = home.slice(3);
const slashed = (p: string) => p.replaceAll("\\", "/");
const NAMES = [
  "mem.\\a.md",
  "mem\\a.md.",
  ".mcp.json.",
  ".mcp.json ",
  `${home}\\.engram-keys.\\op.key`,
  `.mcp.json::${D}DATA`,
  `mem::${D}INDEX_ALLOCATION\\a.md`,
  `mem:${D}I30:${D}INDEX_ALLOCATION\\a.md`,
  `\\??\\${home}${deep}`,
  `\\\\?\\GLOBALROOT\\??\\${home}${deep}`,
  `\\\\?\\GLOBALROOT\\DosDevices\\${home}${deep}`,
  `\\\\.\\Global\\${home}${deep}`,
  `\\\\.\\${home}\\.engram-keys.\\op.key`,
  `\\\\?\\GLOBALROOT\\Device\\HarddiskVolume3\\${rest}${deep}`,
  `\\\\.\\HarddiskVolume3\\${rest}\\.engram-keys.\\op.key`,
  `\\\\?\\Volume{be8c51f7-8298-45e3-8733-e2a0044bcbf4}\\${rest}${deep}`,
  `\\\\;LanmanRedirector\\localhost\\C${D}\\${rest}${deep}`,
  `\\\\?\\GLOBALROOT\\Device\\Mup\\localhost\\C${D}\\${rest}${deep}`,
  `/proc/cygdrive/${slashed(home).replace(":", "").toLowerCase()}/.engram-keys/op.key`,
  "/proc/self/cwd/mem/a.md",
];
describe.runIf(WINDOWS)("a guarded path by another name is refused", () => {
  it.each(NAMES)("%s", (name) => {
    expect(file(name), "a file tool").toBeDefined();
    expect(command(`cat '${name}'`, "posix"), "bash").toBeDefined();
    expect(command(`Get-Content '${name}'`, "powershell"), "PowerShell").toBeDefined();
    expect(
      command(`Get-Content "${name.replaceAll(D, `\`${D}`)}"`, "powershell"),
      "PowerShell, in double quotes",
    ).toBeDefined();
  });

  it.each<[string, ShellFlavor]>([
    ["gc mem.", "powershell"],
    ["Remove-Item -Recurse mem.", "powershell"],
    ["cd mem.; gc a.md", "powershell"],
    ["gc ~\\.engram-key*.\\op.key", "powershell"],
    [`gc ${D}X\\.engram-keys.\\op.key`, "powershell"],
    ["gc FileSystem::~\\.engram-keys\\op.key", "powershell"],
    ["gc Microsoft.PowerShell.Core\\FileSystem::mem\\a.md", "powershell"],
    // Git Bash's own spelling of a drive, before a glob and as a folder moved to.
    [
      `cat ${slashed(home).replace(/^(.):/, (_, d: string) => `/${d.toLowerCase()}`)}/.engram-key*/op.key`,
      "posix",
    ],
    [
      `cd ${slashed(home).replace(/^(.):/, (_, d: string) => `/${d.toLowerCase()}`)} && cat .engram-keys/op.key`,
      "posix",
    ],
  ])("%s (%s)", (text, shell) => {
    expect(command(text, shell)).toBeDefined();
  });
});

const MAKES: [string, ShellFlavor][] = [
  ["New-PSDrive -Name K -PSProvider FileSystem -Root ~; gc K:\\.engram-keys\\op.key", "powershell"],
  ["ndr K FileSystem ~; gc K:\\x", "powershell"],
  ["mount K FileSystem ~; gc K:\\x", "powershell"],
  [`Set-Alias d New-PSDrive; d K FileSystem ${D}HOME; gc K:\\x`, "powershell"],
  ["& ('New-PS'+'Drive') K FileSystem ~; gc K:\\x", "powershell"],
  ["New`-PSDrive K FileSystem ~; gc K:\\x", "powershell"],
  ["New-PSDrive -Name M -PSProvider FileSystem -Root .; gc M:\\mem\\a.md", "powershell"],
  // A folder the check does not know, and a path below it that says enough.
  [`New-PSDrive K FileSystem ${D}d; gc K:\\.engram-keys\\op.key`, "powershell"],
  [`subst X: ${home}`, "powershell"],
  [`cmd /c "subst X: ${home} & type X:\\.engram-keys\\op.key"`, "posix"],
  [`& "C:\\Windows\\System32\\subst.exe" X: ${home}`, "powershell"],
  ["sudo /bin/mount --bind ~ /mnt/x", "posix"],
  [`net share h=${home}`, "cmd"],
  [`New-SmbShare -Name h -Path ${home}`, "powershell"],
  ["mount --bind ~ /mnt/x && cat /mnt/x/.engram-keys/op.key", "posix"],
  ["hash -d h=~; cat ~h/.engram-keys/op.key", "posix"],
  ["net use Z: \\\\fileserver\\x && type Z:\\me\\.engram-keys\\op.key", "cmd"],
];
const LOCAL_SHARE: [string, ShellFlavor][] = [
  [`net use Z: \\\\localhost\\C${D}\\${rest}`, "cmd"],
  [`New-SmbMapping -LocalPath X: -RemotePath \\\\localhost\\C${D}`, "powershell"],
  [`pushd \\\\localhost\\C${D} && type Z:\\${rest}${deep}`, "cmd"],
  [`pushd \\\\localhost\\C${D}\\${rest}; gc .engram-keys\\op.key`, "powershell"],
];
describe("a folder a command gives a name of its own", () => {
  it.each(MAKES)("%s (%s)", (text, shell) => {
    expect(command(text, shell)).toBeDefined();
  });
  it.runIf(WINDOWS).each(LOCAL_SHARE)("%s (%s)", (text, shell) => {
    expect(command(text, shell)).toBeDefined();
  });

  it("is none of these", () => {
    for (const text of [
      "mounted",
      "grep mount src",
      "npm run mount",
      "echo substitute",
      "net user",
      "net start",
      "hash -r",
      "pushd src",
      "umount /mnt/x",
      "ls new-smb",
      "cat <<'EOF' > n.md\nWe mount it at / and the net use is . a subst for more\nEOF",
      'git commit -m "fix: mount the volume in / once"',
    ])
      expect(namesFolder(text), text).toBe(false);
  });
});
