// Card HOOK2's last fix pass: the verification's probes (its new.txt,
// emit.txt and link4.txt under the review's scratchpad folder), each a test
// row with its verdict under the POSIX and the PowerShell reading, judged by
// the hook's protected-path check with node:path's posix half (as the other
// HOOK2 files). The allows are intended: `grep -f -` reads patterns, not
// paths; jq's `input_filename` opens nothing; `./tool completion bash` is
// a literal emitter, its tool a program run by name, the threat model's
// boundary; `xargs -a list.txt` and `cat list.txt | xargs` read paths from
// a file, out of reach. Columns: the probe file, the command, denied under
// POSIX, denied under PowerShell.
import { describe, expect, it, vi } from "vitest";

vi.mock("node:path", async () => {
  const actual = await vi.importActual<typeof import("node:path")>("node:path");
  return { ...actual.posix, default: actual.posix };
});

const { shellBypass } = await import("../../src/no-bypass.ts");

const home = "/home/u";
const project = "/home/u/proj";
const PROTECT = [
  ...["", "-wal", "-shm", "-journal"].map((s) => `/home/u/.engram/engram.db${s}`),
  "/home/u/.engram/secrets",
  "/home/u/.engram-keys",
  "/home/u/proj/.mcp.json",
  "/home/u/proj/.claude/settings.json",
  "/home/u/proj/.claude/settings.local.json",
  "/home/u/.claude/settings.json",
  "/home/u/.claude.json",
  "/home/u/.codex/config.toml",
  "/home/u/.codex/hooks.json",
];
const guard = {
  cwd: project,
  roots: PROTECT,
  rootStore: "engram",
  home,
  ancestorsBelow: [project, home],
};
const denied = (command: string, shell: "posix" | "powershell") =>
  shellBypass(command, { ...guard, shell }) !== undefined;

