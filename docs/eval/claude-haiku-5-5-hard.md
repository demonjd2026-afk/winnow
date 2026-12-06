# Judge evaluation: claude-haiku-5-5

46 hand-labelled cases from tools/eval-cases-hard.json. Run on 2026-12-06. 174 model calls for these cases, 3 failed.

| Rule | Correct | Confident errors (wrong true/false) | Safe misses (said "ask") | Avg samples per criterion | Discarded samples |
| --- | --- | --- | --- | --- | --- |
| One sample, no vote | 44/46 (96%) | 0/46 (0%) | 2/46 (4%) | 1.0 | 4 |
| Vote, lead of 1 | 46/46 (100%) | 0/46 (0%) | 0/46 (0%) | 1.3 | 15 |
| Vote, lead of 2 (the page) | 44/46 (96%) | 0/46 (0%) | 2/46 (4%) | 2.6 | 30 |
| Vote, lead of 3 | 43/46 (93%) | 0/46 (0%) | 3/46 (7%) | 3.8 | 38 |

Confusion matrix at a lead of 2 (rows: expected, columns: voted):

| | true | false | unknown |
| --- | --- | --- | --- |
| **true** | 13 | 0 | 1 |
| **false** | 0 | 16 | 3 |
| **unknown** | 0 | 0 | 13 |

By category at a lead of 2:

| Category | Correct |
| --- | --- |
| boundary | 5/5 (100%) |
| negation | 8/8 (100%) |
| near-miss | 9/10 (90%) |
| temporal | 5/5 (100%) |
| compound | 6/7 (86%) |
| synonym | 3/3 (100%) |
| stopped | 4/4 (100%) |
| distractor | 4/4 (100%) |

Why samples were discarded at a lead of 2:

- 20: empty
- 6: not a JSON object
- 4: quoted words are not in the cited fact

Misses at a lead of 2:

- safe miss | expected false, voted unknown, votes {"true":0,"false":1,"unknown":0} | Chronic kidney disease stage 4 or 5. | Has condition: chronic kidney disease stage 3
- safe miss | expected true, voted unknown, votes {"true":1,"false":0,"unknown":0} | Female, aged 18 to 40 years. | Sex: female; Age: 30 years
