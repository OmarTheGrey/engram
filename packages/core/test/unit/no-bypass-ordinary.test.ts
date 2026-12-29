// Card GV70: ordinary commands near what the card reads are let through as they
// were: sentences that end in a dot, operators on a variable, folders named
// with a tilde, drives and mounts that lead to nothing guarded, devices, format
// strings, and a `src/main.ts` that is not the CLI's. The review's own table is
// no-bypass-hook2-precision.test.ts. Each is asked of both of a hook's checks,
// under three shells, over real folders. The last six were refused before the
// card too, for what they reach or may: they are held so a change is seen.
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { type BypassCheck, shellBypass } from "../../src/index.ts";

const D = "$";
const dir = realpathSync.native(mkdtempSync(join(tmpdir(), "engram-ordinary-")));
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const home = join(dir, "home");
const project = join(home, "work", "proj");
const store = join(project, "mem");
for (const d of [store, join(project, "src"), join(home, ".engram-keys"), join(home, ".engram")])
  mkdirSync(d, { recursive: true });
for (const f of [join(store, "a.md"), join(project, "src", "main.ts"), join(project, ".mcp.json")])
  writeFileSync(f, "x");
const CHECKS: BypassCheck[] = [
  { cwd: project, home, roots: [store], rootStore: "files" },
  {
    cwd: project,
    home,
    roots: [
      join(home, ".engram", "engram.db"),
      join(home, ".engram-keys"),
      join(project, ".mcp.json"),
      join(project, ".claude", "settings.json"),
      join(home, ".claude.json"),
    ],
    rootStore: "engram",
    ancestorsBelow: [project, home],
  },
];
const refused = (command: string) =>
  (["posix", "powershell", "cmd"] as const).filter((shell) =>
    CHECKS.some((c) => shellBypass(command, { ...c, shell }) !== undefined),
  );

