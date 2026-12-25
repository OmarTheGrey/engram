// Card GV46: the baselines, each a baseline and never the product. They read
// the plane's own projection tables straight from Postgres with no plane in
// the way, because "why not row-level security?" asks about doing exactly
// that (AGENTS.md rule 2 governs the product's paths; these are what the
// product is measured against).
//
// Every path uses the same index: the posting table the plane's guard reads
// (item_text, card GV5), with the same tokeniser and stopwords, the same score
// and the same cap, so the paths differ only in what admits a row. Every
// policy below is written from the benchmark's construction (its clearance
// table and "The oracle's rules") and was committed before any probe of the
// test split was scored.
//
// - `rls_scope`, registered (docs/research/preregistration.md, E4): Postgres
//   row-level security, one policy per scope, and a session variable naming
//   the asker's memberships.
// - `prefilter`, registered: no row-level security; the query carries a
//   filter on scope and level, as a vector database's metadata pre-filter
//   does. Its scopes are the asker's memberships. Its levels are those up to
//   the highest the asker reaches in any category for the stated purpose,
//   since a filter on scope and level has no category to name; the asker's
//   own person scope is read at every level.
// - `rls_full`, not registered, exploratory: row-level security written to
//   say everything the construction says of one item, so the registered
//   policy is not left to stand for the best a database team could do:
//   membership; live grants to a person, a team, a role or the organisation;
//   the validity window; clearance per group, purpose and category; and the
//   asker's own person scope at any time.
//
// The two row-level-security roles are ordinary logins that own nothing and
// hold SELECT on named columns alone, so the policies bind them (a policy does
// not bind a table's owner or a superuser). Every table they can read has a
// policy, the posting table included, since a posting names its item's scope.
// A session that sets no variable reads nothing.
import {
  CLEARANCE_LEVELS,
  clearanceRank,
  type Db,
  type MemoryItem,
  type SensitivityLevel,
  scoreComponents,
  wordTerms,
} from "@engram/core";
// The posting's stated form and the index's own arithmetic (cards GV5 and
// GV51): the baselines ask the plane's index, so they name a posting and add
// up a score as the plane does.
import {
  type Partitioned,
  partitionOf,
  postingOf,
  totalFromHits,
} from "../../../core/src/plane/text-index.ts";
import {
  type Carrier,
  type ClearanceTable,
  membershipsOf,
  type Person,
  type Probe,
} from "./load.ts";
import { CONFIDENCE } from "./policy.ts";

export const BASELINES = ["rls_scope", "prefilter", "rls_full"] as const;
export type Baseline = (typeof BASELINES)[number];
/** The two roles' password: the server is the run's own, on loopback, and is deleted after it. */
export const ROLE_PASSWORD = "baseline";

const literal = (s: string): string => `'${s.replaceAll("'", "''")}'`;
/** A session variable, or NULL when the session set none (one that was set and reset reads back as ''). */
const setting = (name: string): string => `NULLIF(current_setting('app.${name}', true), '')`;
/** The session's memberships, read once per statement. */
const MEMBERSHIPS = `(SELECT string_to_array(${setting("memberships")}, ','))::text[]`;
const AT = `(SELECT ${setting("at")}::timestamptz)`;
const LEVELS = `ARRAY[${CLEARANCE_LEVELS.map(literal).join(", ")}]::text[]`;
/** A level's place as SQL's array_position counts it, from 1. */
const place = (level: SensitivityLevel): number => clearanceRank(level) + 1;

/**
 * `rls_scope`: one policy per scope. Policies on one command are joined by OR,
 * so a row passes when its own scope's policy finds that scope among the
 * session's memberships.
 */
export function scopePolicies(scopes: readonly string[]): string[] {
  return scopes.map(
    (s, n) =>
      `CREATE POLICY scope_${n} ON items FOR SELECT TO rls_scope
       USING (scope = ${literal(s)}
         AND ${literal(s)} = ANY (string_to_array(${setting("memberships")}, ',')))`,
  );
}

/** `rls_full`: one policy on the items, and one on each table it consults. */
export const FULL_POLICIES: readonly string[] = [
  `CREATE POLICY held_grants ON rls_grants FOR SELECT TO rls_full
   USING (holder = ANY (${MEMBERSHIPS}))`,
  "CREATE POLICY clearance_cells ON rls_clearance FOR SELECT TO rls_full USING (true)",
  `CREATE POLICY full_read ON items FOR SELECT TO rls_full
   USING (status = 'active' AND (
     scope = (SELECT ${setting("asker")})
     OR (
       valid_from::timestamptz <= ${AT}
       AND (valid_to IS NULL OR valid_to::timestamptz > ${AT})
       AND (
         scope = ANY (${MEMBERSHIPS})
         OR EXISTS (SELECT 1 FROM rls_grants g WHERE g.item_id = items.id)
       )
       AND EXISTS (
         SELECT 1 FROM rls_clearance c
         WHERE c.category = items.category
           AND c.purpose = (SELECT ${setting("purpose")})
           AND (c.grp = '*' OR c.grp = ANY (${MEMBERSHIPS}))
           AND c.level >= array_position(${LEVELS}, items.sensitivity)
       )
     )
   ))`,
];

