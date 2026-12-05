// A small ZIP reader for the chat exports (card TW21): ChatGPT and Claude
// both deliver their export as a ZIP, Claude's since about August 2026 as
// ZIPs inside a ZIP. Members are read into memory, never written to disk, so
// no member path reaches the file system. Only what the exports use is
// supported: stored and deflated members in a single-disk archive. A ZIP64
// archive, an encrypted member, another compression method, a member whose
// CRC-32 does not match or that inflates past its stated size is refused
// with the reason (APPNOTE.TXT 6.3.10, sections 4.3.7, 4.3.12 and 4.3.16).
// Member names are cleaned as mohamed-chs/convoviz cleans them, ported from
// its convoviz/source.py at a3eb44d97606ddbdac3feb14124d77ac8295eed7 (MIT;
// docs/absorbed.md, card TW21): macOS resource forks and `.DS_Store` are
// skipped.
import { crc32, inflateRawSync } from "node:zlib";

/** The largest member read, uncompressed: an export's conversations file is far below it. */
export const MAX_MEMBER_BYTES = 512 * 1024 * 1024;

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipError";
  }
}

export interface ZipMember {
  /** The member's name, with forward slashes. */
  name: string;
  bytes: Uint8Array;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;

/** Whether `bytes` start as a ZIP archive does. */
export const isZip = (bytes: Uint8Array): boolean =>
  bytes.length >= 4 &&
  bytes[0] === 0x50 &&
  bytes[1] === 0x4b &&
  bytes[2] === 0x03 &&
  bytes[3] === 0x04;

/** A member name worth reading: not a folder, not a macOS resource fork or `.DS_Store`. */
const kept = (name: string) =>
  !name.endsWith("/") && !name.split("/").includes("__MACOSX") && !name.endsWith(".DS_Store");

/** The members of a ZIP archive whose names `want` accepts, read and checked. */
export function readZip(bytes: Uint8Array, want: (name: string) => boolean): ZipMember[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--)
    if (view.getUint32(i, true) === EOCD) {
      end = i;
      break;
    }
  if (end < 0)
    throw new ZipError("no end of central directory record: not a ZIP archive, or a truncated one");
  const count = view.getUint16(end + 10, true);
  const size = view.getUint32(end + 12, true);
  const offset = view.getUint32(end + 16, true);
  if (count === 0xffff || size === 0xffffffff || offset === 0xffffffff)
    throw new ZipError(
      "a ZIP64 archive, which this reader does not read; unpack it and name the conversations file",
    );
  if (view.getUint16(end + 4, true) !== 0 || view.getUint16(end + 6, true) !== 0)
    throw new ZipError("a multi-disk archive, which this reader does not read");
  const members: ZipMember[] = [];
  let at = offset;
  for (let n = 0; n < count; n++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== CENTRAL)
      throw new ZipError("a broken central directory");
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const compressed = view.getUint32(at + 20, true);
    const plain = view.getUint32(at + 24, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder("utf-8")
      .decode(bytes.subarray(at + 46, at + 46 + nameLen))
      .replaceAll("\\", "/");
    at += 46 + nameLen + extraLen + commentLen;
    if (!kept(name) || !want(name)) continue;
    if ((flags & 1) !== 0) throw new ZipError(`member ${name} is encrypted`);
    if (plain > MAX_MEMBER_BYTES)
      throw new ZipError(
        `member ${name} is ${plain} bytes, over the ${MAX_MEMBER_BYTES} this reader reads`,
      );
    if (local + 30 > bytes.length || view.getUint32(local, true) !== LOCAL)
      throw new ZipError(`member ${name} has no local header`);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + compressed);
    if (data.length !== compressed) throw new ZipError(`member ${name} is truncated`);
    let out: Uint8Array;
    if (method === 0) out = data;
    else if (method === 8) {
      try {
        out = inflateRawSync(data, { maxOutputLength: Math.max(plain, 1) });
      } catch (e) {
        throw new ZipError(
          `member ${name} does not inflate to its stated ${plain} bytes (${(e as Error).message})`,
        );
      }
    } else
      throw new ZipError(
        `member ${name} uses compression method ${method}; this reader reads stored and deflated members`,
      );
    if (out.length !== plain)
      throw new ZipError(
        `member ${name} is ${out.length} bytes, not the ${plain} its header states`,
      );
    if (crc32(out) !== crc) throw new ZipError(`member ${name} fails its CRC-32 check`);
    members.push({ name, bytes: out });
  }
  return members;
}
