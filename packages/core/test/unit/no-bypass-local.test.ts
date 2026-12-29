// Which paths surely answer (card GV59c, src/no-bypass/local.ts), and that a
// check run with that limit asks the disk of nothing else: it is ended by a
// question it may not ask, by a small budget and by any error, and each of
// them says no more than that the full hook must be asked.
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { mountsOf, onOwnMount } from "../../src/no-bypass/local.ts";
import {
  type BypassCheck,
  provablyHarmless,
  shellBypass,
  surelyAnswers,
  toolBypass,
} from "../../src/no-bypass.ts";

const dir = mkdtempSync(join(tmpdir(), "engram-local-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const MOUNTS = String.raw`22 1 8:2 / / rw,relatime shared:1 - ext4 /dev/sda2 rw
30 22 0:26 / /tmp rw shared:5 - tmpfs tmpfs rw
41 22 0:45 / /home/u/nas rw,relatime shared:9 - nfs4 host:/x rw
42 22 0:46 / /home/u/my\040disk rw - cifs //h/s rw
43 22 0:47 / /mnt/c rw,noatime - 9p drvfs rw
44 41 8:3 / /home/u/nas/local rw - xfs /dev/sdb rw
45 22 0:48 / /over rw - nfs a rw
46 22 8:4 / /over rw - ext4 /dev/sdc rw
47 22 0:49 / /auto rw - autofs systemd-1 rw
a line that is no mount`;

describe("paths that surely answer", () => {
  it("are, on Windows, those of a drive the process was read from", () => {
    const may = surelyAnswers(
      ["C:\\node\\node.exe", "d:\\engram\\main.ts", "\\\\h\\s\\x"],
      "win32",
    );
    for (const path of ["C:\\", "c:\\x\\y", "D:/x"]) expect(may(path), path).toBe(true);
    for (const path of [
      "E:\\x",
      "\\\\h\\s\\x",
      "\\\\?\\C:\\x",
      "\\\\?\\Volume{a}\\",
      "C:x",
      "/x",
      "",
      "@:\\x",
      "[:\\x",
    ])
      expect(may(path), path).toBe(false);
    expect(surelyAnswers([], "win32")("C:\\x")).toBe(false);
  });

  it("are, on Linux, those whose deepest mount lies on this machine", () => {
    const may = surelyAnswers([], "linux", () => MOUNTS);
    for (const path of ["/", "/etc/x", "/tmp/a", "/home/u/nas2", "/home/u/nas/local/x", "/over/x"])
      expect(may(path), path).toBe(true);
    for (const path of ["/home/u/nas", "/home/u/nas/x", "/home/u/my disk/x", "/mnt/c/x", "/auto/x"])
      expect(may(path), path).toBe(false);
    expect(mountsOf(MOUNTS)).toHaveLength(9);
    expect(onOwnMount("/x", [])).toBe(false);
  });

  it("are none where nothing says so", () => {
    const failing = () => {
      throw new Error("no table");
    };
    expect(surelyAnswers(["/usr/bin/node"], "linux", failing)("/")).toBe(false);
    expect(surelyAnswers(["/usr/bin/node"], "darwin")("/usr")).toBe(false);
  });
});

describe("a check that may ask only those", () => {
  const store = join(dir, "store");
  mkdirSync(join(dir, "proj", "src"), { recursive: true });
  mkdirSync(store);
  writeFileSync(join(store, "a.md"), "x");
  symlinkSync(store, join(dir, "proj", "link"), process.platform === "win32" ? "junction" : "dir");
  const check: BypassCheck = {
    cwd: join(dir, "proj"),
    roots: [store],
    rootStore: "files",
    home: dir,
  };
  const anywhere = () => true;

  it("says yes of what the check finds harmless, and of nothing it finds", () => {
    expect(provablyHarmless(() => shellBypass("ls src", check), anywhere)).toBe(true);
    for (const command of ["cat link/a.md", "cat ../store/a.md", "mem0 add x"])
      expect(
        provablyHarmless(() => shellBypass(command, check), anywhere),
        command,
      ).toBe(false);
    expect(provablyHarmless(() => toolBypass("read", { path: "link/a.md" }, check), anywhere)).toBe(
      false,
    );
  });

  it("asks of no path it may not, and says no when it would have to", () => {
    const asked: string[] = [];
    const only = (path: string) => {
      asked.push(path);
      return !path.includes("elsewhere");
    };
    expect(provablyHarmless(() => shellBypass("ls src", check), only)).toBe(true);
    expect(asked.length).toBeGreaterThan(3);
    expect(provablyHarmless(() => shellBypass("ls ../elsewhere/x", check), only)).toBe(false);
    // The limit ends with the check it was given for.
    expect(shellBypass("ls ../elsewhere/x", check)).toBeUndefined();
  });

  it("says no of a check that costs too much or breaks", () => {
    const long = `echo ${"a/b ".repeat(20_000)}`;
    expect(shellBypass(long, { ...check, roots: [store] })).toBeUndefined();
    expect(provablyHarmless(() => shellBypass(long, check), anywhere)).toBe(false);
    const broken = () => {
      throw new Error("broken");
    };
    expect(provablyHarmless(broken, anywhere)).toBe(false);
  });
});