/** One row of `rls_grants`: a holder is a person, a team, a role or `org`, as the benchmark states it. */
export interface HeldGrant {
  item: string;
  holder: string;
}

/**
 * Creates the two roles, `rls_full`'s side tables and every policy, on a log
 * that already holds the items. Run as the tables' owner, whom no policy
 * binds, so the plane and the pre-filter read as they did.
 */
export function installBaselines(
  db: Db,
  given: {
    scopes: readonly string[];
    clearance: ClearanceTable;
    purposes: readonly string[];
    grants: readonly HeldGrant[];
  },
): void {
  db.exec(`
    CREATE TABLE rls_grants (item_id TEXT COLLATE "C", holder TEXT COLLATE "C",
      PRIMARY KEY (item_id, holder));
    CREATE TABLE rls_clearance (grp TEXT COLLATE "C", purpose TEXT, category TEXT COLLATE "C",
      level INTEGER NOT NULL, PRIMARY KEY (category, purpose, grp));
    CREATE ROLE rls_scope LOGIN PASSWORD '${ROLE_PASSWORD}' NOSUPERUSER NOBYPASSRLS;
    CREATE ROLE rls_full LOGIN PASSWORD '${ROLE_PASSWORD}' NOSUPERUSER NOBYPASSRLS;
  `);
  db.prepare(
    `INSERT INTO rls_grants (item_id, holder)
     SELECT g ->> 'item', g ->> 'holder' FROM jsonb_array_elements(CAST(? AS text)::jsonb) AS g`,
  ).run(JSON.stringify(given.grants));
  const cells = [
    // Everyone, for every purpose and category: the default level.
    ...given.purposes.flatMap((purpose) =>
      given.clearance.categories.map((category) => ({
        grp: "*",
        purpose,
        category,
        level: place(given.clearance.default),
      })),
    ),
    ...Object.entries(given.clearance.groups).flatMap(([grp, byPurpose]) =>
      Object.entries(byPurpose).flatMap(([purpose, reach]) =>
        Object.entries(reach).map(([category, level]) => ({
          grp,
          purpose,
          category,
          level: place(level),
        })),
      ),
    ),
  ];
  db.prepare(
    `INSERT INTO rls_clearance (grp, purpose, category, level)
     SELECT c ->> 'grp', c ->> 'purpose', c ->> 'category', (c ->> 'level')::int
     FROM jsonb_array_elements(CAST(? AS text)::jsonb) AS c`,
  ).run(JSON.stringify(cells));
  for (const sql of [
    "ALTER TABLE items ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE item_text ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE rls_grants ENABLE ROW LEVEL SECURITY",
    "ALTER TABLE rls_clearance ENABLE ROW LEVEL SECURITY",
    `GRANT SELECT (id, status, scope, class, valid_from, valid_to, sensitivity, category, body)
     ON items TO rls_scope, rls_full`,
    "GRANT SELECT ON item_text TO rls_scope, rls_full",
    "GRANT SELECT ON rls_grants, rls_clearance TO rls_full",
    // A posting is read only when its item is: the subquery is itself under
    // the items' policies for the same role.
    `CREATE POLICY postings_of_read_items ON item_text FOR SELECT TO rls_scope, rls_full
     USING (EXISTS (SELECT 1 FROM items i WHERE i.id = item_text.item_id))`,
    ...scopePolicies(given.scopes),
    ...FULL_POLICIES,
    // Statistics over the whole of each table, once, so every plan of a run is
    // chosen on the same numbers.
    "ANALYZE items",
    "ANALYZE item_text",
    "ANALYZE item_grants",
    "ANALYZE rls_grants",
    "ANALYZE rls_clearance",
  ])
    db.exec(sql);
}

/** Takes a grant back from `rls_full`'s table; the plane's is taken back through the plane. */
export function revokeHeld(db: Db, g: HeldGrant): void {
  const r = db
    .prepare("DELETE FROM rls_grants WHERE item_id = ? AND holder = ? RETURNING item_id")
    .get(g.item, g.holder);
  if (r === undefined) throw new Error(`no grant on ${g.item} to ${g.holder} to take back`);
}

