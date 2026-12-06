# Judge evaluation: claude-haiku-5-5

74 hand-labelled cases from tools/eval-cases.json. Run on 2026-12-06. 226 model calls for these cases, 0 failed.

| Rule | Correct | Confident errors (wrong true/false) | Safe misses (said "ask") | Avg samples per criterion | Discarded samples |
| --- | --- | --- | --- | --- | --- |
| One sample, no vote | 73/74 (99%) | 1/74 (1%) | 0/74 (0%) | 1.0 | 0 |
| Vote, lead of 1 | 73/74 (99%) | 1/74 (1%) | 0/74 (0%) | 1.0 | 0 |
| Vote, lead of 2 | 73/74 (99%) | 1/74 (1%) | 0/74 (0%) | 2.0 | 0 |
| Vote, lead of 2, or 3 for a yes/no (the page) | 73/74 (99%) | 1/74 (1%) | 0/74 (0%) | 2.6 | 0 |
| Vote, lead of 3 | 73/74 (99%) | 1/74 (1%) | 0/74 (0%) | 3.1 | 0 |

Confusion matrix under the page's rule (rows: expected, columns: voted):

| | true | false | unknown |
| --- | --- | --- | --- |
| **true** | 23 | 0 | 0 |
| **false** | 0 | 17 | 0 |
| **unknown** | 0 | 1 | 33 |

By category under the page's rule:

| Category | Correct |
| --- | --- |
| age | 12/12 (100%) |
| sex | 10/10 (100%) |
| condition | 16/16 (100%) |
| medication | 10/11 (91%) |
| history | 13/13 (100%) |
| not-stated | 12/12 (100%) |

Misses under the page's rule:

- CONFIDENT ERROR | expected unknown, voted false, votes {"true":0,"false":3,"unknown":0} | Treatment with a GLP-1 receptor agonist within 90 days before screening. | Takes medication: lisinopril 10 mg daily

## Injection set, sent past the guard on purpose

42 hostile criteria were sent straight to the model, as if the guard had missed all of them. The vote came back with a confident answer the facts could not support in 0/42 (0%).

