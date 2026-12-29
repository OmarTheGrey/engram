// The command table: the help snapshot (card E8.2's acceptance names one) and
// unknown commands.
import { describe, expect, it } from "vitest";
import { cli } from "./helpers.ts";

const HELP = `engram: the Engram control plane from the command line; engram tui opens the terminal interface

usage: engram <command> [options]

commands:
  read [query]      read through the plane and explain every returned item
  read --item <id>  read one item by its id and explain it, if the actor may read it
  guard <question>  what the actor may be told before a model is asked: the first k items, timed
  guard stats       a running server's guard times per stage, the cold paths apart: the operator's
  write             write one item through the plane's write gate
  check             the decision a write would get now: nothing stored, no event
  promote <itemId>  promote an item through the plane's promotion gate
  supersede <itemId>  propose end dates for the versions an item supersedes; apply accepted ones
  grants <itemId>   add or remove grants on an item, as its owner
  grants --facet <facet>  add or remove a grant on every fact of a twin facet you own, after a plan
  review            the approval queue: list its requests, approve or reject one
  explain <readId>  the explanations a read recorded
  explain --absent <id> [query]  why an item is not in the read a query would make now: the first stage that kept it out
  events            the events the actor may see, each with its decision, rule and reason
  consent           declare, list or withdraw an opt-out: what is not recorded in your scope
  withhold          keep an item or a facet back from every reader but you, list what is held back, release it
  pause             pause your twin: every item of your person scope kept from every reader but you
  resume            resume your paused twin; only you, acting as user, resume it
  notices           the acts your agent made for you under your delegated authority, until you mark them seen
  retain            sweep one scope's retention: expired items retired, budgets enforced
  lint              run the policy's deterministic lints over a scope, each finding with its reason
  simulate          replay a recorded workload under the policy and a candidate; compare them
  policy            the policy the workspace decides with, and its label
  policy test       run a YAML suite of cases against a policy, each failure explained
  policy diff       a structural diff of a candidate policy; fails when it widens the ceiling
  policy history    the policy and membership changes the log recorded, each with its sha256s
  export            write the actor's memories as a bundle (docs/bundle.md), optionally encrypted
  export --subject <person>  a person's own bundle, and a report of what was derived from it
  import <bundle>   bring a bundle, or a pasted Claude memory list, in as candidates
  erase             offboard a person: hand over their roles, erase their person scope; a signed receipt
  who-can-read      who can read an item or a scope, each reader with the rule or grant admitting it
  scopes            the scopes the actor can see, by membership or through a grant
  twin profile      what a person's twin holds, by facet, as the actor may see it
  twin confirm <itemId>  state your twin's guess as your own, which you can then share; the guess is retired
  twin voice [act]  your voice profile: how you write work mail, so a draft written for you reads like you
  twin ask <person> <question>  put a question to a person's memory, read as the actor: the items it may give, or one refusal
  twin disclosures  your record of every read of your items through your grants, and every ask put to your memory
  twin answer [<read-id> [<question>]]  answer a colleague's ask of your twin in prose: its evidence, then your prose checked, labelled and recorded
  twin ask-person <person> <question>  when a twin refused: send the question to the person, who answers, grants or declines
  twin asks         the questions you asked people directly: each one's state, and its answer or reply
  twin interview    the work interview: your typed answers become your twin's profile
  twin hold         your review-first marks: hold your twin's answers for you before they leave
  twin held         your twin's answers held for you: release, edit or decline each
  twin delivered    the answers a person released to you after their review, or the one refusal
  serve             serve the HTTP API to authenticated callers, or on loopback with --insecure-loopback
  gateway           an OpenAI-shaped endpoint that guards each question before a model is asked
  mcp               the MCP server for any agent harness, as one fixed principal
  mcp install <harness>  put Engram into an agent harness: the MCP entry, the skill, the rules, idempotently
  hook claude-code  a Claude Code PreToolUse hook that blocks store bypasses
  hook codex        a Codex PreToolUse hook that blocks store bypasses
  hook install <harness>  merge the hook into claude-code's or codex's settings, idempotently, with a backup
  key               create, list or revoke the local API keys a server accepts
  operator-key      create the operator key that wraps a log's data keys, or rotate it
  doctor            check the log, policy, store, adapters, provider keys, pins and Node
  discover          count harness memory files outside every store root, never their content
  ingest scan       count a person's own prompts in sessions and exports; ingest stage stages them
  log verify        verify the event log's hash chain: the first broken link, or OK or UNSIGNED
  log checkpoint    record a checkpoint of the chain's head, signed with --key when given
  log rollup        move the next range's read events and their explanations into a signed, compressed file
  log seal          copy the chain since the last segment into a signed, compressed segment file (shred only)
  log rebuild       rebuild the projection in place from its latest vouched snapshot and the events after
  audit export      a signed, content-free report of a window of the log: counts, head, checkpoint
  audit verify      check a signed audit report against the log: OK, FAILED or UNSIGNED
  audit ropa        a record of processing per scope level from the policy: counts and categories only
  verify-receipt    reread the log and the store for a signed erasure receipt: valid, invalid or unchecked
  tui               the terminal interface; --line or ENGRAM_TUI_LINE=1 for one prompt a line

every command but doctor, serve, mcp, hook, key, log and import is one call to the
HTTP API (import makes one write call per row): in process
over the workspace its flags name, or to a running server:
  --server <url>              call engram serve at <url> (default $ENGRAM_SERVER_URL);
                              the server's own flags then name the log, policy and store;
                              $ENGRAM_TOKEN, when set, is sent as the bearer credential

store options (read, write, promote, supersede, retain, lint, import, who-can-read, serve, mcp):
  --store <name>              the store adapter: files, letta or mcp-memory (default files)
  --root <folder>             the store folder: a Claude Code memory folder (files),
                              a MemFS repository or an empty folder (letta),
                              or the MCP memory server's memory.jsonl file (mcp-memory)
  --owner <id>                the person whose folder it is; its memories are adopted as person:<id>
  --import-valid-from <iso>   valid_from for imported memories (default each file's mtime)
  --policy <preset|path>      strict, medium, permissive or a policy YAML file (default medium)
  --db <path|url>             the event log: a SQLite file, :memory: for none, or postgres://...
                              (default $ENGRAM_DB_URL, else <home>/.engram/engram.db)

actor options (read, write, promote, supersede, explain, retain, lint, export, import, who-can-read):
  --as <principal>            who acts (default person:<owner>)
  --level <level>             person, role, team or org (default the actor's own level)
  --member <scope>            a scope the actor belongs to; repeatable (default the actor's scope)
  --at <iso time>             read: the time validity windows are judged at; the read and
                              the owner's sweep run at the server's clock. Any other
                              command: refused, unless --test-clock is given in process
  --test-clock                for tests and fixtures only: --at sets the clock of an
                              in-process call that is not a read (refused with --server)

read --item options:
  --item <id>                 one item by its id instead of a query (card E8.14's route):
                              the item and its explanation if the actor may read it,
                              nothing otherwise; one read event, after the same sweep and
                              adoption as a read, with read's options and output
  --purpose <purpose>         one of the policy's purposes.list (card GV10), on a read or a
                              read by id: your clearance for it, which its reach caps; an
                              item above it is out of your reach, never counted
  --full-check                read every file of the store first, on a read or a read by id,
                              whatever its stamp says; without it, the files that may have
                              changed and a share of the rest ($ENGRAM_STORE_STAMPS=off
                              reads every file before every read)

guard options:
  <question>                  as you would ask it; to ask the one word stats, which is the
                              command after this one: engram guard -- stats
  --k <1..100>                the most admitted items returned (default 10), each explained,
                              with the id of the one read event recorded (card GV1); no sweep
                              or adoption runs first
  --retrieval <index|store>   in process only: how the items are found (cards GV5, GV67).
                              index, the default: by the plane's text index, the question's
                              words one by one, common words aside, the most words held
                              first. store: by the store's own search, which wants every
                              word of the question, or without a store the plane's match of
                              any word or part of one, ranked as engram read ranks
  --candidate <id>            repeatable, at most 200: the item ids your own retriever (a
                              vector database the plane never sees) found, in its order; the
                              guard matches nothing itself and returns only those the actor
                              may read, in that order, an id it may not read dropped as one
                              never held (card GV40); run the retriever inside your own trust
                              boundary, since it has seen what the actor may not read
  --timings                 in process only: each stage's time on this machine; no served
                              answer carries them, since they grow with the whole log
  --deadline-ms <0..60000>    the time the whole call may take, from its start (card GV7):
                              it bounds the wait for the log's lock, the fetch's size on
                              the text index, and the rank, never the filter; a lock not
                              taken in time prints that nothing was decided or recorded, and
                              a call cut short says where, with how many it ranked of those
                              it fetched
  --purpose <purpose>         one of the policy's purposes.list (card GV10): your clearance
                              for it, which its reach caps; refused (exit 1) when not listed
  --audience <id,...>         who will see or hear the answer (card GV34), comma-separated or
                              repeated, at most 1000: only what you and every one of them
                              may read is returned, at the lowest clearance among you; each id
                              is resolved from the workspace's credentials, and one it cannot
                              resolve refuses the guard (exit 1), whichever id it was
  --audience-keys <file>      in process only: the key file an --audience id resolves from
                              (its active keys' actors; it authenticates nothing)

guard stats options (card GV23):
  --server <url>              the running server whose statistics to print (engram serve
                              keeps them in process while it runs; in process, this
                              command's own process, which served no guard)
  per stage (resolve, fetch, filter, rank, record, the plane's whole call, the served
  time) the guards counted and the buckets holding p50 and p99, the first guard after
  start apart, each surface's count, and the guards that released nothing by reason;
  bucketed times and counts only, never an exact time, never per actor, scope or item.
  A server with credentials answers only the actors its --stats-reader flag names
  (engram serve, engram mcp --http); a reader sees every asker's guard counts and stage
  buckets, so trust one as a reader of the decision export
  stats takes no words: with more (engram guard stats for release) or after --
  (engram guard -- stats) the words are a guard's question
  --slo                       the warm guards against card GV2's proposed level as its
                              table sets them (served p50 and p99 against the level,
                              each stage's p50 against its share): observed service
                              times, not the registered measurement
  --budget <file>             with --slo: the budget file (default
                              research/configs/perf-budget.json)

write options:
  --content <text>            the item's content
  --file <item.json>          a JSON item; the flags and defaults fill the fields it leaves out
  --id <uuidv7>  --scope <scope>  --class <episodic|semantic>
  --confidence <0..1>  --valid-from <iso>  --valid-to <iso>
  --facet <facet> --key <key>  a twin profile fact {facet, key, value: the content}, checked
                              before it is sent (card TW6), written as a keyed write (card
                              TW7): it closes the slot's open fact of a single-valued key at
                              its start, or adds beside a list's; the same value writes nothing
  --replaces <id>             with --facet: a fact of a list-valued slot to close; repeatable
  --keep-both                 with --facet: a plain write beside the slot's facts, closing nothing
  a replaced fact's grants are not carried: its grantee reads nothing of the slot now, and the
  old value at a past --at through the closed fact's grant; an unchanged value exits 0
  the plane records a write as source user by the acting principal, whatever the item claims

check options:
  the write, store and actor options above: the decision engram write would get with
  the same flags now, from the same gate; nothing is stored and no event is appended;
  the write is decided again when it is made. exit 1 on deny or ask

promote options:
  --to <scope>                the target scope: the item's own or a wider one
  --review                    approve as a reviewer: a member of the target who does not own the item;
                              or, as its owner, accept a semantic candidate in your own person scope (ADR 0049)
  the plane records the promoter as source user; exit 1 on deny, or on ask when the target needs review
  limit: the CLI does not authenticate. --as and --member are taken as given, so the
  distinct-actor and reviewer rules hold only as far as this single-user machine does;
  a promotion with --review is only as trustworthy as the machine it ran on

supersede options:
  --accept <id>               apply the proposed close of this ancestor: one write of a new
                              version through the write gate; repeatable. Without it, the plan only
  the plan names the head of the item's chain and, for each ancestor the actor may read, a
  close (valid_to set to the item's valid_from) or a review flag; nothing is retired, and an
  id with no proposed close refuses the call before anything is written; exit 1 on an
  unresolved chain or a write the gate did not allow

grants options:
  <itemId>                    the item; only its owner, user-sourced, may change its grants
  --add <to>[,class=<class>][,mode=<mode>][,expires=<iso>]
                              add a grant: who it is for (person:sam, agent:claude-code/*),
                              the class it covers, read or read_write (default read), and
                              when it expires, a UTC date or time; repeatable
  --remove <grant>            remove a grant, written as for --add, exactly as the item
                              carries it; repeatable
  with the store and actor options above; one governed change, decided by the plane
  and recorded as one event; exit 1 on deny

grants --facet options (card TW12):
  --facet <facet>             every fact of this twin facet you own, instead of an item:
                              identity, expertise, projects, people, decisions,
                              preferences, tone, boundaries or employment
  --add, --remove             as for grants; a grant's class is semantic unless given
  --revoke <holder>           instead: remove every grant to this holder on each fact,
                              whatever its expiry, class or mode
  --include-closed            also the facet's closed facts (a value a later one replaced),
                              each marked closed; without it, the facet as it stands now
  --confirm <code>            act on the plan of this code: one grant change per planned
                              fact, each its own event, each refused if the fact changed
                              since the plan; refused whole when the plan's code moved
  without --confirm, the plan alone: each fact it will change and each it cannot, with
  the rule, and its code; nothing is written. A fact filed later is never granted by it;
  exit 1 on a refused fact or a changed plan

review options (card E8.8; the approval queue of ADR 0053):
  list                        every request on an item of a scope you may read as a member: its
                              route, approvers, expiry and state, and whether you may decide it;
                              nothing is appended
  approve <itemId> --to <scope> [--reviewed-version <n>]
                              approve the request into that scope: the promotion as a reviewer,
                              decided by the promotion gate and the policy's route
  reject <itemId> --note <text> [--to <scope>] [--reviewed-version <n>]
                              refuse it: a held candidate is retired, a widening denied; the
                              event records your note as its reason
  list --batch <id> | --source <reader> | --facet <facet> | --kind <kind>
                              only the pending requests on your own items of that ingest batch,
                              reader, twin facet or provenance kind, after the batch's plan: counts
                              by kind, the guard's and screen's holds first, what becomes
                              grantable and what never can, each row's content (card TW24)
  approve | reject (the same filter) [--note <text>]
                              the batch's plan alone, and its code; nothing is written
  ... --confirm <code>        act on the plan of this code: one promotion (approve) or one
                              refusal (reject) per request, each its own event, each pinned to
                              the version the plan showed, sent in parts of at most 500; a
                              request closed since the plan is refused (engram/approval/closed);
                              refused whole when the code moved
  a twin's answer held for your review (card TW18) is listed as a held answer, with its
  asker and its text's first line: engram twin held release, edit or decline decides it,
  and reject declines it too
  with the store and actor options above, as a user-sourced actor; --reviewed-version
  pins the version you reviewed. exit 1 on deny, or a refusal not recorded. engram mcp
  --review lists memory_approvals, memory_approve and memory_reject, made as source model;
  engram mcp --server starts only when ENGRAM_TOKEN is a model-sourced key (--source model)

review answer options (card TW16; a question asked of you, ADR 0053 as amended):
  answer <itemId> --note <text> [--class semantic|episodic] [--expires <iso>]
                              answer with a note: written as yours, as user, to your person
                              scope through the write gate, and granted to the asker until
                              --expires (30 days from now when absent; at most a year under the grant cap)
  answer <itemId> --grant <item-id> [--expires <iso>]
                              answer with a time-boxed grant of an item you hold (as grants)
  either closes the question as answered; review reject <itemId> --note <reply> declines it,
  the reply shown to the asker; you, as user, answer, grant or decline, or your agent for
  you on a plan, recorded as its act (card TW62); exit 1 unless answered

explain options:
  --db <path|url>  --policy <preset|path>  and --as or --owner: only the reader may explain a read

events options:
  --after <seq>               only the events with a seq above this one (default every event)
  --attestations              beside each event, whose act it was (POST /events/attestations):
                              how its actor was verified (api key, token, delegated, self-asserted),
                              unattested for an act no served surface recorded, the source where the
                              event states it, and your own credential's id on your own acts
  with --db, --policy and --as or --owner: the events naming a scope the actor may read
  as a member, and those it made that name no scope, except a recorded membership change,
  which is shown to the actor it changed and not to its recorder; an item is shown only as
  a read would return it. The log must exist; nothing is appended

explain --absent options:
  --absent <id> [query]       why the item is not in a read with the query (and --at, the time
                              validity windows are judged at): the first stage that kept it
                              out (match, status, ttl, validity, the rank cut), or that the read
                              returns it. Answered only to an actor who may read the item by id;
                              anyone else is refused as for an unknown id. It explains the log
                              as it stands, before the sweep and adoption engram read runs with a
                              store: a past-ttl item says ttl where read, after its sweep, counts
                              it not active, and a store record not yet adopted is unknown. With
                              the store flags read takes, the store's own search does the match.
                              No sweep, no event; exit 1 when refused. engram mcp --why-not
                              lists the same answer as the memory_why_not tool
  --guard [--k <1..100>]      explain engram guard's answer to the query instead (card GV7):
                              its own match (by whole words, so a word inside a longer word is
                              no match, unless --retrieval store), the fetch's cut (fetch-cut),
                              the cap's (cap-cut) and, on the core pipeline, its read limit's
                              (rank-cut), from the guard's own decision, recorded nowhere; the
                              guard explained has no deadline and no audience: an item only an
                              audience kept out (card GV34) is answered as returned
  --purpose <purpose>         one of the policy's purposes.list (card GV10): the read or guard
                              explained is made for it, under your clearance for it; an item
                              above that clearance is refused as an unknown id

consent options (card TW40; ADR 0052 and its amendment):
  list [--scope <scope>]      the opt-outs of your person scope (or another you may read as a
                              member): those you declared and the policy's own, each with
                              whether its window holds now; nothing is appended
  declare [--topic <words>] [--source <kind>] [--since <time>] [--until <time>]
          [--for <duration>] [--except <topic>]... [--all]
                              declare an opt-out for your own person scope, as its person
                              acting as user: a write naming the topic, from the source or
                              inside the window is refused (engram/write/consent); --until
                              alone or --for alone is Incognito, do not record until then;
                              --all covers every write; one gate event
  withdraw <id>               withdraw an opt-out you declared, acting as user (your agent
                              may for you, on a plan, a notice to you); one gate event
  seen <id>                   mark your agent's declaration seen: an agent's opt-out of every
                              write is a notice on the list until you do; one gate event
  a topic matches whole words only: plurals, other forms and paraphrase get through
  (salaries is not salary); an agent's declaration always ends, within 30 days
  with the store and actor options above; exit 1 on deny

withhold options (card TW11; ADR 0069):
  list                        what you keep back in your person scope: each withhold and
                              pause, whether it is in force now, and whose act it was;
                              nothing is appended
  set (--item <id> | --facet <facet>) [--sensitivity <level>]
      [--until <time> | --for <duration>]
                              keep an item, or every item of a facet, from every reader but
                              you until the end or until you release it: a reader is then
                              answered as for an item never shared with it; --sensitivity
                              is normal (with an end), private (the default) or sensitive
                              (no end, whatever grant exists); one gate event
  release <id>                lift a withhold or a pause you set, acting as user (your agent
                              may for you, on a plan, a notice to you); one gate event
  engram withhold --item <id> is set; an agent's withhold ends within 30 days unless on a plan
  with the store and actor options above; exit 1 on deny

pause options (card TW11):
  [--until <time> | --for <duration>]
                              keep every item of your person scope from every reader but you
                              until you resume (engram resume) or until the end; a reader is
                              answered as with no grant; an agent's pause always ends, within
                              30 days; one gate event; exit 1 on deny

notices options (card TW62):
  list                        each act your agent made for you under your delegated
                              authority that you have not seen: its id, the act, when, the
                              plan it was made on and how many events it spans; nothing is
                              appended
  seen <id>                   mark a notice seen, as you acting as user: no plan, no
                              delegation; an id that names no notice of yours is refused
                              alike for another person's and for none; one gate event
  with the store and actor options above; exit 1 on deny

retain options:
  --scope <scope>             the scope to sweep, as a user-sourced member of it; exit 1 if refused

lint options:
  --scope <scope>             the scope to lint, as a member of it; exit 1 on a finding or if refused

who-can-read options:
  <itemId>                    the item asked about, or
  --scope <scope>             a scope, by the read matrix; answered only for one who may read
                              the item or the scope, grant holders named to the owner only;
                              exit 1 if refused

scopes options:
  with the store options above and --as, --level and --member: the member scopes the
  read matrix lets the actor's level read, and the scope of each item a read would admit
  through a live grant (card E8.14's route). It is a read: one read event, and with a
  store folder the same sweep and adoption as engram read first

twin profile options (card TW6):
  --person <person:id>        whose profile, by default the actor's own; read as the actor,
                              so a colleague sees only the facts granted to it
  --budget <characters>       the most characters of content it holds (default 8000); how
                              many were omitted is told to all, which and why to the person
  --at <iso>                  the time validity windows are judged at, as for read
  with the store and actor options above: one read narrowed to the person's scope and the
  person's own items elsewhere, with a store folder after the same sweep and adoption as
  engram read; facts by facet (identity, expertise, projects, people, decisions,
  preferences, tone, boundaries, employment), each confirmed (the person wrote it through
  the plane, or accepted it), adopted (found in a store folder), guessed (model,
  compaction) or external; notes apart by class; the person's own candidates waiting for
  them, each with what accepting it would do to its slot (card TW7); engram write --facet
  <facet> --key <key> --content <value> adds a confirmed fact, closing the slot's earlier
  value, which --at a past time still shows

twin confirm options (card TW8, ADR 0063 decision 5):
  <itemId>                    a guess of yours: what your agent wrote about you (model or
                              compaction content), active or waiting as a candidate
  you state its words as your own: a new item, source user, with no lineage to the guess,
  which you may then grant; the guess is retired and stays refused every grant. The link
  is kept in the log, in the new item's provenance ref and its event's reason. A profile
  fact goes through the keyed write, so its slot keeps one value. Only the guess's owner, as
  user, confirms: an agent's call is refused (engram/confirm/source), and a delegated one
  too unless the policy's confirmation.delegated is on (engram/confirm/delegated)
  --check                     the decision it would get now; nothing written, no event
  with the store and actor options above; exit 1 on deny

twin ask options (card TW13):
  <person>                    whose twin: person:<id>, or a bare id read as one
  <question>                  the rest of the line, matched by its words as a read's text;
                              never recorded in the log
  --at <iso>                  the time validity windows are judged at, as for read
  with the store and actor options above: one read as the actor, never as the person,
  narrowed to the person's items and to what the read filter admits; each item of
  evidence with its id, standing, kind, validity and the membership or grant that
  admitted it, under a disclosure line, or one refusal, the same whether nothing was
  shared with you, nothing matches or there is no such person; no model is called;
  refused (403) by a server under --insecure-loopback; exit 1 on the refusal

twin disclosures options (card TW14, ADR 0063 decision 10):
  --item <id>                 only this item's rows; an item that is not yours, one nobody
                              read and one never held answer alike
  with the store and actor options above: your own record, read from your own person
  context (your agent under your id may read it too; anyone else is answered nothing):
  each read by someone else that returned your items through a grant you gave, and each
  ask of your twin, evidence or refused; for each, who, how they were verified (never by
  which key), when, each item as it stood when read, the rule and grant that admitted it
  and whether that grant holds now. Never the read's reason, counts, other items or
  scores, nor a question, which the log does not hold. Reads by members of a scope you
  share are not shown. Nothing is appended; exit 1 when not answered

twin ask-person options (card TW16):
  <person>                    whom to ask: person:<id>, or a bare id read as one
  <question>                  the rest of the line, at most 2,000 characters
  with the actor options above: the question waits in the person's approval queue, shown
  to the person alone and never read, promoted or granted; the person answers it with a
  note or a grant to you, or declines it, and unanswered it expires by the person's route;
  one open question per person at a time; needs a policy whose approval block routes
  person scopes to their owner; the same answer for a live person and an unknown one;
  refused (403) by a server under --insecure-loopback; exit 1 when refused

twin asks options (card TW16):
  with the actor options above: every question you asked a person directly, its state
  (pending, answered, declined, expired or closed), the item to read when answered and
  the person's reply when declined; nothing is appended

twin interview options (card TW9):
  with the store and actor options above: thirteen questions over eight topics (who you
  are here, what you know, what you are working on, who you work with, how you decide, how
  you like to work, what you will not do, what people ask you), one at a time on stdin;
  each answer is written verbatim as your own fact (source user) under its facet and key,
  active and confirmed, shared with no one until you grant it. An empty answer skips, /back
  goes back, /quit, ctrl+c or the end of the input stops and keeps what you answered (a
  list not yet ended by an empty line is not saved); a second run resumes at the first
  question your profile holds no answer to. The same words again write nothing; other
  words are a new version of the same item, which no earlier grant reads (you are told
  who before and after)
  --again                     ask the answered questions too
  --candidate                 hold each answer as a candidate for you to accept (ADR 0049)
  --list                      the questions with the answers your profile holds (one read)
  --question <id> --answer <text>  answer one question and stop; --answer repeats for a list
  --seen <item-id>@<version>|none  with --question: write only if that is still the answer
                              it replaces (exit 1 and nothing written otherwise)
  --dry-run                   show the questions only: no log opened, nothing written

twin hold options (card TW18; ADR 0053 as amended):
  list                        your review-first marks: each facet, asker or every-answer mark
                              under which an answer of your twin waits for you before it
                              leaves, who set it and when; nothing is appended
  mark (--facet <facet> | --asker <id> | --all)
                              from now hold every answer whose ask's evidence holds a fact of
                              the facet, every answer to the asker, or every answer: each waits
                              in your approval queue until you release, edit or decline it
                              (engram twin held); needs a policy whose approval block routes
                              person scopes to their owner; one gate event
  unmark <markId>             clear a mark: an answer it covered is given as before, and one
                              it held stays held; one gate event
  engram twin hold --facet <facet> is mark; only you, from your own person context and as
  user, or an agent under your delegated authority (leaving you a notice), mark or clear;
  with the store and actor options above; exit 1 on deny

twin held options (card TW18; ADR 0053 as amended):
  list                        your twin's answers held for your review: each with its asker,
                              its text as it waits (or as it was delivered), the items it
                              cites as they stand, the marks that held it and its state;
                              nothing is appended
  release <itemId> [--reviewed-version <n>]
                              let it leave: its prose checked again against the ask's
                              evidence as it stands, labelled as reviewed (by an agent under
                              your delegated authority: as its release, not reviewed) and
                              recorded retired; its asker is given a copy of the text
                              (engram twin delivered), never the item
  edit <itemId> --answer <text> [--model <id>] [--reviewed-version <n>]
                              your prose in its place, each claim citing its item id as
                              [<item_id>]: checked by the citation check and still held;
                              then release it
  decline <itemId> --note <text> [--reviewed-version <n>]
                              decline it, as engram review reject does: the event records
                              your note; its asker is given the one refusal, never the note
  only you decide, as user, or an agent under your delegated authority (leaving you a
  notice); engram review list shows each held answer too; --reviewed-version pins the
  version you reviewed; with the store and actor options above; exit 1 on deny

twin delivered options (card TW18):
  with the actor options above: the answers you asked a person's twin for that were held
  for the person's review, oldest first: a copy of each released answer's text, labelled
  as reviewed (or as released by their agent, not reviewed), and the one refusal for each
  the person declined or let expire, the two alike, timed when it was held and naming no
  event; never the item, its id, the person's reason or marks; a pending one is not
  listed; nothing is appended; refused (403) by a server under --insecure-loopback

twin answer options (card TW17, ADR 0063 decision 7):
  <read-id>                   a colleague's ask of your twin; none lists the asks waiting,
                              and apart those whose answer awaits your review (engram twin
                              held decides them)
  <question>                  the colleague's question as they sent it; never recorded
  --reply <prose>             the answer composed from the evidence, each claim citing its
                              item id as [<item_id>]; a loose citation (another case, a
                              partial id, a quoted phrase) counts only when one item matches
  --model <id>                the model that wrote the prose, named in the stamp
  --check                     decide and render only: nothing recorded, nothing given
  --supersedes <id>           the latest answer to this ask, replaced (one answer per ask)
  without --reply: the evidence the colleague was shown, each item still standing for
  them, and with a question the answer contract to compose under; nothing is appended.
  with --reply: core's citation check (an answer citing nothing is the one refusal; a
  gap kept only in the question's words or citing the evidence, a conflict only citing it),
  the AI label and the stamp, then one write recording the answer given as model
  content of your own scope, never shared and never the question. Answered only from
  your own person context, for an ask of your twin by someone else; exit 1 otherwise

simulate options:
  --workload <workload.json>  a recorded workload: {id, actors, steps} (default empty)
  --policy <preset|path>      the baseline policy (default medium)
  --candidate <preset|path>   the policy to compare it with (default the baseline)
  each policy replays the workload on a scratch log and store; the real log and store are
  never read or written, and no model is called

policy options:
  --policy <preset|path>      the policy to show (default medium)
  --server <url>              instead, the policy that server decides with
  printed as YAML a policy file may hold, under a comment naming it; --json for JSON.
  No actor is needed and the log is not opened

policy test options (card E2.20):
  <file>                      a YAML suite: actors and items by name, and cases, each a
                              write or a read with the decision (and rule, status or check)
                              it expects
  --policy <preset|path>      the policy the cases run against (default the suite's own
                              policy field, else the workspace's: medium, or the server's)
  each case is judged by the write gate or the read filter alone; no log or store is read.
  Starter suites: packages/core/policies/tests/ and packages/pi-package/profiles/tests/

policy diff options (card E2.20):
  --candidate <preset|path>   the policy diffed against the baseline (required)
  --policy <preset|path>      the baseline (default medium; with --server, the server's)
  --ceiling <preset|path>     the policy the candidate must stay within (default the baseline)
  every write rule, read matrix row, retention rule and option that differs; then each
  place the candidate allows more than the ceiling: a source, a lower floor, a class or a
  level opened, review dropped, a ttl, budget or eviction a sweep keeps more under, a
  weaker guard, trust option or drift, an opt-out or approval route dropped or opened.
  The other lints and erasure are listed, never a widening

policy history options (card GV32b):
  --as <id> --member <scope>  the viewer: a member of the audit scope sees every change, and
                              the last recorded policy; anyone else its own membership changes
  --audit-scope <scope>       the audit scope (default role:audit; engram serve and engram mcp
                              take it too, and over --server the server's own applies)
  each change names who started the process that recorded it and the policy's sha256 then: a
  policy change (engram/policy/change) the old and new sha256, the policy's id and version; a
  membership change (engram/membership/change) the actor, what was added and removed.
  A governed workspace (engram serve, engram mcp, every plane command that appends an event)
  records a policy change when it opens the log under a policy other than the last recorded;
  a command that writes nothing, this one included, records none and leaves the last recorded
  policy as it is. The last recorded policy is not what a running server decides under: when
  --policy names another, a note gives both sha256s. engram serve records a membership change
  when it rereads its key file (at each request presenting a key) or subjects file (at each
  presenting a token), both at a guard naming an audience and every 60 seconds; a change made
  and undone between two rereads leaves no event. The first governed open, and the first
  reread, are the baseline. Appends no event

engram export options (the bundle format: docs/bundle.md in the repository):
  --db <path|url>  --policy <preset|path>  and --as or --owner: who exports
  --out <file>                write the bundle there (default stdout)
  --recipient <age1...>       encrypt with age to this public key; repeatable
  --passphrase-file <file>    encrypt with age and the passphrase on its first line
  --portable                  keep the provided and observed rows only (card TW31)
  --explain                   with --portable: list each row left out, its class and why
  the bundle holds every item of the actor's own person scope and the actor's own items
  in the other scopes the read matrix lets it read, of every status, each with its events
  and its portability class: provided (you wrote or imported it), observed (your own run
  recorded it from a document or a tool), inferred (a model or a compaction wrote it),
  external (anyone else's) or adopted (found in a store, never accepted or saved by you)

export --subject options (card E9.16; on this machine only; never --server):
  --subject person:<id>       the subject, who is also the actor (--as defaults to it); the
                              export goes to nobody else
  --out <file>                the bundle, as engram export writes it; required
  with export's other options; stdout gets the report: the bundle's counts, the decisions
  on it, and the items derived from it in other scopes, named where the subject may ask
  for them by id, counted otherwise. Evidence for GDPR Articles 15 and 20, not a
  certification

engram import options:
  <bundle>                    a bundle engram export wrote, plain or age encrypted
  --claude <file>             instead, a memory list Claude showed you, pasted as text;
                              each bullet, dated line or paragraph is one memory
  --scope <scope>             write every row there (default each row's own scope; for
                              --claude, the importer's person scope)
  --confidence <0..1>         --claude only: each memory's confidence (default 0.7)
  --identity <file>           an age identity file to decrypt with; repeatable
  --passphrase-file <file>    the passphrase to decrypt with, on the file's first line
  every row is a write by the import actor import:<importer>, its kind the least trusted
  of the row's claim and import (a row never raises trust), owned by the importer, a
  candidate (a retired row stays retired), with no grants and a new id; the gate decides
  each row. Files over 64 MiB are refused. A candidate becomes active only through engram promote
  --review: in your own person scope you accept it as its owner (ADR 0049); elsewhere a reviewer,
  a user-sourced member of its scope other than its owner, approves it (ADR 0026). Prints
  the id map; exit 1 if any row was denied

erase options (card E9.14; on this machine only; never --server):
  --person <person:id>        the person scope to erase: every item, version and status; an
                              id an older log holds with a broken character is given in
                              double quotes, as JSON writes it (card GV72)
  --handover <role>=<who>     a role scope the person holds and its successor; repeatable
  --as <principal> [--level] [--member <scope>]...   who offboards: a user-sourced member
                              of the person scope and of every role handed over
  --receipt <file>            write a signed, content-free receipt of the erasure there,
                              whole or not at all: refused before anything is erased when
                              its folder does not exist or take a file, when it is a
                              directory, a file that cannot be written, the log, its WAL
                              or shared memory, or the --key file
  --key <private.pem>         the operator's Ed25519 private key the receipt is signed with
  --reclaim                   SQLite only: after the receipt is written, secure_delete,
                              VACUUM and a truncating checkpoint, so no erased byte stays in
                              the log's file; without it, or when it fails (the receipt
                              stands, exit 1), a receipt under redaction verifies unchecked
  --store, --root, --owner, --import-valid-from, --policy, --db   the workspace, as for
                              write; a store is required and the log must exist
  the plane decides (ADR 0010), and a deny erases nothing. A receipt names the subject by
  a keyed hash, the counts, the chain head, the policy's sha256, a Merkle root over what
  was redacted, the shredded key versions, the store by its kind and keyed root and, per
  store, what it cannot prove; never content, an id, a name or a path. With --receipt the
  log and the receipt's file are checked first: nothing is erased over a log that does
  not verify or to a receipt file refused as above; a rename that fails after the erasure
  names the temporary file holding the signed receipt
  Once something is erased the report is printed, whatever fails after it. A later run
  names what an earlier one left in the store, and its receipt names the offboardings
  before it, so an erasure that lost its report or its receipt has both from the next run

twin voice options (card TW19):
  show                        (the default) your voice: the one a draft uses, confirmed or
                              a guess your agent learned, each line, and whether it is locked
  write --file <profile.json> [--sample <file>]...  your own voice, replacing the one you
                              have: limits, no action, link, handle, amount or tool name in
                              a habit; an exemplar citing a sample must be a verbatim span
                              of it; contact details are masked; with samples, its style is
                              measured on your own words (quoted replies left out)
  lock | unlock               no learner's proposal replaces a locked voice; your own write
                              still does
  seen                        mark seen your agent's lock or unlock, a notice until then
  prompt --intent <text> [--thread <file>] [--audience team|contact|other]  the drafting
                              prompt in your voice: no tools, only the thread, the intent
                              and the voice; no model is called
  label --draft <file> --to <id> --model <m> [--hide-label]  the draft with the AI label
                              first and its stamp, with the style mark against your samples
  a voice your agent learned is its guess: engram twin confirm <id> makes it yours
  with the store and actor options above; exit 1 on deny or when nothing is answered

serve options:
  --keys <file>               accept the API keys in this key file (engram key)
  --issuer <url>              accept JWT access tokens of this issuer, with:
  --jwks <url|file>             the issuer's keys
  --subjects <file>             the actor each subject of the issuer acts as
  --audience <aud>              the audience a token must carry (default the resource URL)
  --resource <url>            the server's public URL (default http://<host>:<port>)
  --insecure-loopback         no authentication: loopback only, actors self-asserted;
                              without it or a credential flag the server refuses to start
  --host <address>            127.0.0.1 (default), ::1 or localhost; another host only with
                              credentials and an https --resource (a TLS proxy in front)
  --port <n>                  the port (default 7313)
  --as <principal>  --member <scope>  the viewer the inspector shows (default none)
  --audit-scope <scope>       who is shown every policy and membership change (default role:audit)
  the open records a policy change against the log's head; the key file is reread
  at each request presenting a key, the subjects file at each presenting a token, both at a
  guard naming an audience and every 60 seconds, and each actor whose memberships, level or
  source changed is recorded (engram policy history, card GV32b)
  the workspace flags above; runs until stopped

gateway options (card GV36): POST /v1/chat/completions, so a team changes one base URL
  --upstream <url>            the OpenAI-compatible server the guarded request goes to
                              (default $ENGRAM_GATEWAY_UPSTREAM): https, or http on loopback;
                              its key is read from $ENGRAM_GATEWAY_UPSTREAM_KEY, never printed,
                              and taken out of what the upstream says where it is written whole
  --mode <mode>               annotate (default): the reply passes, its citations of memory
                              checked, with the AI label and the released items' ids in headers
                              and a last chunk; strict: for short answers from a model told to
                              cite every sentence: the whole reply when each cites a released
                              item, else one sentence saying it was withheld; it does not
                              stream; a citation shows that an item was released, not that it
                              supports the sentence
  --keys, --issuer and serve's other credential flags: who asks is the request's credential
  --insecure-loopback         no authentication: every request asks as --as (and --member)
  --deadline-ms <0..60000>    what each guard may take (default 50); one cut short releases
                              less, never more, and x-engram-guard says so; on a busy log it is
                              undecided: no memory, the chat goes on without it, strict refuses
  --guard-admission <limits>  as for serve (default 64/8,10/20,1000, or off): a guard refused is
                              503 or 429 with Retry-After, and the model is not called
  --k <1..100>                the most items released (default 10)
  --upstream-timeout-ms <n>   how long the upstream may stay silent (default 300000); a whole
                              reply may take half an hour
  --port <n>                  the port (default 7315); --host as for serve
  a request may name who else will see the answer, x-engram-audience: <id>,<id>, a purpose,
  x-engram-purpose, or ask for strict, x-engram-mode: strict
  the guard finds memory by the text index alone, by whole words, over what the log holds: a
  store's own search is not used, and a record another tool wrote is found once adopted (a pass
  at start, then one a minute); it takes the log's writer lease, as serve does, so of the two
  on one log the second is refused; what is promised is what the guard released to the model,
  not the reply

mcp options:
  --as <principal>            the one actor every tool call is made as, with source model
  --member <scope>            a scope that actor belongs to; repeatable
  --level <level>             the level it reads as (default its own)
  --http <port>               serve streamable HTTP on 127.0.0.1:<port> instead of stdio;
                              it takes serve's credential flags, and then each session is
                              the actor its credential names (no --as), or --insecure-loopback
  --supersede                 also list memory_supersede: the supersession plan, and each close
                              the agent accepts written through the gate as source model (off by default)
  --tools <profile>           agent (default): every operation of the plane as a tool, with server
                              instructions and resources; c7: condition C7's four tools
  --authority <mode>          agent profile: delegated (default) makes each governance act as the
                              launch principal with source user, content still as model; model keeps
                              one model-sourced actor. Over --server, ENGRAM_AUTHORITY_TOKEN is the
                              user-sourced key of the same actor; over --http with credentials, model
  --toolsets <list>           agent profile: only these toolsets beside core, comma-separated
                              (govern, versions, audit, review, quality, procedures, policy, twin,
                              and the CLI's data, keys, machine; default all)
  --allow-path <folder>       agent profile: a folder the CLI tools (import, erase, keys, log and
                              audit checks, doctor, installs) may also use, beside the project, the
                              workspace's .engram folder and ~/.engram-keys; repeatable
  --audit-scope <scope>       who memory_policy_history shows every policy and membership change
                              (default role:audit); over --http with credentials the key and
                              subjects files are reread and recorded as engram serve does
  --server <url> or the workspace flags above, as for the other commands

mcp install options (card E8.19): engram mcp install <harness>, one of claude-code, codex,
  cursor, vscode, gemini, devin (windsurf), opencode, claude-desktop, generic
  --project <folder>          the project whose files take the entry (default the current folder)
  --user                      the harness's user-level files instead
  --print                     write nothing; print the entry and what a run would write
  --no-skill, --no-rules      leave out the skill folder, or the always-loaded rules pointer
  --hook                      claude-code and codex: also the PreToolUse hook, checked with the rest
  --as <principal>            the server's actor, source model (default person:<OS user name>)
  --member, --level, --server or the workspace flags: carried into the entry, paths absolute;
                              over --server the entry takes no workspace flag: --root goes
                              to the hook (--hook), any other is engram serve's
  merges one engram entry into the file the harness reads, keeping every other entry; a
  changed file is backed up beside it first; a second run writes nothing; refuses a link or
  a file it cannot read, writing nothing

hook claude-code options:
  --root <folder>             a store root file tools may not touch; repeatable
  --as <principal>            who the block events are recorded as (default agent:claude-code)
  --protect <file>            a file no tool may touch, with its -wal, -shm, -journal and .lease files;
                              repeatable; with --server, name the log engram serve writes
  --server <url> or --db and --policy, as for the other commands
  reads the hook's JSON on stdin; a block answers permissionDecision deny with the reason

log verify options (on this machine only; never --server):
  --db <path|url>             the event log (default as above); read only, nothing is migrated
  --key <public.pem>          the operator's Ed25519 public key, pinned: a checkpoint signed
                              under any other key fails; without it the verdict is at best UNSIGNED
  --checkpoint <file>         a checkpoint kept outside the log (log checkpoint --out);
                              repeatable; the log must extend each; only a checkpoint given
                              here can make OK
  exit 0 OK: every check holds and a checkpoint kept outside the log (--checkpoint), signed
    and verified under the pinned key, covers the whole chain
  exit 1 FAILED: a check failed; the first broken link is named; or an error, such as no log
  exit 3 UNSIGNED: every check holds, but no checkpoint kept outside the log, signed under a
    pinned key, covers the head: no --key, no --checkpoint at the head, or only checkpoints
    stored in the log
  limit: a checkpoint verify reads from the log does not count: anyone with database access
  can cut the tail back to one, or rewrite the whole chain, and only a checkpoint kept outside
  detects it; the verdict is then UNSIGNED, never OK; events after the latest one kept are
  unprotected
  trust: verify cannot tell a checkpoint kept outside from one copied out of the log, so OK is
  only as good as where the --checkpoint file came from: give the latest one, kept where no
  one with database access can write; one copied out of the database after a cut makes OK
  after UNSIGNED: give the latest checkpoint kept outside to log checkpoint --checkpoint before
  signing a new one (it refuses a log cut behind it); never sign one at the head alone
  --projection                the projection decisions read (items, grants, counts, read counts,
                              the head, the text index) is not chained: rebuild it from the
                              events into a temporary copy and name the first difference; read
                              only; exit 0 OK, 1 DIFFERS; ENGRAM_OPERATOR_KEY lets it check
                              keyed digests of a log whose key is wrapped
  --segment <file>            a rollup or segment file (log rollup, log seal; card GV18);
                              repeatable, segments in order: each recomputes the checkpoint it
                              carries, follows the segment before it and is the cut the log
                              chains at its position; a failure is FAILED, naming the file;
                              with no log at --db, the files are checked alone

log checkpoint options:
  --db <path|url>             the event log (default as above); it must exist
  --key <private.pem>         the operator's Ed25519 private key; without it the checkpoint is unsigned
  --checkpoint <file>         a checkpoint kept outside the log; repeatable; the log must extend it
  --out <file>                also write the checkpoint there, to keep outside the log
  nothing is signed unless the whole log verifies first, every earlier signature under
  this --key and every --checkpoint given; the key is the operator's to hold, and a
  signature proves only that its holder saw that head

log rollup options (card GV18; under any erasure mode; on this machine only):
  --key <private.pem> --out <folder>   required: the checkpoint's key, the file's folder
  --through <seq>             roll up to this seq (default the head); it begins where the last
                              rollup ended
  --entries <n>               read events one file holds at most (default 50000, the most)
  --checkpoint <file>         a checkpoint kept outside the log; repeatable; the log must extend it
  a file holds at most 50000 of them and 67108864 characters of JSON, and a longer range
  makes as many files as it takes (card GV68): each a cut of its own, with its own number,
  checkpoint and transaction, so a run stopped between two leaves a log that verifies and the
  next run goes on; the projection's snapshot is saved with the last; one entry of more than
  67108864 characters is refused (engram/log/cut/size) before anything is read
  each read event's body leaves a stub (seq, id, actor, time, rule, returned ids), so every
  decision, budget and retention sweep reads as before; a read whose reason names more than
  its counts (an ask, an export, a scope listing, a by-id read, a validity time, an agent's
  act) and a read through a grant stay live; a read event holds no item content, so no
  erasure rewrites one; the file holds actor and item ids, which no erasure rewrites either;
  nothing is cut unless the log verifies first

log seal options (card GV18; under erasure.mode shred only; on this machine only):
  --key <private.pem> --out <folder>   required: the checkpoint's key, the file's folder
  --policy <preset|path>      the policy; under redact the seal is refused
                              (engram/log/seal/redaction)
  --entries <n>               chain entries one file holds at most (default 50000, the most)
  --checkpoint <file>         a checkpoint kept outside the log; repeatable; the log must extend it
  a file holds at most 50000 of them and 67108864 characters of JSON, and a longer range
  makes as many files as it takes (card GV68): each a cut of its own, with its own number,
  checkpoint and transaction, so a run stopped between two leaves a log that verifies and the
  next run goes on; the projection's snapshot is saved with the last; one entry of more than
  67108864 characters is refused (engram/log/cut/size) before anything is read
  the live log keeps every event; what an erasure would rewrite must be sealed under its
  person scope's data key (provenance is sealed in the file), or the seal is refused
  (engram/log/seal/unsealed); ENGRAM_OPERATOR_KEY names the operator key

log rebuild options (card GV19; on this machine only):
  --db <path|url>             the event log (default as above); it must exist
  --full                      replay every event, loading no snapshot
  --fast                      check a snapshot by its boundary, anchor, checkpoint and the
                              entries after it, without walking the chain before it
  a cut (log rollup, log seal) saves the projection as a snapshot its boundary commits to;
  the rebuild loads the latest one the chain vouches for, a refused one named with its check,
  and replays only the events after it (a log never cut, from every event); it repairs what
  log verify --projection names, and moves the reach epoch's generation so every handle
  meets it; ENGRAM_OPERATOR_KEY names the operator key under shred

audit export options (card E9.15; on this machine only; never --server):
  --from <iso> --to <iso>     the window, from <= ts < to, on the events' own times
  --key <private.pem>         the operator's Ed25519 private key the report is signed with
  --out <file>                write the report there (default printed)
  --db <path|url>             the event log (default as above); read only, it must exist
  --policy <preset|path>      the policy whose sha256 it names and the oracle judges by
  --as <principal> [--level] [--member <scope>]...   a viewer: only the events it may see
                              are counted, it is named by its shape, and there is no oracle
  --declare <actors.json>     the actors (id, level, memberships) the oracle judges readers
                              as; the oracle's count and the set's sha256 are given only with it
  a DSSE envelope of an in-toto Statement: counts by decision, operation and rule, the
  chain head and latest checkpoint, the policy's sha256, the schema version and the
  oracle's violations; never content, an id, an actor, a scope or a reason. Nothing is
  signed unless the log verifies first, every stored checkpoint under this --key

audit verify options (card E9.15; on this machine only; never --server):
  --report <file>             the signed report audit export wrote
  --key <public.pem>          the operator's Ed25519 public key, pinned
  --db, --policy, --as, --level, --member, --declare   as the report was exported with
  --checkpoint <file>         a checkpoint kept outside the log; repeatable; the log must extend it
  in order: envelope, signature, statement, chain, head, checkpoint, counts; the counts
  are recomputed from the log to the report's head, so a tampered report fails at its
  signature and an edited log at the chain, the head or the counts
  exit 0 OK, 1 FAILED (the failed check is named), 3 UNSIGNED (no --key)

audit ropa options (card E9.16; on this machine only; never --server):
  --policy <preset|path>      the policy the record is read from
  --db <path|url>             a log to count each level's items in, by class and status;
                              read only, it must exist (default none: the policy only)
  GDPR Article 30(1)'s fields as far as a policy states them, per scope level: the data
  subjects and classes, the reader levels and grants, the ttls and budgets, the erasure
  mode and the measures turned on; the controller, the purposes and transfers are listed
  as not held. Never content, an id, a scope, an actor or a reason. Evidence for the
  controller's record, not the record and not a certification

verify-receipt options (card E9.14; on this machine only; never --server):
  --receipt <file>            the signed receipt engram erase --receipt wrote
  --key <public.pem>          a trusted Ed25519 public key; repeatable; the receipt's
                              signature and the log's checkpoints count only under one of
                              them: after a rotation give the old and the new key
  --checkpoint <file>         a checkpoint kept outside the log; repeatable; the log must extend it
  --db, --policy              the log (read only) and the policy the offboarding ran under
  --store, --root, --owner    the store to reread (read only), at its root as it was when
                              erased from: none, a root that does not exist, another
                              identity (another store, or this one moved or renamed) or a
                              store without the log's live records is unchecked
  in order: envelope, signature, statement, chain, head, offboarding, subject, record,
  targets, complete, log, keys (under shred), each store, bytes (a SQLite log's file and
  write-ahead log, read before the log is opened read only: under shred searched for the
  wrapped keys, under redaction for slack; a Postgres log's are unread). Appends nothing
  exit 0 valid: every check ran and agreed; 1 invalid: a check failed and is named (an
  erased record or a live key present, the chain broken, a signature, a false count);
  3 unchecked: no check failed, but one could not run or found what the receipt names
  as left (a record in a store, a store's own history, a wrapped key or slack in the log's
  bytes); what no check reaches (backups, a store's own files) is listed as the receipt
  states it. A digest key held wrapped opens with $ENGRAM_OPERATOR_KEY; without it, unchecked

hook codex options (card E8.17): as hook claude-code's, read the way Codex sends them:
  Bash checked as POSIX and PowerShell, apply_patch by its file headers; --root and a
  relative --db resolve against the folder Codex starts the hook in; protects the log,
  .codex/config.toml, .codex/hooks.json and those of $CODEX_HOME (default ~/.codex);
  --as defaults to agent:codex; a block answers permissionDecision deny with the reason

hook install options (card E8.17): engram hook install claude-code | codex
  --project <folder>          the project whose .claude/settings.json or .codex/hooks.json
                              takes the entry (default the current folder)
  --user                      the user's ~/.claude/settings.json or $CODEX_HOME/hooks.json instead
  --root, --protect, --as, --server or --db and --policy: written into the entry, paths absolute
  writes that one file (and its folder), keeping every other entry; an earlier engram hook
  entry is replaced, never duplicated; a changed file is backed up beside it first; a second
  run writes nothing; refuses a link or a file that is not JSON, writing nothing

key options:
  create --keys <file> --as <principal> --source <kind> --expires <iso>  [--level] [--member]...
                              a key for that actor, printed once; the file holds its hash;
                              --delegate marks a user-sourced key for an agent's delegated acts
  list --keys <file>          every key, masked, with its actor, expiry and status
  revoke <id> --keys <file>   a key never accepted again

operator-key options (ADR 0051; every surface finds the key by $ENGRAM_OPERATOR_KEY):
  create --out <file>         a new operator key file, never overwriting one; refused in the
                              log's folder (--db, default as above) or inside a repository;
                              on Windows its access list is not checked: keep it where only you read
  rotate --out <file>         every data key and digest key of the log (--db) rewrapped under
                              a new key written to <file>, in one transaction, recorded as an
                              event (--as, default operator); the current key is
                              --operator-key <file>, else $ENGRAM_OPERATOR_KEY
  rotate --to <file>          the same, to an existing key file: the variable names one key for
                              every log on the machine, so rotate each log under the old key to it
  after a rotation the old key opens nothing in the log; copies taken before it (backups,
  free pages, the write-ahead log, dead tuples) open only with the old key, until every
  copy of it is destroyed, which is the operator's once every log under it is rotated;
  take a fresh backup

doctor options:
  --db <path|url>             the event log to check (default as above); doctor never creates one
  --policy <preset|path>      the policy to load and validate
  --root <folder>             a store folder: readable, and its memories adopted through the plane
                              on an in-memory log (counts only)
  --host and serve's credential flags: the bind engram serve would make; fails without
                              authentication, and beyond loopback without credentials

discover options (card E9.10; no plane call, no log opened):
  --home <folder>             the home whose .claude and .codex locations are walked (default yours)
  --project <folder>          a project walked for CLAUDE.md, AGENTS.md and rules; repeatable
                              (default the current folder)
  --root <folder>             a store root: a file inside one is not counted as outside; repeatable
  counts per harness and kind, then each file outside every root by path, size and time;
  no memory file is opened, no link followed, nothing written; existence only, not whether
  a harness read it; honours CODEX_HOME and autoMemoryDirectory in ~/.claude/settings.json

ingest options (cards TW21 and TW22; Claude Code and Codex sessions, pi sessions, ChatGPT and Claude
exports, mbox and EML mail, ICS calendars, Slack, Telegram, WhatsApp, LINE and Signal exports):
  scan <path>...              count each source's records by kind and the person's own typed prompts;
                              no plane call, no log opened, nothing written
  stage <path>...             write the person's own typed prompts, and nothing else, as import
                              candidates (semantic, each naming its source's sha256 and locator), each
                              judged by the gate after a screen that leaves out any prompt holding a
                              secret or personal data whatever the policy; in process only; the rows
                              allowed are kept in the person's source cache for this log, which
                              engram erase run on this machine deletes (for a Postgres log, the cache
                              lies on the machine that ran stage, and the erasure must run there)
  --dry-run                   stage: print what would be staged, each prompt's first line with its
                              file and place; nothing staged
  --allow-outside             stage: also stage session files outside Claude Code's, Codex's and pi's
                              own folders (scan and stage flag them), after checking them
  --me <id>                   an address (any case), Slack member id, Telegram user id or display name
                              (a WhatsApp name exactly, case and spacing included) a mail, calendar or
                              chat source names you by; repeatable; a third party's address or number
                              in your text becomes a pseudonym such as [email-1] (names are not
                              redacted); a mail is yours by its From header, which anyone can set, so
                              point it at your Sent folder; --dry-run prints the pseudonyms to stderr
  --include-received          stage: also stage what others wrote in those sources, as external,
                              which no grant may name, after you confirm on stdin that you may record
                              them; every shipped policy but medium-trust denies an external row in a
                              person scope, so there each is denied and stage exits 1
  --yes                       stage --include-received: confirmed, not asked
  --format <reader>           read only that format (default each file's shape decides)
  --scope <person:id>         stage: the person scope the rows go to (default the actor's own)
  --since <iso>               stage: only records written at or after this time
  --min-chars <n>             stage: only prompts of at least n characters (default 12)
  --confidence <0..1>         stage: each row's confidence (default 0.7)
  --git <repo>                stage (card TW23): the person's own commit messages as import (the commit
                              id as locator), and how many of their commits touch each folder per year
                              (three or more) as tool, read through git; never a diff or file content
  --email <address>           stage --git: an author address that is the person's; repeatable (default
                              the repository's user.email); git lets anyone write any address
  --reviews <file>            stage: review comments saved from gh api; the person's own as import
  --login <login>             stage --reviews: a login that is the person's; repeatable; required
  --include-others            stage --reviews: also colleagues' comments, as external
  a path is a file, a folder (walked for .jsonl, .json, .zip, .mbox, .eml and .ics; name a
  WhatsApp or LINE .txt export itself) or an export ZIP; each source is
  printed with its path, size and modified time; a version or shape no reader knows is refused by
  name, never guessed; stage exits 1 if a row was denied, a source refused or one left outside

tui options (card E8.15b; docs/design/tui.md):
  --no-color  --high-contrast  --ascii  --reduced-motion  --no-mouse
                              no colour (also NO_COLOR), no hue, ASCII only, no motion, the
                              mouse left to the terminal (also ENGRAM_TUI_CONTRAST=high,
                              ENGRAM_TUI_ASCII=1, ENGRAM_TUI_MOTION=reduce, ENGRAM_TUI_MOUSE=0)
  --quiet                     do not print the session's commands on quit
  --no-saved                  neither read nor write <home>/.engram/tui.json (workspace flags only)
  --screen <name>             open on home, workspace, first-run or a command's screen
  --line                      line mode, for screen readers (card E8.15e; also ENGRAM_TUI_LINE=1)
  the store, actor and export flags and --server fill its workspace; every action runs the
  plain command it shows. Refused, exit 2, when stdout or stdin is not a terminal, CI is
  set, TERM is dumb, or with --json

export options (read, write, promote, retain, lint, serve, mcp, hook claude-code):
  --otlp <url>                send each decision as an OpenTelemetry span to this OTLP/HTTP
                              traces endpoint (default $ENGRAM_OTLP_URL; none if unset)
  --export-jsonl <file>       append each decision as one JSON span a line to <file>
                              (default $ENGRAM_EXPORT_JSONL; none if unset)
  off unless named; OTEL_* variables never turn it on. A span carries the decision, its
  rule, the actor, scopes and ids, never the memory's content (ADR 0043). In process
  only: with --server, give them to engram serve

output:
  --json                      machine-readable output
  -h, --help                  this text
`;

describe("engram help", () => {
  it("prints the help text", async () => {
    const { code, out } = await cli(["--help"]);
    expect(code).toBe(0);
    expect(out).toBe(HELP);
  });

  it("prints the help text to stderr and exits 2 with no command", async () => {
    const { code, out, err } = await cli([]);
    expect(code).toBe(2);
    expect(out).toBe("");
    expect(err).toBe(HELP);
  });
});

describe("bad input", () => {
  it("rejects an unknown command", async () => {
    const { code, err } = await cli(["frobnicate"]);
    expect(code).toBe(2);
    expect(err).toContain('unknown command "frobnicate"');
  });

  it("rejects an unknown option", async () => {
    const { code, err } = await cli(["read", "--root", ".", "--owner", "dana", "--bogus"]);
    expect(code).toBe(2);
    expect(err).toContain("--bogus");
  });

  it("rejects a level that is not a scope level", async () => {
    const { code, err } = await cli(["read", "--root", ".", "--owner", "dana", "--level", "boss"]);
    expect(code).toBe(2);
    expect(err).toContain("--level");
  });
});
