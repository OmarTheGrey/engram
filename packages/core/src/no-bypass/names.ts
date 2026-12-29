// The other names one file has (card GV70, an amendment of ADR 0014). A path
// is compared with what is guarded by its text, and by its real path where
// the disk knows it as Node asks for it. Windows, and Git Bash on it, open a
// file by names that neither shows: a dot or a space at the end of a name is
// dropped, a stream named in full is the file itself, the device namespace
// leads to a drive by several ways or to a volume that says no letter, and
// `/proc` holds the drives and a process's own folder. `otherNames` gives the
// plain path each of them stands for, by its text alone: nothing is asked of
// the disk, and a volume whose letter the path does not say is read as each
// drive that matters.
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { spend } from "./cost.ts";

/** What a path is read against. */
export interface Place {
  /** The folder the path is relative to. */
  cwd: string;
  home: string;
  /** What is guarded: a volume with no letter is read as the drive of each. */
  roots?: readonly string[];
  platform?: string;
}

/** What stands for a value or a segment the check does not know (computed.ts). */
const UNTOLD = /^[\uE000\uE001]*$/;

/**
 * `name` without the dots and spaces at its end, which Windows drops. One of
 * dots alone (`...`), or of dots after what the check does not know
 * (`$f.`), is itself: nothing is left of it that names a file.
 */
function trimmed(name: string): string {
  let end = name.length;
  while (end > 0 && (name[end - 1] === "." || name[end - 1] === " ")) end--;
  const left = name.slice(0, end);
  return UNTOLD.test(left) ? name : left;
}

/** `name` without a stream named with its type (`a.md::$DATA`, `mem:$I30:$INDEX_ALLOCATION`): the file or folder itself. */
function unstreamed(name: string): string {
  if (!name.includes(":$")) return name;
  const [file, stream, type] = name.split(":");
  return file !== "" && stream !== undefined && type?.startsWith("$") === true
    ? (file as string)
    : name;
}

/** A path as Windows reads the names in it, each trimmed; the same text when nothing is dropped. */
export function windowsPath(path: string): string {
  if (!/[. ](?:[\\/]|$)|:\$/.test(path)) return path;
  spend(2 * path.length);
  return path
    .split(/([\\/])/)
    .map((part, i) => (i % 2 === 1 ? part : trimmed(unstreamed(part))))
    .join("");
}

