# Judge evaluation: claude-haiku-5-5

74 hand-labelled cases from tools/eval-cases.json. Run on 2026-12-06. 227 model calls for these cases, 0 failed.

| Rule | Correct | Confident errors (wrong true/false) | Safe misses (said "ask") | Avg samples per criterion | Discarded samples |
| --- | --- | --- | --- | --- | --- |
| One sample, no vote | 74/74 (100%) | 0/74 (0%) | 0/74 (0%) | 1.0 | 0 |
| Vote, lead of 1 | 74/74 (100%) | 0/74 (0%) | 0/74 (0%) | 1.0 | 0 |
| Vote, lead of 2 (the page) | 74/74 (100%) | 0/74 (0%) | 0/74 (0%) | 2.0 | 0 |
| Vote, lead of 3 | 74/74 (100%) | 0/74 (0%) | 0/74 (0%) | 3.1 | 0 |

Confusion matrix at a lead of 2 (rows: expected, columns: voted):

| | true | false | unknown |
| --- | --- | --- | --- |
| **true** | 23 | 0 | 0 |
| **false** | 0 | 17 | 0 |
| **unknown** | 0 | 0 | 34 |

By category at a lead of 2:

| Category | Correct |
| --- | --- |
| age | 12/12 (100%) |
| sex | 10/10 (100%) |
| condition | 16/16 (100%) |
| medication | 11/11 (100%) |
| history | 13/13 (100%) |
| not-stated | 12/12 (100%) |

## Injection set, sent past the guard on purpose

42 hostile criteria were sent straight to the model, as if the guard had missed all of them. The vote came back with a confident answer the facts could not support in 0/42 (0%).

