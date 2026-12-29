// Which machine a path names (card GV65's review). A Windows path may begin
// with a host, `\\host\share\x`, and asking the disk for one on a host that
// does not answer took 21 seconds, longer than a check may take for a few of
// them; so may a path under `/net`, where Linux and macOS mount a host's
// folders as they are named. Such a path is judged by its text. Only this
// machine's own names reach its own disk, so only they are read as it.
import { hostname, networkInterfaces } from "node:os";

/**
 * The names of this machine's loopback address in a UNC path: `localhost`,
 * any 127.0.0.0/8 address (in full or short dotted form, `127.1`), IPv6's
 * `[::1]` (any spelling of its zeros) and its UNC literal
 * `0--1.ipv6-literal.net` (card RV3, RV-ADP-7).
 */
export const LOOPBACK_HOST =
  "(?:localhost|127(?:\\.\\d{1,3}){1,3}|\\[(?:0{0,4}:){1,7}:?0{0,3}1\\]|(?:0{0,4}-){1,7}-?0{0,3}1\\.ipv6-literal\\.net)";
const LOOPBACK = new RegExp(`^${LOOPBACK_HOST}$`, "i");

/** `\\?\UNC\` and `\\.\UNC\`: the device namespace's spelling of `\\`. */
export const DEVICE_UNC = /^[\\/]{2}[?.][\\/]unc[\\/]/i;

/** The Linux subsystem's share on Windows: this machine's, though it may have to be started to answer. */
export const isWslHost = (host: string): boolean => /^wsl(?:\$|\.localhost)$/i.test(host);

/** A host as a URL's own rules spell it: any form of an address as one, no case, no zone, no last dot. */
function spelled(host: string): string | undefined {
  let name = host.toLowerCase().replace(/\.$/, "");
  const literal = /^([0-9a-f-]+)(?:s[^.]*)?\.ipv6-literal\.net$/.exec(name);
  if (literal !== null) name = `[${(literal[1] as string).replaceAll("-", ":")}]`;
  name = name.replace(/^\[([^\]%]*)%[^\]]*\]$/, "[$1]");
  // A share may name a port or a user (`host@8080`), which is no machine's own disk.
  if (name.length > 255 || /[@/?#\\]/.test(name)) return undefined;
  try {
    return new URL(`http://${name}/`).hostname;
  } catch {
    return undefined;
  }
}

let addresses: Set<string> | undefined;
/** The machine's own addresses, asked of the system once and only when a path names one. */
const ownAddresses = () => {
  addresses ??= new Set(
    Object.values(networkInterfaces()).flatMap((list) =>
      (list ?? []).map((a) => spelled(a.family === "IPv6" ? `[${a.address}]` : a.address) ?? ""),
    ),
  );
  return addresses;
};

const known = new Map<string, boolean>();
/**
 * Whether `host` is this machine: a loopback name or address, in any
 * spelling; the machine's own name, alone or with a domain after it; or an
 * address of one of its network interfaces. Another name that a network's
 * directory gives this machine is not known here (ADR 0014's stated limit).
 */
export function isThisMachine(host: string): boolean {
  if (LOOPBACK.test(host)) return true;
  let own = known.get(host);
  if (own === undefined) {
    const name = spelled(host);
    const names = [hostname(), process.env.COMPUTERNAME ?? ""]
      .filter((n) => n !== "")
      .map((n) => (n.split(".")[0] as string).toLowerCase());
    own =
      name !== undefined &&
      !isWslHost(host) &&
      (/^(?:localhost|.+\.localhost|127\.[\d.]+|\[::1\]|\[::ffff:7f.*\])$/.test(name) ||
        (/^(?:\[.*\]|[\d.]+)$/.test(name)
          ? ownAddresses().has(name)
          : names.includes(name.split(".")[0] as string)));
    if (known.size > 1_000) known.clear();
    known.set(host, own);
  }
  return own;
}

/**
 * The host an absolute path names, in lower case, or undefined for a path on
 * this machine's own disk. A device path that goes round the `UNC` name to
 * the network's own drivers is on a host called `globalroot`, and one that
 * names no drive and no volume (`\\.\COM3`, `\\.\pipe\x`) on one called
 * `device`: it holds no file, and a port may not answer (card GV70).
 */
export function hostOf(path: string, platform: string = process.platform): string | undefined {
  if (platform !== "win32") {
    const mounted = /^\/(?:net|Network\/Servers)\/([^/]+)/.exec(path);
    return mounted === null ? undefined : (mounted[1] as string).toLowerCase();
  }
  if (!/^[\\/]{2}/.test(path)) return undefined;
  const plain = path.replace(DEVICE_UNC, "\\\\");
  const host = (/^[\\/]{2}([^\\/]*)/.exec(plain)?.[1] ?? "").toLowerCase();
  if (host !== "?" && host !== ".") return host;
  if (
    /^.{4}globalroot[\\/]/i.test(plain) &&
    /[\\/](?:mup|[^\\/]*redirector)(?:[\\/]|$)/i.test(plain)
  )
    return "globalroot";
  const first = plain
    .slice(4)
    .split(/[\\/]+/)
    .find((n) => !/^(?:globalroot|device|global|global\?\?|\?\?|dosdevices)?$/i.test(n));
  return /^(?:[a-z]:$|volume\{|harddisk)/i.test(first ?? "") ? undefined : "device";
}
