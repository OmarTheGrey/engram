# Serving Engram to a team

What an operator of `engram serve` or `engram mcp --http` needs to know about the proxy in front, API keys and load. Flags and defaults: `engram --help` and AGENTS.md. Why it is so: ADR [0042](decisions/0042-verified-actors.md) and `docs/architecture.md`, "Admission control on the served path".

## Behind a TLS proxy

Beyond loopback Engram serves plain HTTP and expects a TLS proxy in front. Every client then reaches it from the proxy's address, so name that address:

```
engram serve --keys keys.json --host 0.0.0.0 --resource https://memory.example --trusted-proxy 10.0.0.5
```

Engram then reads the client's address from `X-Forwarded-For`, only on requests from that address, and only the last hop. It uses it to count wrong API keys and for nothing else.

- **The proxy must append to or overwrite `X-Forwarded-For`** with the address it saw. Most do so when asked (nginx: `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`). One that passes the header on unchanged lets a client write its own address.
- **The last hop must be the client.** With a CDN or a second proxy in front of the named one, the last hop is that CDN, and everyone behind it counts as one client. Have the named proxy write the real client's address as the last hop, or name nothing.
- **Check the address you name.** A wrong one silences the warning below and helps nothing: the real proxy is then an ordinary peer, and everyone behind it one client. Compare it with the peer address in the proxy's or the system's own connection list.
- A client on IPv6 counts by its /64.

With no proxy named, no client is told apart. `engram serve` says so at start when its `--resource` is https, and `engram doctor`, given the same flags, warns. Two things then remain possible for anyone who can reach the server:

- **Wrong keys for a known key id make its holder wait**, until this process has verified that key once. A restart forgets which keys it has verified.
- **A flood of any wrong keys makes every first use of a key wait.** At most two keys are hashed at once and 256 wait. Past that a new key, right or wrong, is answered 429 with the line's wait in `Retry-After`, about 8 seconds when full at 60 ms a hash. That is one wait, not the whole of it: while wrong keys keep arriving faster than two hashes at a time, the line is often full again when the holder comes back, and a first use can take a minute or more. Simulated, with every holder waiting as `Retry-After` says: at 60 wrong keys a second a median of 15.7 seconds and 48 at worst; at 150 a second, 55.8 and 79.9.

A key already verified is never held up. Naming the proxy closes the first for everyone but the client that sends the wrong keys, and limits each client to 30 wrong keys a minute. A flood from many addresses can still fill the line: rate limit new connections at the proxy.

## Under load

Guards (`POST /guard`, `memory_guard`) have admission control, on by default: 64 held at once, at most 8 of them one actor's, 10 a second per actor with a burst of 20, and a second's wait at most (`--guard-admission 64/8,10/20,1000`, or `off`). A refused guard gets an empty context and its reason, never an unchecked one. No other route has it.

- **The share binds before the burst.** An actor that sends 20 guards at once gets about 8 or 9 decided and the rest refused; the burst of 20 is for guards one after another.
- **One credential serving many people is one actor.** An assistant that asks for a whole team through one key has 8 guards at a time and 10 a second for all of them. Raise its share and rate, or give each person's session its own key.
- **Refusals are in no log.** `engram guard stats` counts them, and the server prints the counts on stderr each minute they change and when it stops.
- When the machine itself has no processor time left, the operating system refuses connections before Engram sees them. Those are in no count of Engram's.

## Sealing a large log

`engram log rollup` and `engram log seal` make as many files as a long log needs, at most 50,000 entries and 67 million characters of JSON each, so the memory they take is set by one file and by the items the log holds now, which each run rebuilds in memory to check them, and not by the log's length. Roll up reads first, since reads are most of a busy log. A run can be stopped at any point: the log still verifies, the files already listed stand, and the next run goes on.

Each run checks the whole log before its first file and again with its last, and holds the log's write lock while it does. Nothing else can write meanwhile, and nothing waits for it to end: on SQLite a write or a guard made then fails after about five seconds with `database is locked` (a guard records its read, so it needs the lock too), and on Postgres after its statement timeout of 30 seconds. A log of a hundred thousand events is already long enough for that. On a synthetic log of a million events (SQLite, one run on one machine) the rollup took about four minutes and the seal about two, and one check of the whole chain about half a minute. Run them when nobody is asking, and often enough that a run is short.