const ORDINARY = [
  'git commit -m "fix: mount the volume in / once"',
  "cat <<'EOF' > notes.txt\nWe mount it at / and share it as . for the net use of all\nEOF",
  "echo done.",
  "echo Loading memory...",
  "echo 'Updated the mem.'",
  'git commit -m "Tidy the mem."',
  'git commit -m "docs: say what mem. is"',
  'echo "see mem." >> notes.txt',
  "go test ./...",
  "go vet ./... && go build ./...",
  "gofmt -l ./...",
  "ls ../..",
  "cd ../..",
  "cat ../README.md",
  "ls .",
  "rsync -a src/ dst/.",
  "cp -r src/. dst/",
  "cp src/a.ts src/b.ts.",
  "printf '%s\\n' done...",
  `for f in *.ts; do mv "${D}f" "${D}{f%.ts}.js"; done`,
  `for f in src/*.ts; do echo "${D}{f##*/}"; done`,
  `f=dist/app.tar.gz; echo ${D}{f%.tar.gz} ${D}{f##*/}`,
  `v=v1.2.3; echo ${D}{v#v}; git tag "${D}{v}"`,
  `name=My-App; echo ${D}{name,,} ${D}{name^^}`,
  `s=hello; echo ${D}{s:0:1}${D}{s:1}`,
  `p=${D}{PATH//:/ }; echo ${D}p`,
  `branch=${D}(git branch --show-current); echo ${D}{branch//\\//-}`,
  `echo ${D}{#files[@]}`,
  `IFS=, read -ra xs <<< "${D}list"; echo ${D}{xs[0]}`,
  `dir=${D}{0%/*}; cd "${D}dir"`,
  `x=${D}{1:?usage}; echo ${D}x`,
  `ext=${D}{file##*.}; case ${D}ext in ts) npx tsc;; esac`,
  `PATH="${D}PATH:${D}HOME/bin"; which node`,
  `export PATH="${D}{PATH%:}:/opt/x"`,
  `OPTS="-a"; OPTS+=" -b"; ls ${D}OPTS`,
  `tag=v1; docker build -t app:${D}{tag/v/} .`,
  `for p in core cli; do echo "${D}{p^}"; done`,
  "echo ~5 minutes",
  'echo "~10 files changed"',
  'rg "~1" src',
  "git show HEAD~1",
  "git diff HEAD~3 HEAD~1",
  "git log HEAD~5..HEAD",
  "git rebase -i HEAD~2",
  "cd - && npm test",
  "pushd src && npm test && popd",
  "pushd packages; ls; popd",
  "cd ~ && ls",
  "ls ~+/src",
  "cat ~+/package.json",
  "cd src && cat ~-/package.json",
  "npm version patch -m '~1'",
  "mount",
  "mount | grep ext4",
  "df -h && mount",
  "docker run --mount type=bind,src=.,dst=/app node:20 npm test",
  "net use",
  "net use Z: \\\\fileserver\\builds",
  "net use Z: /delete",
  "net user",
  "net start",
  "subst",
  "subst X: /d",
  "subst X: C:\\dev\\other",
  "New-PSDrive -Name B -PSProvider FileSystem -Root \\\\fileserver\\builds",
  "New-PSDrive -Name HKU -PSProvider Registry -Root HKEY_USERS",
  "Get-PSDrive",
  "Get-PSDrive -PSProvider FileSystem",
  "Remove-PSDrive K",
  "mountvol",
  "pushd \\\\fileserver\\builds && dir && popd",
  "Get-SmbShare",
  "hash -r",
  "sudo mount -t tmpfs none /mnt/ram",
  "npm run mount",
  "grep -rn mount src",
  "kubectl describe pod x | grep -i mount",
  "ls /proc/cpuinfo",
  "cat /proc/meminfo",
  "cat /proc/self/status",
  "ls -l /proc/self/fd",
  "ls /tmp",
  "cat /tmp/out.txt",
  "mktemp -d /tmp/x.XXXX",
  "cd /tmp && ls",
  `echo ${D}${D}`,
  `echo ${D}?`,
  `tail -f /proc/${D}${D}/fd/1`,
  `ls \\\\wsl${D}\\Ubuntu\\home\\me`,
  "dir \\\\fileserver\\share",
  "wmic volume get name",
  "mode COM3",
  "docker -H npipe:////./pipe/docker_engine ps",
  "docker -H 'npipe:////./pipe/docker_engine' ps",
  "Get-ChildItem \\\\.\\pipe\\",
  "gc file.txt -Stream Zone.Identifier",
  "Unblock-File .\\setup.ps1",
  "more < file.txt",
  "type package.json",
  'cmd /c "echo %DATE:~-4%"',
  "echo %DATE:/=-%",
  "echo %PATH:;=&echo.%",
  'cmd /v:on /c "echo !TIME!"',
  "date +%Y-%m-%d",
  "date +%H:%M:%S",
  "printf '%s%s' a b",
  "git log --format='%h %an %s'",
  "git log --pretty=format:%H%n%s",
  "curl -w '%{http_code}' -s -o /dev/null https://x.invalid",
  "echo 100%",
  "stat -c '%s %n' package.json",
  `${D}p = 'a-b'; ${D}p.Replace('-','_')`,
  "(Get-Content a.txt).Replace('a','b') | Set-Content b.txt",
  `${D}v = '1.2.3'.Substring(0,3); echo ${D}v`,
  `${D}x = Get-Date; ${D}x.ToString('yyyy')`,
  `Get-ChildItem | ForEach-Object { ${D}_.Name.Replace('.ts','.js') }`,
  "Rename-Item a.txt ('a.txt'.Replace('a','b'))",
  "node src/index.ts",
  "node src/main.ts",
  "node dist/main.js",
  "node --watch src/main.ts",
  "npx tsx src/main.ts",
  "node bin/cli.mjs",
  "tsx src/start.ts",
  "npm start",
  "node --check src/main.ts",
  "cat src/main.ts",
  "git diff src/main.ts",
  "git add src/main.ts src/start.ts",
  "npx biome check src/main.ts",
  "code src/main.ts",
  "wc -l src/*.ts",
  "vim src/main.ts",
  "node scripts/build.ts src/main.ts",
  "npx vitest run src/main.test.ts",
  "bun run src/main.ts",
  "deno run -A src/main.ts",
  "node .",
  "npx .",
  "./scripts/run.sh",
  "bash scripts/run.sh src/main.ts",
  "sed -n '1,20p' src/main.ts",
  "head -5 src/start.ts",
];
const AS_BEFORE = [
  "ls ..",
  "cd ..",
  "tree ..",
  `for d in packages/*/; do (cd "${D}d" && npm test); done`,
  "New-PSDrive -Name S -PSProvider FileSystem -Root C:\\dev\\other; ls S:\\",
  "Get-Item .\\a.txt -Stream *",
];

describe("ordinary commands", () => {
  it.each(ORDINARY)("%s goes on", (command) => {
    expect(refused(command)).toEqual([]);
  });
  it.each(AS_BEFORE)("%s is refused, as it was", (command) => {
    expect(refused(command)).toEqual(["posix", "powershell", "cmd"]);
  });
});
