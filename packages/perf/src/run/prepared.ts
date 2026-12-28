// The worlds the harness times entries on (card GV59b): one a size and a
// backend, filled by ./seeded.ts and then prepared as ../world.ts prepares
// any, kept once made, and put back in the same place between samples that
// use something up.
import { createHash } from "node:crypto";
import {
  copyFileSync,
  type Dirent,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { type Db, MIGRATIONS, openPostgres, openSqlite } from "@engram/core";
import { loadEmbeddedPostgres } from "../../../core/test/db/embedded-postgres.ts";
import { type Backend, SIZES, type Size } from "../budgets.ts";
import type { Log } from "../entry.ts";
import { type Place, prepareWorld, REPO, type World } from "../world.ts";
import { seed } from "./seeded.ts";

const LOGS_KEPT: readonly Place[] = ["main", "plain", "shred", "erased", "unseen", "older"];

/** A Postgres server whose data stays in `dir`, so that a run that goes on has its worlds. */
export async function keptPostgres(dir: string): Promise<{ url: string; stop(): Promise<void> }> {
  const EmbeddedPostgres = await loadEmbeddedPostgres();
  const port = await new Promise<number>((done, fail) => {
    const s = createServer().once("error", fail);
    s.listen(0, "127.0.0.1", () => {
      const { port: free } = s.address() as { port: number };
      s.close(() => done(free));
    });
  });
  // As the tests start theirs (packages/core/test/db/embedded-postgres.ts), and kept.
  const said: string[] = [];
  const pg = new EmbeddedPostgres({
    ...{ databaseDir: join(dir, "data"), port, user: "engram", password: "engram" },
    persistent: true,
    postgresFlags: ["-c", "max_connections=200", "-c", "log_min_messages=log"],
    initdbFlags: ["--encoding=UTF8", "--locale=C"],
    onLog: (m) => {
      if (said.length < 50) said.push(m.trim());
    },
    onError: (e) => said.push(String(e)),
  });
  if (!existsSync(join(dir, "data", "PG_VERSION"))) await pg.initialise();
  await pg.start().catch((e) => {
    throw new Error(
      `Postgres did not start in ${dir}: ${String(e)}: ${said.join(" ").slice(-800)}`,
    );
  });
  return {
    url: `postgres://engram:engram@127.0.0.1:${port}/postgres`,
    stop: () => pg.stop(),
  };
}

const withDatabase = (url: string, name: string) => {
  const u = new URL(url);
  u.pathname = `/${name}`;
  return u.href;
};

/** What a world is made from: another of any of these is another world. */
export function worldIdentity(): string {
  const h = createHash("sha256").update(String(MIGRATIONS.at(-1)?.id));
  for (const file of [
    "packages/perf/src/world.ts",
    "packages/perf/src/run/seeded.ts",
    "packages/core/bench/seed-loader.ts",
    "packages/core/bench/workload.ts",
    "research/configs/guard-workload.json",
  ])
    h.update(readFileSync(join(REPO, file), "utf8").replaceAll("\r\n", "\n"));
  return h.digest("hex").slice(0, 16);
}

/** The files under a folder, each with what tells that it changed. */
function files(dir: string): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (at: string, name: string) => {
    let entries: Dirent[];
    try {
      entries = readdirSync(at, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      const path = join(at, e.name);
      const rel = name === "" ? e.name : `${name}/${e.name}`;
      if (e.isDirectory()) {
        out.set(rel, "folder");
        walk(path, rel);
      } else {
        const s = statSync(path, { throwIfNoEntry: false });
        if (s !== undefined) out.set(rel, `${s.size} ${s.mtimeMs}`);
      }
    }
  };
  walk(dir, "");
  return out;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Makes `to` what `from` is, changing only the files that differ; tried again while a process that ends still holds one. */
async function mirror(from: string, to: string, held: Map<string, string>): Promise<void> {
  for (let tries = 0; ; tries++)
    try {
      mkdirSync(to, { recursive: true });
      const now = files(to);
      for (const [name] of [...now].reverse())
        if (!held.has(name)) rmSync(join(to, name), { recursive: true, force: true });
      for (const [name, state] of held) {
        if (now.get(name) === state) continue;
        if (state === "folder") mkdirSync(join(to, name), { recursive: true });
        else copyFileSync(join(from, name), join(to, name));
      }
      return;
    } catch (e) {
      if (tries === 60) throw e;
      await sleep(100);
    }
}

/** A world made and kept: `reset` puts it back as it was made. */
export interface KeptWorld {
  world: World;
  size: Size;
  backend: Backend;
  /** Whether something was changed since the last reset beyond the events a read adds. */
  used: boolean;
  reset(): Promise<void>;
  /** The address or the file of one of its logs. */
  log(name: Log): string;
}

/** Where the harness keeps its worlds, and how it makes and opens one. */
export interface Worlds {
  dir: string;
  open(size: Size, backend: Backend, say?: (s: string) => void): Promise<KeptWorld>;
  postgresUrl(): Promise<string>;
  close(): Promise<void>;
}

const DAY = 86_400_000;

/** A server's databases of one size: how each is named, copied, and seen to have changed. */
function databases(url: string, size: Size) {
  const admin = <T>(at: string, run: (db: Db) => T): T => {
    const db = openPostgres(at, { timeoutMs: 300_000 });
    try {
      return run(db);
    } finally {
      db.close();
    }
  };
  const name = (log: Place, is: "live" | "kept") => `${size}_${log}_${is}`;
  const place = (log: Place) => withDatabase(url, name(log, "live"));
  return {
    place,
    make: () =>
      admin(url, (db) => {
        for (const log of LOGS_KEPT) {
          for (const is of ["live", "kept"] as const)
            db.exec(`DROP DATABASE IF EXISTS ${name(log, is)} WITH (FORCE)`);
          db.exec(`CREATE DATABASE ${name(log, "live")}`);
        }
      }),
    /** As a server in use has had autovacuum do: real statistics for its plans. */
    analyse: () => {
      for (const log of LOGS_KEPT) admin(place(log), (db) => db.exec("VACUUM ANALYZE"));
    },
    /**
     * Copies each log's database, a statement at a time since none of them may
     * be in a transaction. The copy's own files are not forced to the disk,
     * which takes seconds and guards nothing: a world lost with the machine is
     * made again. What Engram commits is forced as ever: the setting is put
     * back before anything runs on the copy.
     */
    copy: (logs: readonly Place[], from: "live" | "kept", to: "live" | "kept") => {
      if (logs.length === 0) return;
      admin(url, (db) => {
        const forced = (on: "on" | "off") => {
          db.exec(`ALTER SYSTEM SET fsync = ${on}`);
          db.prepare("SELECT pg_reload_conf()").get();
        };
        forced("off");
        try {
          for (const log of logs) {
            db.exec(`DROP DATABASE IF EXISTS ${name(log, to)} WITH (FORCE)`);
            db.exec(
              `CREATE DATABASE ${name(log, to)} TEMPLATE ${name(log, from)} STRATEGY FILE_COPY`,
            );
          }
        } finally {
          forced("on");
        }
      });
    },
    /** The logs written to since they were copied: a copy's own counts start with it. */
    written: () =>
      LOGS_KEPT.filter((log) =>
        admin(place(log), (db) => {
          const sql =
            "SELECT coalesce(sum(n_tup_ins + n_tup_upd + n_tup_del), 0) AS n FROM pg_stat_user_tables";
          return Number(db.prepare(sql).get()?.n ?? 0) > 0;
        }),
      ),
  };
}

/**
 * The worlds under `dir`, a folder outside every repository (Engram refuses
 * to keep a key inside one). A world is made on first use, minutes for the
 * middle size, and again when what it is made from changed or its keys, good
 * for 30 days, are ten days from their end.
 */
export function openWorlds(
  dir: string,
  sizes: Record<Size, { items: number; events: number }> = SIZES,
): Worlds {
  const base = join(dir, worldIdentity());
  mkdirSync(base, { recursive: true });
  let server: ReturnType<typeof keptPostgres> | undefined;
  const postgresUrl = async () => {
    server ??= keptPostgres(join(base, "postgres"));
    return (await server).url;
  };
  const opened = new Map<string, KeptWorld>();

  const make = async (size: Size, backend: Backend, say: (s: string) => void) => {
    const of = join(base, `${backend}-${size}`);
    const live = join(of, "world");
    const kept = join(of, "kept");
    const done = join(of, "world.json");
    const pg = backend === "postgres" ? databases(await postgresUrl(), size) : undefined;

    const old = existsSync(done)
      ? (JSON.parse(readFileSync(done, "utf8")) as { made: string })
      : undefined;
    if (old === undefined || Date.now() - Date.parse(old.made) > 20 * DAY) {
      rmSync(of, { recursive: true, force: true });
      mkdirSync(join(live, "log"), { recursive: true });
      pg?.make();
      say(`making the ${size} world on ${backend}: its items and events`);
      const main = pg?.place("main") ?? join(live, "log", "engram.db");
      const open = () =>
        pg === undefined ? openSqlite(main) : openPostgres(main, { timeoutMs: 300_000 });
      await seed(open, join(live, "mem"), sizes[size], say);
      say("its own items, requests and files");
      const world = await prepareWorld(live, (log) => pg?.place(log));
      pg?.analyse();
      pg?.copy(LOGS_KEPT, "live", "kept");
      // And back, so that what was written while it was made is not taken for a change.
      pg?.copy(LOGS_KEPT, "kept", "live");
      await mirror(live, kept, files(live));
      writeFileSync(done, JSON.stringify({ made: new Date().toISOString(), world }));
    }
    const { world: made } = JSON.parse(readFileSync(done, "utf8")) as { world: World };
    const values = { ...made.values } as Record<string, World["values"][keyof World["values"]]>;
    const names = { db: "main", plainDb: "plain", shredDb: "shred", erasedDb: "erased" } as const;
    // The server takes another port each time it starts.
    if (pg !== undefined)
      for (const [name, log] of [
        ...Object.entries(names),
        ...(["unseen", "older"] as const).map((log) => [`${log}Db`, log] as const),
      ])
        values[name] = pg.place(log);
    const world = { ...made, values: values as World["values"] };
    const held = files(kept);
    const one: KeptWorld = {
      ...{ world, size, backend, used: true },
      log: (name) =>
        String(values[Object.entries(names).find(([, log]) => log === name)?.[0] as string]),
      reset: async () => {
        await mirror(kept, live, held);
        if (pg !== undefined) pg.copy(pg.written(), "kept", "live");
        one.used = false;
      },
    };
    await one.reset();
    return one;
  };

  return {
    dir: base,
    postgresUrl,
    open: async (size, backend, say = () => undefined) => {
      const key = `${backend}-${size}`;
      const held = opened.get(key) ?? (await make(size, backend, say));
      opened.set(key, held);
      return held;
    },
    close: async () => {
      await (await server)?.stop();
      server = undefined;
    },
  };
}
