# Architecture

![Architecture](architecture.png)

## Design goals

1. **Useful first.** A person leaves with a short list of studies and a printed sheet of
   questions for the study team.
2. **No answer without support.** Anything the system cannot ground goes to "ask".
3. **Health details stay in the browser**, except for the AI provider the person picks.
4. **Conform to MVP Profile 0.3** with the reference runtime unchanged, so any other
   agentic website can call this one and the official checks apply.
5. **Run on small models.** Each agent does one narrow thing.

## How a check runs

```text
registry text ──► Guard.clean ──► Criteria.parse ──► [I1..In, E1..En]   (code)
                                        │
                 steering text? ────────┴──► "ask", never sent to a model
profile ──► Profile.facts  (age, sex, conditions, medicines, history; no place)
for each criterion, 3 at a time:
    Judge.decide: sample 2, tally, sample more until "unknown" leads by 2,
                  a true/false leads by 3, or the cap of 8 is reached
        each sample: fenced CRITERION + fenced FACTS ──► criterion_judge prompt
        parseVote: strict JSON, 3 keys, enum answer, cited fact exists,
                   quoted words found in that fact          (else: red flag, discard)
    Judge.verdict(kind, answer): polarity applied by code ──► fits / conflict / ask
Prefilter: status, age, sex, place from structured fields     (code, no model)
Winnower.summarise: counts and a fixed-wording headline       (code)
Ledger.record: "N small questions to <router host>"
```

## Why voting, and why this shape

The MAKER paper (Meyerson et al., arXiv:2511.09030) shows that a long task can be made
reliable by splitting it into the smallest steps, voting on each step until one answer
leads by k, and discarding answers that look confused instead of repairing them. A
study's criteria are a natural fit: each criterion is already one step, the steps are
independent, and a wrong step is costly. Winnow adds two things for this domain. The
judge is not told whether a criterion includes or excludes, which removes a known source
of flipped answers. And "true" or "false" must cite and quote one of the person's own
stated facts, which code verifies, so an answer cannot rest on something the person
never said.

TrialGPT (Jin et al., Nature Communications 2024) established criterion-level matching
with a model. Winnow differs in three ways: it aggregates in code, not with a model; it
biases to "unknown"; and it runs in the patient's browser, on the patient's own key when they add one.

The bar is uneven on purpose. "Unknown" wins at a lead of 2; a "true" or "false" needs
a lead of 3. Evaluation showed why: when a model infers something the facts do not say
(no dialysis, from a kidney disease stage), it tends to repeat the inference, so two
matching samples were not independent evidence. A wrong claim costs the visitor more
than one extra question, so claims pay for one more sample.

Cost: a criterion the facts do not settle takes 2 calls, a settled one 3. A 20-criterion
study takes about 45 to 70 short calls. The cap is 160 calls per study.

## The agent network

`site/winnow_trial_desk.hocon` is the source; the build writes
`winnow_trial_desk.network.json`.

| Agent | Role | Tools |
| --- | --- | --- |
| `trial_navigator` (front) | Fills the profile from plain words, searches, runs a check, reports the result's own words | `website_*` actions, `criterion_judge`, the research site's network URL |
| `criterion_judge` | One criterion, one answer, one JSON object | none |

The page's voting harness reads `criterion_judge`'s instructions from the loaded network
and calls the runtime's own LLM client. So the published JSON is the single source of
the judge's prompt, and the visitor's key is handled only by the runtime.

## Spec conformance (MVP Profile 0.3)

| Requirement | Where |
| --- | --- |
| Public manifest and resolved, data-only network (§2, §3.3) | `agent-manifest.json`, `*.network.json`, built and checked by `build_network.mjs` |
| Browser execution, parse and validate, bounded loop (§3.1) | `runtime/`, unchanged |
| Grounded capability through registered site actions (§3.1) | `site-actions.js`: read, write and one irreversible action |
| Load a named network from a second origin after consent (§3.2) | `trial_navigator` → `mistral_bay_desk`; `peer_policy` closed |
| Pluggable inference: a default router the site pays for, and BYOK; key only to the router (§4) | `llm_router.publisher_funded` and `server/relay.js`; runtime settings panel; no key in any published file (tested) |
| Private context by exception, fail closed, user-owned writes (§5) | no `sly_data` is forwarded; egress guard; runtime dialog; interest window |
| Observable execution (§5) | runtime trace panel plus the disclosure ledger |
| Callable by peers | `bridge/bridge-actions.js`, checked with `check_partner.mjs` |

## Decisions and trade-offs

- **No CDN, no build step, two small libraries.** The page can hold an AI key in the
  browser, and the spec asks publishers to minimise third-party scripts. So nothing
  loads from another origin. The interface is ES modules and modern CSS (`light-dark()`
  themes, view transitions, `<dialog>`, `:has()`), with two self-hosted, pinned
  libraries: Motion 15 (MIT) for the hero's opening, the count-up and the screening-sheet
  illustration, and OGL 1.0 (Unlicense) for the WebGL field in the hero, which falls back
  to one still frame without WebGL or when the visitor asks for less motion. Fonts
  (Anybody, Atkinson Hyperlegible Next) and icons are self-hosted too. A component
  framework would add a build step and a dependency tree to a page whose value is that
  anyone can read exactly what runs.
- **The chat is restyled, not rebuilt.** The assistant's interface is the reference
  runtime's, unchanged. `styles.css` restyles it from the outside through its variables
  and class names, so conformance does not depend on the look.
- **Free demo mode, with the private path one step away.** The spec lets a site publish
  a default router it pays for (§4, "Default inference"). Winnow does, so that anyone can
  try a check with no key: the page calls a relay on its own origin, which adds the
  site's key from a server secret. The cost is that the relay, a server this site runs,
  sees what the model sees. The page says so before the first send and records the route
  in the sent log; the relay stores nothing; and a visitor who adds their own key leaves
  the relay out entirely, because the browser then calls their provider directly. The
  relay serves only the model named in the network files, the one the judge was
  measured on, and counts calls per visitor and per day.
- **A made-up research site.** No real site publishes an agent yet. It is labelled as
  made up everywhere, and real registry studies are never attributed to it.
- **Registry order is kept.** Winnow does not rank studies, so it cannot favour one.
- **Session storage only.** Closing the tab erases the profile.

## What to build next

- A recorded accuracy table per model from `tools/eval-judge.mjs`, published in the page.
- On-device inference (WebLLM or the browser's built-in model) behind the same judge.
- Site Desk kit as a one-file generator, and a listing in the NANDA Index.
- Plain-language rewrites of criteria, verified by the same quote check.
