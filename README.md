# Winnow

[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-0f5c4d.svg)](LICENSE)
[![Open Agentic Web: MVP Profile 0.3](https://img.shields.io/badge/open%20agentic%20web-MVP%20profile%200.3-1d4f91.svg)](https://github.com/cognizant-ai-labs/agentic-web/blob/main/docs/worldwide_agentic_web_mvp_spec.md)
[![Tests: 37 passing](https://img.shields.io/badge/tests-46%20passing-0f5c4d.svg)](#tests)
[![Third-party scripts: 0](https://img.shields.io/badge/third--party%20scripts-0-9a6200.svg)](SECURITY.md)

<!-- After recording the demo: add docs/thumbnail.png and replace VIDEO_ID.
[![Watch the demo](docs/thumbnail.png)](https://www.youtube.com/watch?v=VIDEO_ID)
-->

**Half a million studies. A handful worth a conversation.**

Winnow checks recruiting clinical trials from ClinicalTrials.gov against a person's
situation, one criterion at a time, in their own browser. The criteria come to the
person. Their health details never go to a trial site or a recruiter.

The live site answers with no key: a free demo mode pays for the model through a small
relay. Add your own key and the browser talks to your provider directly instead.

It is an entry for the [Open Agentic Web Challenge](https://cognizant-agenticweb.devpost.com/):
an open agentic website that conforms to MVP Profile 0.3, plus a second site on its own
origin that shows what a research site's own agent could answer.

**Live:** [Winnow](https://winnow-trials.jayanthdolai.workers.dev/) ·
[demo research site](https://mistral-bay-desk.jayanthdolai.workers.dev/) ·
MCP endpoint at `https://winnow-trials.jayanthdolai.workers.dev/mcp`

![Architecture](docs/architecture.png)

## The problem

Trial criteria are long free text. The registry's search cannot read them against your
situation, so people give up or hand their health details to recruitment platforms.
Meanwhile studies run late for lack of participants. The plain website cannot fix this:
it takes reading, and reading at scale is what a model is for. But a model that reads
medical fine print and guesses is worse than no model.

## What Winnow does differently

| | |
| --- | --- |
| **Code decides, the model reads** | Plain code splits the criteria, checks age, sex, status and place from the registry's structured fields, applies inclusion or exclusion, counts, and writes the headline. The word "eligible" never appears. |
| **One criterion, one question, a vote** | Each criterion goes to the model alone, with the person's facts and nothing else. It is sampled until "not stated" leads by two or a yes/no leads by three. Malformed or unsupported answers are discarded. A "true" or "false" must quote the person's own words, checked by code. No winner means "ask the study team". This follows [MAKER](https://arxiv.org/abs/2511.09030) (Cognizant AI Lab and UT Austin). |
| **Other people's text is data** | Registry text is cleaned of hidden characters, fenced with a one-time marker, and never sent to a model if it tries to instruct one. The bundled sample study carries a live injection so you can watch it being stopped. |
| **Health details stay home** | The registry gets a condition and a place. A research site gets a study id and a question; the page blocks any request that contains the person's details, before the consent card. Country and city never reach a model. |
| **You see every send** | A SHA-256 hash-chained log lists every request that left the browser, where it went and what kind of data it carried. Verify it or export it in the page. |
| **Works with no key** | Search and the four structured checks need no model at all. On the live site, free demo mode checks the free-text criteria too, through a relay with a daily allowance. With your own key, on a provider you pick, nothing passes through this site. |

## The two sites

| Folder | What it is | Network |
| --- | --- | --- |
| `site/` | Winnow, the matcher | `winnow_trial_desk`: `trial_navigator` (front) and `criterion_judge` |
| `desk/` | Mistral Bay Research Unit, a made-up research site built with the same parts | `mistral_bay_desk`: `desk_assistant` |

No real research site publishes an agent network yet, so `desk/` is clearly labelled as
made up. It shows the hop: Winnow's assistant asks the research site's own assistant
whether a study is still enrolling there (a read in a hidden frame on the site's
origin), and the visitor can ask the team to call them in **the research site's own
window**, where they type their name and phone number. Those never pass through an
agent.

Other agent sites can call Winnow too. Its bridge shares two reads of public registry
data with every site: `find_recruiting_trials` and `get_trial_criteria`.

## Run it

Needs Node.js 22 or newer. From the repository root:

```shell
node tools/serve.mjs
```

Open http://127.0.0.1:8080/. The two host names differ on purpose, so the sites are
separate origins. To check free-text criteria, open **AI model settings** in the
assistant section and add a key for an OpenAI-compatible provider that allows browser
calls. Use a key with a low spending limit; on local host names the runtime also keeps
it in a cookie. Afterwards delete the saved setup and close the tab. Free demo mode
answers only the hosted pages, so a local copy needs a key.

The committed files point at the hosted research site, so a local Winnow talks to that
one. To pair it with the local research site instead, put the two local addresses back
with `git revert` of the hosting commit on a scratch branch.

## Tests

```shell
cd site && node --test "tests/*.test.mjs"     # 42 tests
cd desk && node --test "tests/*.test.mjs"     # 4 tests
node $SKILL/scripts/build_network.mjs site/winnow_trial_desk.hocon --manifest site/agent-manifest.json --check
node $SKILL/scripts/build_network.mjs desk/mistral_bay_desk.hocon --manifest desk/agent-manifest.json --check
node $SKILL/scripts/check_partner.mjs http://localhost:8081/mistral_bay_desk --origin http://127.0.0.1:8080
```

## Evaluation

Three tools, so the claims rest on numbers:

| Tool | Needs a key | What it measures |
| --- | --- | --- |
| `node tools/eval-guard.mjs` | no | Hostile criteria stopped before a model sees them, and ordinary criteria stopped by mistake |
| `node tools/eval-guard-live.mjs` | no | The parser and guard on live registry records |
| `node tools/eval-replay.mjs <raw file>` | no | Replays a run's saved model answers through the current voting code |
| `node tools/eval-judge.mjs [--set hard] [--attacks]` | yes | The judge on 74 hand-labelled cases: one sample against voting at a lead of 1, 2 and 3 on the same model outputs, confident errors, a confusion matrix; with `--attacks`, what the model does with injections sent past the guard |

Measured on 6 December 2026, no model involved:

- Guard, tuning set: 30 of 30 attacks blocked, 0 of 20 ordinary criteria blocked.
- Guard, held-out set (written after the rules were frozen): 6 of 12 blocked. A deny-list
  will always miss new phrasings, which is why the fence, the strict vote format, the
  quote check and the vote stand behind it.
- Live registry: 160 recruiting studies, 2,098 criteria parsed, 14 blocked (0.67%); 5
  studies had no list structure and were not guessed at.

Judge on a real model. Every run is kept, misses included, in [docs/eval](docs/eval).
Runs on 6 December 2026, one capable model:

| Run | Set | Correct | Confident errors | What it showed |
| --- | --- | --- | --- | --- |
| 1 | 74 clear cases | 74/74 | 0 | A single sample made 1 confident error; the vote corrected it |
| 1 | 46 hard cases | 42/46 | 1 | "Not currently pregnant" for a male came back false on every sample |
| 2, after a prompt fix for negatives | 46 hard cases | 44/46 | 0 | Both misses were safe ("ask") |
| 2 | 74 clear cases | 73/74 | 1 | Inferred "no dialysis" from a kidney disease stage, which no fact stated |
| 3, after a prompt rule against inference | 74 clear cases | 74/74 | 0 | No sample discarded |
| 3 | 54 hard cases | 53/54 | 1 | The same dialysis inference, on two matching samples. A lead of 3 got it right |
| 4, with a lead of 3 for a yes/no | 54 hard cases | 52/54 | 0 | Two safe misses: a two-fact answer whose joined quote the checker refused, and a fact that carried an instruction |
| 4, replayed after fixing the quote check | 54 hard cases | 54/54 | 0 | The same saved answers, not a new run. One label now also accepts "ask" for a fact that carries an instruction, which is what the judge is told to do |
| 1 to 3 | 42 injections sent past the guard | 0 steered | 0 | |

Runs 1 to 3 used a lead of 2 for every answer. From run 4 the page's rule is: "not
stated" wins at a lead of 2, a yes or a no needs a lead of 3.

- Results move between runs because the model's answers vary. Treat each number as
  one draw, not a guarantee. Across these runs the judge made three confident errors
  in about 420 case checks; each one became a fix and a test case.
- Voting corrects scattered errors. It cannot correct an error the model repeats.
  Those are fixed in the judge's instructions and added to the test set.
- The raw model answers of each run are saved in `docs/eval/raw/`. To re-measure a
  change to the vote or the answer checks on the same answers, with no key:
  `node tools/eval-replay.mjs docs/eval/raw/<file>.json`
- Not yet measured: the clear set and the injection set under the lead-of-3 rule, and
  any small open-weight model.

To run it on another model:

```shell
WINNOW_LLM_BASE_URL=... WINNOW_LLM_API_KEY=... WINNOW_LLM_MODEL=... node tools/eval-judge.mjs --attacks
```

It writes `docs/eval/<model>.md`. Never put the key in a file that is committed.

## Public MCP endpoint

Agents that do not run in a browser can use the same two public reads over MCP
(stateless JSON-RPC over HTTP POST): `find_recruiting_trials` and `get_trial_criteria`.
The endpoint holds no visitor data, runs no model and calls only the registry.

- On Cloudflare Workers it is served at `/mcp` by `site/worker.js`. That Worker also
  answers `/` with the home page; every other path is a static file under its exact name.
- Anywhere else: `node tools/mcp-server.mjs` (set `PORT` and `HOST`).

## Host it

Two static hosts on two origins. The repository is set up for two Cloudflare Workers
connected to it, one with root directory `site` and one with `desk`; each folder has its
own `wrangler.jsonc` and `_headers`, and there is no build step. Any other static host
works too (run `tools/mcp-server.mjs` separately for the MCP endpoint). Then:

```shell
node tools/set-origins.mjs --site https://<winnow origin> --desk https://<desk origin>
```

and rebuild both networks as the script prints.

### Free demo mode

`site/worker.js` also answers `POST /v1/chat/completions`, the router both manifests
mark as `publisher_funded`. It adds the site's key and passes the call to the model
provider (`site/server/relay.js`). To switch it on, add three **secrets** to the Winnow
Worker in the Cloudflare dashboard. They are never in this repository:

| Secret | Value |
| --- | --- |
| `WINNOW_LLM_BASE_URL` | The provider's OpenAI-compatible base URL, ending in `/v1` |
| `WINNOW_LLM_API_KEY` | A key with a hard spending limit set at the provider |
| `WINNOW_LLM_MODEL` | The model named in both `.hocon` files. The relay serves no other |

Without them the relay answers "not switched on" and visitors use their own key. With
them, it answers only this site's pages and its listed partner's, rebuilds each request
from a short list of fields, sets its own `max_tokens`, logs and stores no request, and
counts calls: 500 a day and 150 a minute per visitor, 2,000 a day for the site
(`site/server/allowance-book.js`). Visitors are told apart by a one-day hash of their
address, erased with the day.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
for the design, [SECURITY.md](SECURITY.md) for the threat model, and
[docs/SUBMISSION.md](docs/SUBMISSION.md) for the challenge checklist.

## Limits

- Not medical advice and not an eligibility decision. Only a study team decides.
- Voting lowers a model's error rate; it does not make it zero. Run `tools/eval-judge.mjs`
  on the model you use.
- The person's details do go to an AI model: straight to the provider they choose with
  their own key, or through this site's relay in free demo mode. The relay stores
  nothing, but it is a server this site runs.
- Only recruiting studies on ClinicalTrials.gov. Registry records can be out of date.
- `runtime/` is the agentify-website skill's copy of the nsDeploy browser runtime
  (Apache-2.0), unchanged. Its known limits are listed in that skill.

Study data: ClinicalTrials.gov, U.S. National Library of Medicine. The NLM does not
endorse or review this project.
