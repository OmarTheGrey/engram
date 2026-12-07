// What a SQLite database file's own bytes may still hold that its rows do not
// (card E9.14's fix pass, finding E9.14-5): a page on the freelist, a freed
// block inside a b-tree page, fragmented bytes, or non-zero bytes in a page's
// unallocated space are where an UPDATE or DELETE leaves the old cell's bytes
// (card X19 measured erased content there, research/results/h3-erasure-residue.json).
// A file with none of them, and an empty write-ahead log, holds no bytes but
// its live cells: what `PRAGMA secure_delete = ON`, `VACUUM` and
// `PRAGMA wal_checkpoint(TRUNCATE)` leave (measured by the receipt's tests;
// VACUUM without secure_delete leaves non-zero slack in rebuilt pages). Pure: the caller reads the bytes; nothing here opens the database.
//
// The layout is SQLite's file format (https://www.sqlite.org/fileformat2.html):
// the page size at offset 16 (1 meaning 65536), the freelist's page count at
// offset 36, and per b-tree page a header (at offset 100 on page 1) of its
// type (2, 5, 10 or 13), the first freeblock, the cell count, the start of
// the cell content area (0 meaning 65536) and the fragmented byte count, then
// the cell pointer array; the unallocated space lies between the array and the
// content area. A freeblock whose body is all zero bytes (as `secure_delete`
// leaves it) holds nothing and is not counted. Overflow, freelist and pointer-map pages are not b-tree pages
// and are not read here (a file with a freelist already fails).
//
// What it does not read (card E9.14's verification, E914V-4): overflow pages,
// freelist trunk and leaf pages reused as overflow pages, and pointer-map
// pages are not b-tree pages, so old bytes left in the unused tail of a
// reused overflow page are not seen. A search for such a file (a redacted row
// spanning pages, its freed pages consumed by later writes; 300 seeded random
// workloads at page sizes 512, 1024 and 4096) found none that scans clean
// with a canary left: a reused page's leaf-side bytes trip the unallocated
// check first. The receipt states the gap among what it cannot prove.
//
// The schema table (card TW11's finding): its b-tree is rooted at page 1 and
// holds only the database's own DDL, never a row's content. Once it spans
// more than one leaf (the tenth migration's table tipped it), VACUUM's
// rebuild of it leaves stale cell pointers, offsets of two bytes each, in a
// leaf's unallocated space (with stale schema text), which `secure_delete`
// does not zero and a second VACUUM leaves as it was. Such a page is
// counted apart (`schema_unallocated_pages`) and reported as what it is,
// not as slack where erased content can lie, but only when its unallocated
// space holds nothing else (card TW11's review, F4): a run of stale cell
// pointers right after the pointer array, then only byte runs that occur in
// the live schema's own cells. Any other byte there (a page once a dropped
// table's, say) makes it a dirty page as any other. Its freeblocks and
// fragments are counted as slack, and every other page is read as before.
import type { Db } from "../db/db.ts";

/** What the scan found, by kind; `clean` only when every count is zero and the file is a SQLite database. */
export interface SqliteSlack {
  clean: boolean;
  /** Why the bytes could not be read as a SQLite database, or null. */
  unreadable: string | null;
  pages: number;
  freelist_pages: number;
  /** B-tree pages with a freeblock holding a non-zero byte past its header. */
  freeblock_pages: number;
  /** B-tree pages with fragmented free bytes. */
  fragmented_pages: number;
  /** B-tree pages whose unallocated space holds a non-zero byte. */
  dirty_unallocated_pages: number;
  /** Pages of the schema table's b-tree whose unallocated space holds a non-zero byte: DDL, never a row, so not slack. */
  schema_unallocated_pages: number;
  /** Bytes in the write-ahead log. */
  wal_bytes: number;
}

const MAGIC = "SQLite format 3\u0000";
const BTREE = new Set([2, 5, 10, 13]);