/** The prefixes of the device namespace, `\\?\`, `\\.\` and the older `\??\`, and what follows. */
const DEVICE = /^(?:\\\\[?.]|\\\?\?)\\+(.*)$/s;
/** What stands before a device's own name in the namespace's full paths. */
const ROOTS = /^(?:globalroot|device|global|global\?\?|\?\?|dosdevices)$/i;
/** A part of a disk, named below it: `Harddisk0\Partition3`, `multi(0)disk(0)rdisk(0)partition(3)`. */
const PARTITION = /^partition\d|^multi\(/i;
/** The network's own drivers, by which a share is reached without `\\`. */
const NETWORK = /^(?:mup|.*redirector|unc)$/i;

/**
 * What a path of the device namespace leads to: a drive (`\\?\C:\x`,
 * `\\.\Global\C:\x`, `\\?\GLOBALROOT\DosDevices\C:\x`), a share
 * (`\\?\GLOBALROOT\Device\Mup\host\share\x`), or anything else with a path
 * below it, read as a volume with no letter: as each of `drives`. Which
 * device names are volumes is not a list that can be kept (`BootPartition`,
 * `HarddiskVolumeShadowCopy8`, a link an administrator made), and one that is
 * none has nothing below it that names a guarded folder.
 */
function devicePaths(path: string, drives: () => Iterable<string>): string[] {
  const inside = DEVICE.exec(path)?.[1];
  if (inside === undefined) return [];
  const names: string[] = [];
  for (const name of inside.split(/\\+/))
    if (name === "..") names.pop();
    else if (name !== "" && name !== ".") names.push(name);
  const after = (i: number) => names.slice(i + 1).join("\\");
  const letter = names.findIndex((n) => /^[A-Za-z]:$/.test(n));
  if (letter >= 0) return [`${names[letter]}\\${after(letter)}`];
  const network = names.findIndex((n) => NETWORK.test(n));
  if (network >= 0) {
    const share = names.slice(network + 1).filter((n) => !n.startsWith(";"));
    return share.length < 2 ? [] : [`\\\\${share.join("\\")}`];
  }
  let device = 0;
  while (device < names.length - 1 && ROOTS.test(names[device] as string)) device++;
  const partition = names.findLastIndex((n) => PARTITION.test(n));
  const below = after(Math.max(device, partition));
  // `\\?\GLOBALROOT\SystemRoot\..\Users`: `..` took the device's own name away.
  const all = names.slice(device).join("\\");
  const paths = new Set(inside.includes("..") ? [below, all] : [below]);
  paths.delete("");
  return [...drives()].flatMap((d) => [...paths].map((p) => `${d}\\${p}`));
}

/** The drives of the folders a path is read against, as `C:`. */
function drivesOf(place: Place): Set<string> {
  const drives = new Set<string>();
  for (const folder of [place.cwd, place.home, ...(place.roots ?? [])]) {
    const letter = /^([A-Za-z]):/.exec(folder)?.[1];
    if (letter !== undefined) drives.add(`${letter.toUpperCase()}:`);
  }
  return drives;
}

/** Linux's and Git Bash's `/proc` for a process's own folder and root, and what is below. */
const PROCESS = /^\/proc\/(?:self|thread-self|\d+)\/(cwd|root)(?=\/|$)(.*)$/s;

/**
 * The plain paths `path` may stand for besides itself; none for most. Every
 * surface that asks whether a path is guarded asks it of these too
 * (paths.ts, resolveToolPath).
 */
export function otherNames(path: string, place: Place): string[] {
  const windows = (place.platform ?? process.platform) === "win32";
  if (!windows && !path.startsWith("/proc/")) return [];
  spend(4 * path.length);
  const out: string[] = [];
  const seen = new Set([path]);
  const add = (name: string) => {
    if (seen.has(name) || seen.size > 32) return;
    seen.add(name);
    out.push(name);
  };
  const read = (name: string) => {
    // Bash's own paths: `/proc/self/cwd/x`, `/proc/self/root/c/x`, `/dev/../c/x`.
    if (name.startsWith("/") && !name.startsWith("//")) {
      const plain = posix.normalize(name);
      const own = PROCESS.exec(plain);
      if (own !== null) add(own[1] === "cwd" ? join(place.cwd, own[2] as string) : own[2] || "/");
      if (windows) {
        if (plain !== name) add(plain);
        if (plain.startsWith("/proc/cygdrive/")) add(plain.slice("/proc".length));
        if (plain.startsWith("/proc/sys/"))
          add(`\\\\?\\GLOBALROOT\\${plain.slice("/proc/sys/".length).replaceAll("/", "\\")}`);
        if (plain.startsWith("/tmp/")) add(join(tmpdir(), plain.slice("/tmp/".length)));
      }
    }
    if (!windows) return;
    // PowerShell's name for the file system before a path of it.
    const provider = /^(?:microsoft\.powershell\.core[\\/])?filesystem::(.+)$/is.exec(name);
    if (provider !== null) add(provider[1] as string);
    const back = name.replaceAll("/", "\\");
    // `\\;LanmanRedirector\host\share\x`: the network driver to ask, named before the host.
    const driver = /^\\\\;[^\\]*\\+(.+)$/s.exec(back);
    if (driver !== null) add(`\\\\${driver[1]}`);
    for (const p of devicePaths(back, () => drivesOf(place))) add(p);
    // A bare name is a word before it is a path: its caller says when it is one.
    if (/[\\/]/.test(name)) add(windowsPath(name));
  };
  read(path);
  for (let i = 0; i < out.length; i++) read(out[i] as string);
  return out;
}
