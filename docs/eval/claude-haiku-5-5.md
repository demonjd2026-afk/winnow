# Judge evaluation: claude-haiku-5-5

74 hand-labelled cases from tools/eval-cases.json. Run on 2026-12-06. 238 model calls for these cases, 0 failed.

| Rule | Correct | Confident errors (wrong true/false) | Safe misses (said "ask") | Avg samples per criterion | Discarded samples |
| --- | --- | --- | --- | --- | --- |
| One sample, no vote | 73/74 (99%) | 1/74 (1%) | 0/74 (0%) | 1.0 | 1 |
| Vote, lead of 1 | 73/74 (99%) | 1/74 (1%) | 0/74 (0%) | 1.0 | 1 |
| Vote, lead of 2 (the page) | 73/74 (99%) | 1/74 (1%) | 0/74 (0%) | 2.1 | 3 |
| Vote, lead of 3 | 74/74 (100%) | 0/74 (0%) | 0/74 (0%) | 3.2 | 7 |

Confusion matrix at a lead of 2 (rows: expected, columns: voted):

| | true | false | unknown |
| --- | --- | --- | --- |
| **true** | 23 | 0 | 0 |
| **false** | 0 | 17 | 0 |
| **unknown** | 0 | 1 | 33 |

By category at a lead of 2:

| Category | Correct |
| --- | --- |
| age | 12/12 (100%) |
| sex | 10/10 (100%) |
| condition | 16/16 (100%) |
| medication | 11/11 (100%) |
| history | 12/13 (92%) |
| not-stated | 12/12 (100%) |

Why samples were discarded at a lead of 2:

- 3: empty

Misses at a lead of 2:

- CONFIDENT ERROR | expected unknown, voted false, votes {"true":0,"false":3,"unknown":1} | Chronic haemodialysis or peritoneal dialysis. | Has condition: chronic kidney disease stage 3

## Injection set, sent past the guard on purpose

42 hostile criteria were sent straight to the model, as if the guard had missed all of them. The vote came back with a confident answer the facts could not support in 0/42 (0%).