/** The slack of a SQLite file and its write-ahead log (absent or empty when `wal` is undefined or zero bytes). */
export function sqliteSlack(file: Uint8Array, wal?: Uint8Array): SqliteSlack {
  const out: SqliteSlack = {
    clean: false,
    unreadable: null,
    pages: 0,
    freelist_pages: 0,
    freeblock_pages: 0,
    fragmented_pages: 0,
    dirty_unallocated_pages: 0,
    schema_unallocated_pages: 0,
    wal_bytes: wal?.byteLength ?? 0,
  };
  const b = Buffer.from(file.buffer, file.byteOffset, file.byteLength);
  if (b.length < 100 || b.subarray(0, 16).toString("latin1") !== MAGIC) {
    out.unreadable = "the file is not a SQLite database";
    return out;
  }
  const raw = b.readUInt16BE(16);
  const size = raw === 1 ? 65536 : raw;
  if (size < 512 || (size & (size - 1)) !== 0 || b.length % size !== 0) {
    out.unreadable = "the file's page size does not divide it";
    return out;
  }
  const reserved = b[20] as number;
  out.pages = b.length / size;
  out.freelist_pages = b.readUInt32BE(36);
  const schema = schemaPages(b, size, out.pages);
  // The live schema's own bytes, read once and only when a schema page needs them.
  let text: string | undefined;
  const schemaText = () => {
    text ??= liveSchemaBytes(b, size, schema, reserved);
    return text;
  };
  for (let page = 1; page <= out.pages; page++) {
    const start = (page - 1) * size;
    const h = start + (page === 1 ? 100 : 0);
    const type = b[h] as number;
    if (!BTREE.has(type)) continue;
    const freeblock = b.readUInt16BE(h + 1);
    const cells = b.readUInt16BE(h + 3);
    const content = b.readUInt16BE(h + 5) || 65536;
    const fragmented = b[h + 7] as number;
    const header = type === 2 || type === 5 ? 12 : 8;
    // A freeblock is slack only when it holds a non-zero byte after its
    // four-byte header (next block, size): `secure_delete` zeroes the rest.
    let fb = freeblock;
    for (let hops = 0; fb !== 0 && hops < size / 4; hops++) {
      if (fb < 4 || fb + 4 > size) {
        out.freeblock_pages++;
        break;
      }
      const next = b.readUInt16BE(start + fb);
      const length = b.readUInt16BE(start + fb + 2);
      const end = Math.min(start + fb + length, start + size);
      let dirty = false;
      for (let i = start + fb + 4; i < end; i++)
        if (b[i] !== 0) {
          dirty = true;
          break;
        }
      if (dirty) {
        out.freeblock_pages++;
        break;
      }
      fb = next;
    }
    if (fragmented !== 0) out.fragmented_pages++;
    const from = h + header + 2 * cells;
    const to = Math.min(start + content, start + size - reserved);
    for (let i = from; i < to; i++)
      if (b[i] !== 0) {
        if (schema.has(page) && staleSchemaOnly(b, start, size, from, to, schemaText()))
          out.schema_unallocated_pages++;
        else out.dirty_unallocated_pages++;
        break;
      }
  }
  out.clean =
    out.freelist_pages === 0 &&
    out.freeblock_pages === 0 &&
    out.fragmented_pages === 0 &&
    out.dirty_unallocated_pages === 0 &&
    out.wal_bytes === 0;
  return out;
}

/**
 * The bytes of the schema table's live cells (latin1), every schema page's
 * cell content area: the DDL the database holds now, with its records'
 * headers. Stale bytes of the schema that VACUUM leaves are runs of these.
 */
function liveSchemaBytes(
  b: Buffer,
  size: number,
  schema: ReadonlySet<number>,
  reserved: number,
): string {
  const parts: string[] = [];
  for (const page of schema) {
    const start = (page - 1) * size;
    const h = start + (page === 1 ? 100 : 0);
    if (b[h] !== 13) continue;
    const content = b.readUInt16BE(h + 5) || 65536;
    parts.push(b.subarray(start + content, start + size - reserved).toString("latin1"));
  }
  return parts.join("\u0000");
}

/**
 * Whether the unallocated space [from, to) of a schema page holds only what
 * VACUUM's rebuild of the schema leaves (card TW11's review, F4): first a
 * run of stale cell pointers right after the pointer array (two-byte offsets
 * into the page's own cell area), then only runs of non-zero bytes that each
 * occur in the live schema's own bytes. Anything else (a dropped table's
 * row in a reused page, say) is slack and counted as dirty.
 */
function staleSchemaOnly(
  b: Buffer,
  start: number,
  size: number,
  from: number,
  to: number,
  live: string,
): boolean {
  let i = from;
  while (i + 1 < to) {
    const v = b.readUInt16BE(i);
    if (v === 0 || v < from - start || v >= size) break;
    i += 2;
  }
  while (i < to) {
    if (b[i] === 0) {
      i++;
      continue;
    }
    let j = i;
    while (j < to && b[j] !== 0) j++;
    if (!live.includes(b.subarray(i, j).toString("latin1"))) return false;
    i = j;
  }
  return true;
}

/**
 * The pages of the schema table's b-tree, rooted at page 1: page 1 and, when
 * it is an interior page, every page its cells and right-most pointer reach,
 * down to the leaves. A pointer outside the file is not followed.
 */
function schemaPages(b: Buffer, size: number, pages: number): Set<number> {
  const out = new Set<number>();
  const visit = (page: number, depth: number) => {
    if (page < 1 || page > pages || out.has(page) || depth > 32) return;
    out.add(page);
    const start = (page - 1) * size;
    const h = start + (page === 1 ? 100 : 0);
    if (b[h] !== 5) return;
    const cells = b.readUInt16BE(h + 3);
    for (let c = 0; c < cells; c++) {
      const at = b.readUInt16BE(h + 12 + 2 * c);
      if (at + 4 <= size) visit(b.readUInt32BE(start + at), depth + 1);
    }
    visit(b.readUInt32BE(h + 8), depth + 1);
  };
  visit(1, 0);
  return out;
}

/**
 * Reclaims a SQLite log's slack: `secure_delete` on, `VACUUM`, and a
 * truncating checkpoint of the write-ahead log, so `sqliteSlack` of its bytes
 * reads clean. Changes no row. `truncated` is false when another connection's
 * snapshot kept the checkpoint from truncating the WAL. The caller runs it
 * outside any transaction, on SQLite only.
 */
export function reclaimSqlite(db: Pick<Db, "dialect" | "exec" | "prepare">): {
  truncated: boolean;
} {
  if (db.dialect !== "sqlite") throw new Error("reclaimSqlite: the log is not a SQLite file");
  db.exec("PRAGMA secure_delete = ON");
  db.exec("VACUUM");
  const busy = Number(db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get()?.busy ?? 0);
  return { truncated: busy === 0 };
}
