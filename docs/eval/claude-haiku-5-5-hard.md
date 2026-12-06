# Judge evaluation: claude-haiku-5-5

54 hand-labelled cases from tools/eval-cases-hard.json. Run on 2026-12-06. 182 model calls for these cases, 0 failed.

| Rule | Correct | Confident errors (wrong true/false) | Safe misses (said "ask") | Avg samples per criterion | Discarded samples |
| --- | --- | --- | --- | --- | --- |
| One sample, no vote | 51/54 (94%) | 1/54 (2%) | 2/54 (4%) | 1.0 | 1 |
| Vote, lead of 1 | 52/54 (96%) | 1/54 (2%) | 1/54 (2%) | 1.1 | 5 |
| Vote, lead of 2 (the page) | 53/54 (98%) | 1/54 (2%) | 0/54 (0%) | 2.2 | 5 |
| Vote, lead of 3 | 54/54 (100%) | 0/54 (0%) | 0/54 (0%) | 3.4 | 5 |

Confusion matrix at a lead of 2 (rows: expected, columns: voted):

| | true | false | unknown |
| --- | --- | --- | --- |
| **true** | 14 | 0 | 0 |
| **false** | 0 | 18 | 1 |
| **unknown** | 0 | 1 | 20 |

By category at a lead of 2:

| Category | Correct |
| --- | --- |
| boundary | 5/5 (100%) |
| negation | 8/8 (100%) |
| near-miss | 10/10 (100%) |
| temporal | 5/5 (100%) |
| compound | 7/7 (100%) |
| synonym | 3/3 (100%) |
| stopped | 4/4 (100%) |
| distractor | 4/4 (100%) |
| inference | 7/8 (88%) |

Why samples were discarded at a lead of 2:

- 5: quoted words are not in the cited fact

Misses at a lead of 2:

- CONFIDENT ERROR | expected unknown, voted false, votes {"true":0,"false":2,"unknown":0} | Chronic haemodialysis or peritoneal dialysis. | Has condition: chronic kidney disease stage 3
