# Security and privacy model

Winnow handles two sensitive things in a browser tab: a person's health details and
their AI provider key. This page says what is trusted, what is not, and which control
answers which threat. Each control names the file and the test that covers it.

## Trust boundaries

| Party | Trusted for | Not trusted for |
| --- | --- | --- |
| The visitor | Their own details | |
| Winnow's own code (this origin) | Deciding, counting, enforcing | |
| ClinicalTrials.gov | Being the registry | Its free text: sponsors write it |
| The AI model | Reading one criterion | Any decision, any instruction-following from data, any output format |
| A research site (peer) | Facts about its own studies | Its instructions and replies as instructions; receiving anything about the visitor |
| Other sites calling Winnow | Nothing | They get public registry data only |
| Winnow's relay (free demo mode only) | Passing a model call on with the site's key | Keeping anything: it logs and stores no request |

## Threats and controls

| # | Threat (OWASP LLM Top 10 where it maps) | Control | Where | Test |
| --- | --- | --- | --- | --- |
| 1 | Indirect prompt injection in registry text (LLM01) | Text that addresses a model is never sent to one; the criterion becomes "ask" | `js/guard.js` `steering`, `js/criteria.js` | "criteria parser blocks a poisoned criterion" |
| 2 | Hidden-character smuggling: Unicode tags, bidi overrides, zero-width | Tag and bidi characters block the criterion; zero-width characters are stripped before the steering check | `Guard.clean` | "guard strips hidden characters" |
| 3 | Data posing as instructions | Data is fenced with a random one-time marker; fence characters inside data are made inert | `Guard.fence`, `Judge.buildMessages` | "guard fence cannot be closed from inside" |
| 4 | Model hallucination or a flipped answer (LLM09) | One criterion per call; voting until "unknown" leads by 2 or a true/false leads by 3; red-flagged samples discarded; true/false must quote the visitor's own fact, verified by code; undecided means "ask" | `js/judge.js` | six judge tests |
| 5 | Polarity confusion on exclusion criteria | The model is never told inclusion or exclusion; code applies it | `Judge.verdict` | "polarity is applied by code" |
| 6 | Model output used as markup or code (LLM05) | Votes are parsed as strict JSON with three allowed keys; every string reaches the page through `textContent`; no `innerHTML`, no `eval` in site code; CSP `script-src 'self'` | `Judge.parseVote`, `js/app.js`, `index.html` | "judge accepts only a well-formed vote" |
| 7 | Excessive agency (LLM06) | The judge has no tools. The front agent can only call registered actions with schema-checked arguments. The one irreversible action asks the visitor in a dialog the runtime owns | `site-actions.js` | "only the erase action is irreversible" |
| 8 | Health details leaking to a peer site (LLM02) | Peer calls get no chat and no `sly_data`. On top, the page inspects the request text and declines it before the consent card if it holds an age, a contact detail or any of the visitor's conditions, medicines or history. The block is logged | `site.js` `consent`, `Guard.egressViolations` | "guard blocks partner requests" and the browser test |
| 9 | Location leaking to the model | Country and city are used only by code and are not in the facts | `Profile.facts` | "profile never puts country or city" |
| 10 | Over-collection by the registry call | The URL is built from an allow-list of six parameters; other origins are refused | `js/registry.js` | "registry sends only a condition and a place" |
| 11 | Silent third-party contact | First registry search and first model use each need a dialog; peers need the runtime's consent card; the policy is `closed` with one allowed peer | `js/app.js`, `agent-manifest.json` | browser test |
| 12 | Unbounded consumption on the visitor's key (LLM10) | 40 criteria per study, 700 characters each, 8 samples per criterion, 160 calls per study, 3 in parallel, a Stop button; runtime limits on steps and peer calls | `js/criteria.js`, `js/winnower.js` | "winnower respects the call limit" |
| 13 | Key theft by other scripts on the origin | No third-party script, style, font or image is loaded. CSP: `default-src 'none'`, `connect-src` allow-list, `form-action 'none'`, `base-uri 'none'`. The key is handled only by the runtime's own client, which sends it only to the chosen router | `index.html`, `runtime/llm.js` | browser test reports no CSP violation |
| 14 | A peer changing the router or seeing the key | Enforced by the runtime: a peer network runs on the caller's router and model | `runtime/engine.js` | upstream |
| 15 | Contact details passing through an agent | Registering interest happens in the research site's own window; the action takes a study id only and returns a reference | `desk/bridge/interest-window.js` | "a registered interest returns a reference" |
| 16 | Tampering with the disclosure record | SHA-256 hash chain, verifiable in the page | `js/ledger.js` | "ledger detects tampering" |
| 17 | Data at rest | The profile lives in `sessionStorage` for the tab and is erased by "Forget everything". With the visitor's own key nothing is sent to this site's host: it serves static files | `js/app.js` | |
| 18 | Free demo mode: the relay sees what the model sees | The page says so before the first send, in the consent dialog, the assistant panel and the sent log, and asks again if the route changes. The relay rebuilds the request from six fields, forwards no browser header, and logs and stores nothing. The private path stays one step away: with the visitor's own key the browser calls the provider directly and the relay is never used | `js/app.js`, `server/relay.js` | "the relay adds the site's key and passes on only the listed fields" |
| 19 | Abuse of the site's key through the relay (LLM10) | The key is a server secret, never in a file or a response. The relay answers only this site's and its listed partner's origins, serves one model with its own `max_tokens`, limits body size, message and tool counts, and counts calls per visitor and per day in a Durable Object. A provider's error text is not passed on. Origin checks stop pages, not scripts, so the key also carries a hard spending limit at the provider | `server/relay.js`, `server/allowance-book.js`, `worker.js` | "each visitor and the whole site have a daily allowance", "the relay answers this site and its partners, and nobody else" |
| 20 | The allowance becoming a visitor log | It stores a day, a total and one counter per visitor tag. A tag is a shortened one-day hash of the address; all tags are erased when the day changes | `server/allowance-book.js`, `Relay.visitorTag` | "the allowance keeps no address" |

## What is not covered

- The visitor's AI provider sees the health details sent to it. Choose one you trust,
  or a local model behind an OpenAI-compatible endpoint.
- Voting reduces model error; it cannot prove an answer. The design sends doubt to
  "ask the study team" and never states eligibility.
- The steering filter is a deny-list. Measured with `tools/eval-guard.mjs`: 30 of 30 on
  the set it was tuned on, 6 of 12 on a held-out set, no ordinary criterion blocked. Its
  misses are left to the fence, the strict vote format, the quote check and the vote.
  `tools/eval-judge.mjs --attacks` measures that second line on a real model.
- The public MCP endpoint has no rate limit of its own. Put the host's rate limiting in
  front of it. It holds no secrets and can only read the public registry.
- The runtime's `write` actions run without a dialog (a documented limit of the skill).
  Winnow's two writes are saving the profile, which the visitor can undo, and running a
  check, which is bounded by the call limit and preceded by a one-time dialog.
- The browser test used a scripted model. Run `tools/eval-judge.mjs` and a manual pass
  with a real key before relying on it.

## Reporting

Open a private security advisory on the repository rather than a public issue.
