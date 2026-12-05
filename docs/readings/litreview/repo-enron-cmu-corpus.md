---
id: repo-enron-cmu-corpus
title: The Enron email corpus, CMU's May 2015 release, read for a twin's style and audience tests
authors: CALO Project; William W. Cohen (maintainer at CMU)
venue: dataset page at cs.cmu.edu, read 2026-12-05
year: 2015
tier: new
topics: [twin, evaluation, ingestion, privacy]
engram: [twin]
code: none found (the corpus is a tarball; the style paper's split is held at github.com/jaaack-wang/llms-implicit-writing-styles-imitation)
sources_read: [https://www.cs.cmu.edu/~enron/, gh api repos/jaaack-wang/llms-implicit-writing-styles-imitation (metadata)]
---

## Claim
The one large, real workplace mail corpus records who sent what to whom, which makes it usable to measure an audience rule at write; it states no licence, carries a redaction history at employees' request, and its page now reports a flaw that allowed forged mailboxes.

## Method
Read the dataset page on 2026-12-05. The May 7, 2015 version (`enron_mail_20150507.tar.gz`) is the only one distributed; it came from the US Federal Energy Regulatory Commission's investigation, was prepared by the CALO Project and is maintained at CMU. Some messages were removed at the request of affected employees; attachments are not included. The page asks users to be sensitive to the privacy of the people involved, and reports that in April 2026 forensic experts identified a flaw that allowed users to impersonate others, which it says probably does not affect language-processing uses.

## Key numbers
- About 150 users and about 0.5 million messages; about 1.7 GB compressed (dataset page).
- No licence stated on the page.
- The style imitation paper's Enron split (150 authors) is kept on Google Drive, not in its repository (MIT, 6 stars, last push 2026-01-16).

## What Engram borrows
A zero-call design (A1 in `docs/research/twin/07-integration-reopened.md`): each sent message an item granted to its To and Cc recipients, compared with a department-wide class grant, counting what each rule admits to each colleague. A style arm is not proposed, since it needs an attribution classifier the pre-registration has not admitted.

## What Engram does differently
Engram's twin is built from what a consenting person hands it; Enron's people never consented, so the corpus serves measurement of a rule, never a demonstration of a twin of a real person.

## Risk to our claims
The impersonation report means "authored by the person" is not guaranteed in this corpus, so any authorship-based measure on it inherits that error.

## Open question
Is a synthetic organisation with recorded audiences (as in PiSAs) a better test of the same rule than real mail without consent?

## Notes
The 1.7 GB tarball was not downloaded.