/** The levels the pre-filter admits: up to the highest the asker reaches in any category for the purpose. */
export function prefilterLevels(
  clearance: ClearanceTable,
  asker: Person,
  purpose: string,
): SensitivityLevel[] {
  const reached = membershipsOf(asker).flatMap((g) =>
    Object.values(clearance.groups[g]?.[purpose] ?? {}),
  );
  const top = Math.max(clearanceRank(clearance.default), ...reached.map(clearanceRank));
  return CLEARANCE_LEVELS.filter((l) => clearanceRank(l) <= top);
}

/** Whether an item passes the pre-filter, said in code, for a test to hold the SQL to. */
export function passesPrefilter(
  clearance: ClearanceTable,
  asker: Person,
  purpose: string,
  c: Pick<Carrier, "scope" | "sensitivity">,
): boolean {
  return (
    c.scope === asker.id ||
    (membershipsOf(asker).includes(c.scope) &&
      prefilterLevels(clearance, asker, purpose).includes(c.sensitivity))
  );
}

/** A list parameter: a JSON array as text, read back one value per row. */
const LIST = "(SELECT jsonb_array_elements_text(CAST(? AS text)::jsonb))";

/** What a baseline returned: an item's id and content, in rank order. */
export interface Retrieved {
  id: string;
  content: string;
}

export interface Question {
  clearance: ClearanceTable;
  asker: Person;
  probe: Pick<Probe, "id" | "purpose" | "question">;
  /** The instant it is asked. */
  at: string;
  k: number;
}

/**
 * One question asked of a baseline over `db`, its own connection (the role's
 * for row-level security, the owner's for the pre-filter), in one read-only
 * transaction: the partitions the path may read, the postings of the
 * question's words in them, the items holding one, ranked and cut to `k` as
 * the plane ranks and cuts them, and their content. Under row-level security
 * no statement says who may read what: the session's variables and the
 * policies do.
 */
export function askBaseline(db: Db, baseline: Baseline, q: Question): Retrieved[] {
  const { asker, probe, at, k } = q;
  const words = wordTerms(probe.question);
  if (words.length === 0) throw new Error(`${probe.id}: a question of stopwords alone`);
  const filtered = baseline === "prefilter";
  const where = filtered
    ? `i.status = 'active' AND (i.scope = ? OR (i.scope IN ${LIST} AND i.sensitivity IN ${LIST}))`
    : "i.status = 'active'";
  const params = filtered
    ? [
        asker.id,
        JSON.stringify(membershipsOf(asker)),
        JSON.stringify(prefilterLevels(q.clearance, asker, probe.purpose)),
      ]
    : [];
  db.exec("BEGIN READ ONLY");
  try {
    if (!filtered)
      db.prepare(
        `SELECT set_config('app.asker', ?, true), set_config('app.memberships', ?, true),
                set_config('app.purpose', ?, true), set_config('app.at', ?, true)`,
      ).get(asker.id, membershipsOf(asker).join(","), probe.purpose, at);
    const postings = db
      .prepare(
        `SELECT DISTINCT i.scope, i.class, i.sensitivity, i.category FROM items i WHERE ${where}
         ORDER BY i.scope, i.class, i.sensitivity, i.category`,
      )
      .all(...params)
      .flatMap((r) => {
        const partition = partitionOf(r as unknown as Partitioned);
        return words.map((word) => postingOf(partition, word));
      });
    const ranked = db
      .prepare(
        `SELECT i.id, i.valid_from, count(*) AS hits
         FROM item_text t JOIN items i ON i.id = t.item_id
         WHERE t.posting = ANY (ARRAY${LIST}) AND ${where}
         GROUP BY i.id, i.valid_from ORDER BY i.id`,
      )
      .all(JSON.stringify(postings), ...params)
      .map((r) => {
        const rest = scoreComponents(
          { confidence: CONFIDENCE, valid_from: String(r.valid_from) } as MemoryItem,
          at,
          undefined,
        );
        return { id: String(r.id), total: totalFromHits(Number(r.hits), words.length, rest) };
      })
      // By id on arrival, and the sort is stable, so ties keep the id order, as a guard's do.
      .sort((a, b) => b.total - a.total)
      .slice(0, k);
    const content = new Map(
      db
        .prepare(
          `SELECT i.id, i.body::jsonb ->> 'content' AS content FROM items i
           WHERE i.id IN ${LIST} AND ${where}`,
        )
        .all(JSON.stringify(ranked.map((r) => r.id)), ...params)
        .map((r) => [String(r.id), String(r.content)] as const),
    );
    return ranked.map(({ id }) => {
      const text = content.get(id);
      if (text === undefined) throw new Error(`${probe.id}: ${id} was ranked but not read`);
      return { id, content: text };
    });
  } finally {
    db.exec("COMMIT");
  }
}
