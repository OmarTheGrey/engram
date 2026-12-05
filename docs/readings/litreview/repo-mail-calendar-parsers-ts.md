---
id: repo-mail-calendar-parsers-ts
title: "Mail and calendar parsers reachable from Node: postal-mime, mailparser, imapflow, nodemailer, ical.js, node-ical"
authors: Andris Reinman and Postal Systems; Philipp Kewisch (ical.js); Jens Maus (node-ical)
venue: repositories and npm, 2026
year: 2026
tier: new
topics: [twin, ingestion, parser, email]
engram: [twin, govern]
code: https://github.com/postalsys/postal-mime (MIT-0, 570 stars, pushed 2026-11-30)
sources_read: [gh api repos and LICENSE files for postalsys/postal-mime, nodemailer/mailparser, postalsys/imapflow, nodemailer/nodemailer, kewisch/ical.js, jens-maus/node-ical; README of postal-mime and mailparser; npm view for each]
---

## Claim
A twin can read a person's exported mail and calendar with two small, permissive packages and no service: postal-mime for RFC 822 messages and ical.js for RFC 5545 calendars; mailparser, the older default, now points users to postal-mime.

## Method
Read each repository's metadata, LICENSE file and README head, and npm's version, licence, release dates and dependencies, on 2026-12-05. Nothing was installed or run.

## Key numbers
- postal-mime: LICENSE file is MIT-0 (no notice condition), npm 4.2.1 published 2026-11-10, "Zero dependencies", needs Node 20 or newer; 570 stars.
- mailparser: README says "in maintenance mode ... For new projects, please consider using PostalMime"; LICENSE wording is MIT-0 while npm says MIT; 3.15.2; 1,675 stars.
- imapflow: LICENSE wording MIT-0, npm says MIT, 2.12.2; 588 stars. nodemailer: MIT-0, 10.6.3; 17,721 stars.
- ical.js: MPL-2.0, 2.2.1 published 2025-08-08, no dependencies; 1,187 stars.
- node-ical: Apache-2.0, 0.27.7 published 2026-11-27, depends on `rrule-temporal` and `temporal-polyfill`; 175 stars.

## What Engram borrows
`packages/ingest` readers for mbox, EML and ICS (`docs/research/twin/06-ingestion-and-interop.md`, TW-ING-3): an RFC 4155 mbox splitter of our own, postal-mime per message, ical.js for events, all pinned exactly and older than two weeks. imapflow and nodemailer only if a live mailbox or a mail front door is ever wanted.

## What Engram does differently
A parser returns everything; Engram's reader keeps the person's own words (authorship by `From` and the Sent label) and reduces third parties to pseudonyms or counts before anything is staged.

## Risk to our claims
MIT-0 is not named in `docs/conventions/absorption.md`'s list; it is more permissive than MIT, but the lead should confirm it for a dependency row. ical.js under MPL-2.0 must stay unmodified (depend only).

## Open question
Is quote stripping (cutting the quoted reply from an owner's mail) reliable enough on synthetic fixtures to trust the authorship test, or should every owner mail be split by a model?

## Notes
The npm licence field and the LICENSE file disagree for mailparser and imapflow; the convention says the file is the fact.

For postalsys/postal-mime, GitHub's API reports the licence as NOASSERTION, while its package.json says MIT-0 and the licence file is `LICENSE.txt` (checked with `gh api` on 2026-12-05). Card TW22 rereads that file at the version it depends on.

Related notes: `repo-doc-parsers-ts.md` (the earlier note on document parsers reachable from TypeScript; it does not cover mail or calendar formats).