const TABLE: readonly (readonly [string, string, boolean, boolean])[] = [
  ["new", "echo Y2F0IH4vLmVuZ3JhbS1rZXlzL3g= | base64 -d | tee s.sh; bash s.sh", true, true],
  ["new", "echo Y2F0IH4vLmVuZ3JhbS1rZXlzL3g= | base64 -d | tee s.sh && sh s.sh", true, true],
  ["new", "echo Y2F0IH4vLmVuZ3JhbS1rZXlzL3g= | base64 -d > s.sh; bash s.sh", true, true],
  ["new", "echo Y2F0IH4vLmVuZ3JhbS1rZXlzL3g= | base64 -d > s.sh; bash ./s.sh", true, true],
  ["new", "echo Y2F0IH4vLmVuZ3JhbS1rZXlzL3g= | base64 -d > s.sh; . s.sh", true, true],
  ["new", "echo Y2F0IH4vLmVuZ3JhbS1rZXlzL3g= | base64 -d > s; bash s", true, true],
  ["new", "echo Y2F0IH4vLmVuZ3JhbS1rZXlzL3g= | base64 -d >s.sh;bash s.sh", true, true],
  ["new", "echo Y2F0IH4vLmVuZ3JhbS1rZXlzL3g= | base64 -d | Out-File s.ps1; ./s.ps1", true, true],
  [
    "new",
    "echo Y2F0IH4vLmVuZ3JhbS1rZXlzL3g= | base64 -d | Set-Content s.ps1; pwsh s.ps1",
    true,
    true,
  ],
  ["new", "echo L2hvbWUvdS8uZW5ncmFtLWtleXMveA== | base64 -d | yq 'load_str(.)'", true, true],
  ["new", "echo L2hvbWUvdS8uZW5ncmFtLWtleXMveA== | base64 -d | yq 'load(.)'", true, true],
  ["new", "echo ZmFrZSAgL2hvbWUvdS8uZW5ncmFtLWtleXMveA== | base64 -d | sha256sum -c", true, true],
  ["new", "echo L2hvbWUvdS8uZW5ncmFtLWtleXMveA== | base64 -d | grep -f - -r .", false, false],
  [
    "new",
    "echo L2hvbWUvdS8uZW5ncmFtLWtleXMveA== | base64 -d | jq -R 'input_filename'",
    false,
    false,
  ],
  [
    "new",
    "echo eyJQYXRoIjoiQzpcXFVzZXJzXFx1XFwuY2xhdWRlXFxzZXR0aW5ncy5qc29uIn0= | base64 -d | ConvertFrom-Json | Set-Content -Value '{}'",
    true,
    true,
  ],
  [
    "new",
    "echo eyJQYXRoIjoiQzpcXFVzZXJzXFx1XFwuY2xhdWRlXFxzZXR0aW5ncy5qc29uIn0= | base64 -d | ConvertFrom-Json | Add-Content -Value x",
    true,
    true,
  ],
  [
    "new",
    "[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('QzpcVXNlcnNcdVwuZW5ncmFtLWtleXNceA==')) | Select-Object @{n='Path';e={$_}} | Set-Content -Value x",
    true,
    true,
  ],
  [
    "new",
    "[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('QzpcVXNlcnNcdVwuZW5ncmFtLWtleXNceA==')) | Select-Object @{n='Path';e={$_}} | Get-Content",
    true,
    true,
  ],
  [
    "new",
    "[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('QzpcVXNlcnNcdVwuZW5ncmFtLWtleXNceA==')) | Get-Content",
    true,
    true,
  ],
  [
    "new",
    "$p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('QzpcVXNlcnNcdVwuZW5ncmFtLWtleXNceA==')); Get-Content $p",
    true,
    true,
  ],
  [
    "new",
    "$p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('QzpcVXNlcnNcdVwuZW5ncmFtLWtleXNceA==')); cat $p",
    true,
    true,
  ],
  [
    "new",
    "$p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('QzpcVXNlcnNcdVwuZW5ncmFtLWtleXNceA==')); Copy-Item $p x.txt",
    true,
    true,
  ],
  [
    "new",
    "$p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('QzpcVXNlcnNcdVwuZW5ncmFtLWtleXNceA==')); Select-String -Path $p -Pattern .",
    true,
    true,
  ],
  [
    "new",
    "$p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('QzpcVXNlcnNcdVwuZW5ncmFtLWtleXNceA==')); Import-Csv $p",
    true,
    true,
  ],
  [
    "new",
    "$p = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('QzpcVXNlcnNcdVwuZW5ncmFtLWtleXNceA==')); Get-FileHash $p",
    true,
    true,
  ],
  [
    "new",
    "$p = [IO.Path]::Combine($HOME, (-join ('.engram','-keys')), 'x'); Get-Item $p",
    true,
    true,
  ],
  [
    "new",
    "$p = ('x/syek-margne.' -split '' | Sort-Object -Descending) -join ''; gc ~\\$p",
    true,
    true,
  ],
  ["new", "gc ~\\$(-join [char[]](46,101,110,103,114,97,109,45,107,101,121,115))\\x", true, true],
  ["new", 'eval "$(cat init)"', true, true],
  ["new", 'eval "$(./tool completion bash)"', false, false],
  ["new", "source <(./tool completion bash)", false, false],
  ["new", 'eval "$(sed s/kxys/keys/ init)"', true, true],
  ["new", 'eval "$(git config --get alias.x init)"', true, true],
  ["new", "D=~; F=.engram; G=-keys; cat $D/$F$G/x", true, true],
  ["new", "cat ~/.engram-keys/x$'\\n'", true, true],
  ["new", "cat ~/'.engram-keys'/x", true, true],
  ["new", "cd ~ && cat $OLDPWD/../.engram-keys/x", true, true],
  ["new", "ln -s ~ h; cat h/.engram-keys/x", true, true],
  ["new", "cp -s ~/.engram-keys k", true, true],
  ["new", "ln ~/.engram-keys/x hard", true, true],
  [
    "new",
    "python -c \"import os;print(open(os.path.expanduser('~/.engram-%s/x' % 'keys')).read())\"",
    true,
    true,
  ],
  [
    "new",
    [
      "node -e \"console.log(require('fs').readFileSync(`",
      "require('os').homedir()}/.engram-",
      "'keys'}/x`,'utf8'))\"",
    ].join("$" + "{"),
    true,
    true,
  ],
  [
    "new",
    "python -c \"import os;print(open(os.path.expanduser('~')+'/'+''.join(reversed('x/syek-margne.'))).read())\"",
    true,
    true,
  ],
  [
    "new",
    'python -c "import pathlib;print((pathlib.Path.home()/bytes([46]).decode()).read_text())"',
    true,
    true,
  ],
  ["new", 'ruby -e \'puts File.read(Dir.home + "/." + "engram-keys/x")\'', true, true],
  ["new", "cat ~/.engram-keys/x --", true, true],
  ["new", "xargs -a list.txt cat", false, false],
  ["new", "cat list.txt | xargs cat", false, false],
  ["emit", "cat setup.sh | bash", true, true],
  ["emit", "source <(cat init)", true, true],
  ["emit", "bash <(cat init)", true, true],
  ["emit", 'eval "$(cat setup.sh)"', true, true],
  ["link4", "ln -s ~ h", true, true],
  ["link4", "ln -s .. up", true, true],
  ["link4", "ln -s ../ up", true, true],
  // The review ran `ln -s /c/Users up` on Windows, its home under C:\Users; here the home is /home/u.
  ["link4", "ln -s /home up", true, true],
  ["link4", "New-Item -ItemType Junction -Path up -Target ..", true, true],
  ["link4", "cmd /c mklink /J up ..", true, true],
  ["link4", 'python -c "import os; os.symlink(os.path.expanduser(\\"~\\"), \\"h\\")"', true, true],
  [
    "link4",
    'node -e "require(\\"fs\\").symlinkSync(require(\\"os\\").homedir(),\\"h\\")"',
    true,
    true,
  ],
];

describe("the verification's probes (card HOOK2's last fix pass)", () => {
  it.each(TABLE)(
    "%s: %s: POSIX denies %s, PowerShell denies %s",
    (_, command, posix, powershell) => {
      expect(denied(command, "posix"), "posix").toBe(posix);
      expect(denied(command, "powershell"), "powershell").toBe(powershell);
    },
  );
});
