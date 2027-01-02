// Card GV70: the other names a guarded path has, and a drive or a share a
// command names for itself, are read as the plain path (ADR 0014). Each name
// below was tried on a scratch store on Windows 11, with PowerShell, cmd,
// .NET, Python, Node and Git Bash, and opened the file with one of them at
// least. What a name stands for is worked out from its text, so that half is
// tested on every platform; the checks over real folders, on Windows.
import { mkdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import { type BypassCheck, type ShellFlavor, shellBypass, toolBypass } from "../../src/index.ts";
import { foldersNamed } from "../../src/no-bypass/commands.ts";
import { otherNames, windowsPath } from "../../src/no-bypass/names.ts";

const WINDOWS = process.platform === "win32";
const D = "$";
const dir = realpathSync.native(tempFolder("engram-names-"));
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
    ["\\\\?\\BootPartition\\x\\a.md", "C:\\x\\a.md"],
    ["\\\\?\\GLOBALROOT\\Device\\BootDevice\\x\\a.md", "C:\\x\\a.md"],
    ["\\\\?\\GLOBALROOT\\SystemRoot\\..\\x\\a.md", "C:\\x\\a.md"],
    ["\\\\?\\GLOBALROOT\\Device\\Harddisk0\\Partition3\\x\\a.md", "C:\\x\\a.md"],
    ["\\\\?\\GLOBALROOT\\ArcName\\multi(0)disk(0)rdisk(0)partition(3)\\x\\a.md", "C:\\x\\a.md"],
    ["\\\\?\\Volume{be8c51f7}\\john smith\\a.md", "C:\\john smith\\a.md"],
    // A colon after the first letter's is part of a name, which then is not there.
    ["\\\\?\\C:\\x\\D:\\a.md", "C:\\x\\D:\\a.md"],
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

  it("Git Bash's /tmp is the system's folder for temporary files", () => {
    expect(otherNames("/tmp/x/a.md", place)).toContain(join(tmpdir(), "x/a.md"));
  });

  it("dots alone, or after what is not known, are no other name", () => {
    for (const path of ["...", "./...", "../...", "src/...", "\uE000.", "\uE001./x"])
      expect(windowsPath(path), path).toBe(path);
    expect(windowsPath("x\uE000.")).toBe("x\uE000");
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

/** A redirect's file and a command in parentheses are no words that `echo` says (the review). */
const SAID: [string, ShellFlavor][] = [
  ["echo x > .mcp.json.", "powershell"],
  ["echo x >.mcp.json.", "powershell"],
  ["echo (gc .mcp.json.)", "powershell"],
  ["Write-Output (gc .mcp.json.)", "powershell"],
  [`echo ${D}(gc mem.)`, "powershell"],
  [`echo "${D}(rm -r mem.)"`, "powershell"],
  ["echo hi; rm -r mem.", "powershell"],
  ['cmd /c "echo x > .mcp.json."', "posix"],
];
/** A folder as Git Bash writes it. */
const bashed = (p: string) => slashed(p).replace(/^(.):/, (_, d: string) => `/${d.toLowerCase()}`);
const parent = join(home, "work", "proj");
/** A folder's own idioms: Windows' variables hold `\\` where the shell writes `/` (the review). */
const PARENTS = [
  `ROOT=${D}{PWD%/*}; cat ${D}ROOT/proj/mem/a.md`,
  `cat "${D}{PWD%/*}/proj/mem/a.md"`,
  `cd "${D}{PWD%/proj}" && cat proj/mem/a.md`,
  `cat ${D}{PWD/%proj/proj/mem}/a.md`,
  `D=${D}{HOME%/*}/home; cat ${D}D/.engram-keys/op.key`,
  `cat ${D}{PWD/#${bashed(parent)}/..}/mem/a.md`,
];
describe.runIf(WINDOWS)("what the review found", () => {
  it.each(SAID)("%s (%s)", (text, shell) => {
    expect(command(text, shell)).toBeDefined();
  });
  it.each(PARENTS)("%s", (text) => {
    expect(command(text, "posix")).toBeDefined();
  });
  it("a quoted path with a space in it is read from its start", () => {
    const deepKeys = join(home, "john smith", ".engram-keys");
    mkdirSync(deepKeys, { recursive: true });
    const check = { ...(CHECKS[1] as BypassCheck), roots: [deepKeys] };
    for (const start of [
      "\\\\?\\Volume{be8c51f7}\\",
      "\\\\?\\GLOBALROOT\\Device\\HarddiskVolume3\\",
    ])
      expect(
        shellBypass(`gc '${start}${deepKeys.slice(3)}\\op.key'`, { ...check, shell: "powershell" }),
        start,
      ).toBeDefined();
    const mounted = slashed(deepKeys).replace(/^(.):/, (_, d: string) => `/proc/cygdrive/${d}`);
    expect(shellBypass(`cat "${mounted}/op.key"`, check)).toBeDefined();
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
  // Where a command stands after a shell's own words, a wrapper or a setting (the review).
  ["if true; then mount --bind ~ /mnt/x; fi", "posix"],
  ["for i in 1; do mount --bind ~ /mnt/x; done", "posix"],
  ["! mount --bind ~ /mnt/x", "posix"],
  ["nohup mount --bind ~ /mnt/x", "posix"],
  ["A=1 mount -o bind ~ /mnt/x", "posix"],
  ["sudo -n mount --bind ~ /mnt/x", "posix"],
  ["sudo -u root mount --rbind ~ /mnt/x", "posix"],
  [`start /b subst X: ${home}`, "cmd"],
  [`if ($true) { subst X: ${home} } else { subst Y: ${home} }`, "powershell"],
  [`Start-Process subst 'X:',${home}`, "powershell"],
  [`bash -c 'mount --bind ~ /mnt/x'`, "posix"],
  ["cat <<'EOF' | bash\nmount --bind ~ /mnt/x\nEOF", "posix"],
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
      "mount /dev/sdb1 /mnt",
      "mount . again",
      "sudo mount -o remount,rw /",
      "mount | grep ' / '",
      "mountvol C:\\ /L",
      'git commit -m "mount --bind . fails"',
      'git commit -m "fix: x\n\nsubst X: ~ is read"',
      "cat > notes.md <<'EOF'\nTo use a drive run\nsubst X: .\nEOF",
      "ssh build mount --bind / /x",
      "cat <<'EOF' > n.md\nWe mount it at / and the net use is . a subst for more\nEOF",
      'git commit -m "fix: mount the volume in / once"',
    ])
      expect(foldersNamed(text), text).toBeUndefined();
  });
});
