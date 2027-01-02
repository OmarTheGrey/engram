// What the shell and path checks ask of the disk (card GV65's review): nothing
// of another host, one question a name and folder for a whole tool call, and
// each charged, so the budget ends what the disk would hold up. Counted, not
// timed. And which paths are this machine's own, by whatever name.
import { mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { hostname, networkInterfaces } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { tempFolder } from "../../../../scripts/test/temp.ts";
import { shellBypass, toolBypass, uncDrivePath, wholeCall } from "../../src/index.ts";
import { lastSpent, STEP_BUDGET } from "../../src/no-bypass/cost.ts";
import { hostOf, isThisMachine } from "../../src/no-bypass/hosts.ts";
import { lastDiskCalls } from "../../src/no-bypass/paths.ts";

const WINDOWS = process.platform === "win32";
const dir = realpathSync.native(tempFolder("engram-disk-"));
mkdirSync(join(dir, "mem"));
writeFileSync(join(dir, "mem", "a.md"), "a memory");
afterAll(() => rmSync(dir, { recursive: true, force: true }));
const ROOTS = [
  join(dir, "mem"),
  ...Array.from({ length: 16 }, (_, i) => join(dir, "home", ".x", `k${i}`)),
];
const check = { cwd: dir, home: join(dir, "home"), roots: ROOTS, rootStore: "files" };
/** How often the disk was asked while `run` ran, and what it found. */
const counted = (run: () => ReturnType<typeof shellBypass>) => {
  const found = wholeCall({ command: "x", store: "engram" }, check, run);
  return { found, calls: lastDiskCalls() };
};

describe("another host is never asked", () => {
  // TEST-NET addresses (RFC 5737): on Windows each took 21 seconds not to answer.
  const far = (n: number) =>
    Array.from({ length: n }, (_, i) => `//192.0.2.${i + 1}/a/x`).join(" ");
  it.runIf(WINDOWS)(
    "so a command that names 200 asks the disk what one that names none asks",
    () => {
      const none = counted(() => shellBypass("cat b.md", check));
      const many = counted(() => shellBypass(`cat ${far(200)} b.md`, check));
      expect(none.found).toBeUndefined();
      expect(many.found).toBeUndefined();
      // The words themselves are also looked for in the folder; no path on a host is.
      expect(many.calls).toBeLessThanOrEqual(none.calls + 2);
      expect(counted(() => shellBypass(`cat ${far(3)} mem/a.md`, check)).found?.route).toBe("path");
      expect(counted(() => shellBypass("cat //192.0.2.9/a/*/x", check)).found).toBeUndefined();
      const paths = Array.from({ length: 200 }, (_, i) => `\\\\192.0.2.${i}\\a\\x`);
      expect(counted(() => toolBypass("mcp__x__read", { paths }, check)).calls).toBeLessThan(80);
    },
  );

  it("nor through a link, whose own words say where it leads", () => {
    const target = WINDOWS ? "\\\\192.0.2.40\\a" : "/net/192.0.2.40/a";
    try {
      symlinkSync(target, join(dir, "far"), "dir");
    } catch {
      return; // Windows without the right to make a link.
    }
    const { found, calls } = counted(() => shellBypass("cat far/x far/y far/*", check));
    expect(found).toBeUndefined();
    expect(calls).toBeLessThan(80);
  });

  it("unless a store lies on it, which is then compared by the same words", () => {
    const store = WINDOWS ? "\\\\localhost\\none-such\\mem" : "/net/none-such/mem";
    const at = { ...check, roots: [store] };
    expect(toolBypass("read", { path: `${store}/a.md` }, at)?.route).toBe("path");
    expect(toolBypass("read", { path: `${store}2/a.md` }, at)).toBeUndefined();
  });
});

describe("one question a name, for a whole call", () => {
  const files = Array.from({ length: 150 }, (_, i) => `src/d${i}/f.ts`);
  it("150 paths in one tool call", () => {
    const { found, calls } = counted(() =>
      toolBypass("mcp__x__read", { paths: [...files, "mem/a.md"] }, check),
    );
    expect(found).toMatchObject({ route: "path" });
    // It was some 790 a path. One missing folder answers for all of them.
    expect(calls).toBeLessThan(80);
    expect(lastSpent() / STEP_BUDGET).toBeLessThan(0.1);
  });

  it("150 calls of one path each, as a patch is read", () => {
    const { calls } = counted(() => {
      for (const path of files) {
        const found = toolBypass("apply_patch", { file_path: path }, check);
        if (found !== undefined) return found;
      }
      return undefined;
    });
    expect(calls).toBeLessThan(80);
  });

  it("a path deeper than any disk holds", () => {
    const { found, calls } = counted(() =>
      toolBypass("read", { path: `./${"a/".repeat(30_000)}x` }, check),
    );
    expect(found).toBeUndefined();
    expect(calls).toBeLessThan(80);
  });

  it("each is charged: past the budget the call is refused, not carried on", () => {
    const paths = Array.from({ length: 60_000 }, (_, i) => `f${i}.ts`);
    const { found, calls } = counted(() => toolBypass("mcp__x__read", { paths }, check));
    expect(found?.route).toBe("unread");
    expect(calls).toBeLessThan(50_000);
  });
});

describe("this machine by any name", () => {
  const address = Object.values(networkInterfaces())
    .flat()
    .find((a) => a?.family === "IPv4" && !a.internal)?.address;
  const OWN = [
    "localhost",
    "LOCALHOST",
    "localhost.",
    "x.localhost",
    "127.0.0.1",
    "127.1",
    "127.9.8.7",
    "2130706433",
    "0x7f000001",
    "0177.0.0.1",
    "[::1]",
    "[0:0:0:0:0:0:0:1]",
    "[::1%5]",
    "[::ffff:127.0.0.1]",
    "0--1.ipv6-literal.net",
    "--1.ipv6-literal.net",
    "--1s5.ipv6-literal.net",
    hostname(),
    hostname().toUpperCase(),
    `${hostname().split(".")[0]}.corp.example`,
    ...(address === undefined ? [] : [address]),
  ];
  const drive = "C:\\x\\y";
  it.each(OWN)("%s", (host) => {
    expect(isThisMachine(host)).toBe(true);
    for (const start of ["\\\\", "\\\\?\\UNC\\", "\\\\.\\UNC\\", "//"])
      expect(uncDrivePath(`${start}${host}\\C$\\x\\y`)).toBe(drive);
    expect(uncDrivePath(`\\\\${host}\\ADMIN$\\y`)).toBe(
      join(process.env.SystemRoot ?? "C:\\Windows", "y"),
    );
    expect(uncDrivePath(`\\\\${host}\\work\\y`)).toBeUndefined();
  });
  it("and its devices and the Linux subsystem's share", () => {
    for (const path of [
      "\\\\?\\C:\\x\\y",
      "\\\\.\\C:\\x\\y",
      "//?/c:/x/y",
      "\\\\wsl$\\Ubuntu\\mnt\\c\\x\\y",
      "//wsl.localhost/Debian/mnt/c/x/y",
    ])
      expect(uncDrivePath(path)).toBe(drive);
    expect(uncDrivePath("\\\\wsl$\\Ubuntu\\home\\me")).toBeUndefined();
  });
  it("another machine is another", () => {
    for (const host of [
      "fileserver",
      "192.0.2.30",
      "[2001:db8::1]",
      "localhost@80",
      "127.0.0.1.example.com",
      "localhost.example.com",
      "",
    ]) {
      expect(isThisMachine(host)).toBe(false);
      expect(uncDrivePath(`\\\\${host}\\C$\\x`)).toBeUndefined();
    }
    expect(hostOf("\\\\FileServer\\a", "win32")).toBe("fileserver");
    expect(hostOf("\\\\?\\UNC\\fileserver\\a", "win32")).toBe("fileserver");
    expect(hostOf("\\\\?\\GLOBALROOT\\Device\\Mup\\fileserver\\a", "win32")).toBe("globalroot");
    expect(hostOf("/net/fileserver/a", "linux")).toBe("fileserver");
    // A device that holds no file is not asked: a serial port held the check for minutes (card GV70).
    for (const device of ["\\\\.\\COM3", "\\\\.\\pipe\\x", "\\\\?\\GLOBALROOT\\Device\\Serial0"])
      expect(hostOf(device, "win32")).toBe("device");
    for (const own of ["C:\\x", "\\\\?\\C:\\x", "\\\\?\\GLOBALROOT\\Device\\HarddiskVolume3\\x"])
      expect(hostOf(own, "win32")).toBeUndefined();
    expect(hostOf("/home/me", "linux")).toBeUndefined();
  });
});

describe("a check that breaks has not found the call harmless", () => {
  it("any error in it is a refusal", () => {
    const call = { command: "x", store: "engram" };
    const broken = () => {
      throw new SyntaxError("a pattern too large");
    };
    expect(wholeCall(call, check, broken)).toEqual({ ...call, route: "unread" });
  });
  it("a file name too large for a pattern of its own", () => {
    const command = `base64 -d x > ${"a".repeat(60_000)}; sh a`;
    expect(shellBypass(command, check)?.route).toMatch(/^(unread|path)$/);
  });
  it("naming a variable the check holds is still its caller's mistake", () => {
    expect(() => shellBypass("ls", { ...check, vars: { HOME: "/x" } })).toThrow(/HOME/);
  });
});
