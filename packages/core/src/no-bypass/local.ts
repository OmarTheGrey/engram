// Which paths surely answer (card GV59c). Asking the disk may hold a process
// for longer than a hook has: a mapped drive or a mounted share whose host has
// gone. So the hook is two processes, one of which can end the other (card
// GV65's review). A check run in the one a harness waits for may therefore ask
// only what cannot hold it. That is said here from what is already known, and
// nothing is asked to find it out:
//
//   - on Windows, a drive this very process was read from, by its files' real
//     paths, which name a share and no drive for one mapped to another machine.
//     If that drive does not answer, no hook of any form would have started;
//   - on Linux, a path whose mount the kernel's own table gives a file system
//     that lies on this machine. The table is read from /proc, which asks no
//     file system;
//   - elsewhere (macOS has no such table) nothing is known, so nothing is asked.
import { readFileSync } from "node:fs";

/** File systems that lie on this machine's own disks or in its memory. */
const ON_THIS_MACHINE = new Set([
  "bcachefs",
  "btrfs",
  "erofs",
  "exfat",
  "ext2",
  "ext3",
  "ext4",
  "f2fs",
  "jfs",
  "ntfs3",
  "overlay",
  "ramfs",
  "squashfs",
  "tmpfs",
  "vfat",
  "xfs",
  "zfs",
]);

/** The mounts of a Linux `mountinfo` text: each folder and whether its file system is this machine's, the last to be mounted first. */
export function mountsOf(text: string): { at: string; own: boolean }[] {
  const mounts: { at: string; own: boolean }[] = [];
  for (const line of text.split("\n")) {
    const words = line.split(" ");
    // The optional fields end at a dash, and the file system's name comes next.
    const dash = words.indexOf("-", 6);
    const at = words[4];
    if (at === undefined || dash < 0) continue;
    mounts.unshift({
      // A space, a tab, a newline and a backslash are written as three octal digits.
      at: at
        .split("\\")
        .map((part, i) =>
          i === 0
            ? part
            : String.fromCharCode(Number.parseInt(part.slice(0, 3), 8)) + part.slice(3),
        )
        .join(""),
      own: ON_THIS_MACHINE.has(words[dash + 1] ?? ""),
    });
  }
  return mounts;
}

const holds = (folder: string, path: string) =>
  folder === "/" || path === folder || path.startsWith(`${folder}/`);

/** Whether an absolute path surely answers, by what `mounts` say of the deepest mount it lies in. */
export function onOwnMount(path: string, mounts: readonly { at: string; own: boolean }[]): boolean {
  let deepest: { at: string; own: boolean } | undefined;
  for (const m of mounts)
    if (holds(m.at, path) && (deepest === undefined || m.at.length > deepest.at.length))
      deepest = m;
  return deepest?.own === true;
}

/** The drive a Windows path begins with, in upper case; undefined for any other path. */
const driveOf = (path: string): string | undefined => {
  const c = path.charCodeAt(0) & ~32;
  return c >= 65 && c <= 90 && path[1] === ":" && (path[2] === "\\" || path[2] === "/")
    ? String.fromCharCode(c)
    : undefined;
};

/**
 * Whether an absolute path surely answers, for a process that was read from
 * `readFrom` (the real paths of its program and its own code). Links are not
 * looked through here: canonical asks about where each one leads by itself.
 */
export function surelyAnswers(
  readFrom: readonly string[],
  platform: string = process.platform,
  mountinfo: () => string = () => readFileSync("/proc/self/mountinfo", "utf8"),
): (path: string) => boolean {
  if (platform === "win32") {
    const drives = new Set(readFrom.map(driveOf).filter((d) => d !== undefined));
    return (path) => {
      const drive = driveOf(path);
      return drive !== undefined && drives.has(drive);
    };
  }
  if (platform !== "linux") return () => false;
  let mounts: { at: string; own: boolean }[];
  try {
    mounts = mountsOf(mountinfo());
  } catch {
    return () => false;
  }
  return (path) => onOwnMount(path, mounts);
}
