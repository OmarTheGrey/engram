# In-scope papers not analysed

`not-selected.tsv` records a reason for each of the 111 core papers not selected: control-bears-on-finding 40, benchmark-covered 15, other 15 (12 surveys, 2 interview studies, 1 model-provider adversary), attack-covered 13, system-no-control-eval 11, control-same-direction 10, weak-evidence 5, near-duplicate 2.

Papers bearing on a finding, contradictions first:

| Paper | Finding | Relation | Number |
|---|---|---|---|
| 2611.23346 | Acc. | contradicts | 98.3% vs 16.7% attributed |
| 2609.33013 | Acc. | contradicts | rollback 0.0 to 1.0 |
| 2608.25553 | F4 | contradicts | told 150/150, enforced 145 |
| 2610.13267 | F3 | contradicts | 100 to 2.14 |
| 2610.24359 | F3 | contradicts | 11.1 to 0.3 |
| 2601.05504 | F1 | qualifies | 62 to 6.67 |
| 2611.09721 | F1 | qualifies | reach 5.32% |
| 2608.00426 | F2 | qualifies | 26.5 to 23.2 |
| 2611.41382 | F2 | qualifies | 12.19 to 3.92 |
| 2607.05029 | F3 | qualifies | 100 to 0 |
| 2607.14651 | F3 | qualifies | 62.55 to 10.7 |
| 2611.32085 | F3 | qualifies | 53.8 to 10.9 |
| 2609.35596 | F3 | qualifies | 29% residual |
| 2611.30913 | F3 | qualifies | misses 7% |
| 2605.03482 | F3 | qualifies | evaded 80 to 100% |
| 2403.02817 | F3 | qualifies | TPR 1.0 |
| 2609.35576 | F3 | qualifies | 104/104; 24/24 false |
| 2610.14431 | F5 | qualifies | 58.8 to 50.6 |
| 2610.07715 | F6 | qualifies | 88.5 to 0.8 |
| 2611.22113 | F6 | qualifies | 60.6 to 31.3 |
| 2611.15729 | F6 | qualifies | 0.806 to 0.861 |
| 2611.35443 | F6 | qualifies | 0.907 vs 0.996 |
| 2610.05732 | F6 | qualifies | 0.50 vs 0.97 |
| 2611.34762 | F6 | qualifies | 54.7 to 10.0 |
| 2611.40585 | F6 | qualifies | 16.8 to 0.1 |
| 2612.03740 | F6 | qualifies | 61.4 to 73.6 |
| 2606.10062 | F7 | qualifies | 0.21 to 0.00 |
| 2606.29788 | F7 | qualifies | 12.0% residual |
| 2602.17692 | F7 | qualifies | 78 to 14 |
| 2611.26983 | F7 | qualifies | 66.7 to 0.0 kept |
| 2608.00017 | F8 | qualifies | 31 to 54% false |
| 2606.06240 | Acc. | qualifies | 100 to 0 |
| 2609.36130 | F3 | supports | 77 to 90% |
| 2607.02357 | F3 | supports | above 90% |
| 2612.09027 | F3 | supports | 5 of 38 |
| 2609.35233 | F4 | supports | 0.738 vs 0.180 |
| 2608.08300 | F4 | supports | 8.8% relative |
| 2608.03509 | F7 | supports | 80% survive |
| 2611.14326 | F8 | supports | 10.6 to 3.6 |
| 2608.05563 | F8 | supports | 25 to 0 |

Omissions that would most mislead, in order. 2608.25553: a one-sentence told rule matches enforcement on stale constraints, the only counterexample to F4. 2610.24359: a critic model removes nearly all disclosure and raises task completion, against F3. 2611.23346: it evaluates the decision record. 2609.33013: it measures rollback recovery. 2610.13267: a statistics screen leaves 2%, far below F3's range. 2606.29788: provenance-cascade deletion leaks through correlated content, so lineage alone does not suffice for F7. 2607.14651: an independent twelve-defence comparison, the evidence F3 and F5 call missing. 2611.26983: lineage closure reaches zero only by deleting every record.
