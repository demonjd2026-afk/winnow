# Submission notes (Open Agentic Web Challenge)

Deadline: 11 January 2027, 8:00 am Pacific. Judges read the text description first, and
an automated script checks conformance before that.

## Checklist

- [x] Deploy `site/` and `desk/` to two https origins; run `tools/set-origins.mjs`; rebuild both networks.
      Live at https://winnow-trials.jayanthdolai.workers.dev and https://mistral-bay-desk.jayanthdolai.workers.dev.
- [x] `check_partner.mjs` passes for both live URLs.
- [ ] Run the official validation script when it is published.
- [x] Free demo mode: the three secrets set on the Winnow Worker, and a check of the live chat with no key.
- [ ] A hard spending limit on the relay's key at the provider.
- [x] Manual pass on the live sites, no key: profile by chat, check the sample study, the desk hop, the interest window (reference returned, details not), ledger verify. Earlier, with a key: search and a real study.
- [ ] Run `tools/eval-judge.mjs --attacks` on a small open model and one stronger model; commit `docs/eval/*.md` and put the numbers in the description.
- [ ] Open a pull request adding both sites to `docs/agentic_websites.md` in agentic-web.
- [ ] Video under 2 minutes, public on YouTube, your own narration, the site running in a browser, no third-party logos or music.
- [ ] At least one screenshot. Keep both sites live until 18 January, 5 pm Pacific, and longer if asked.
- [ ] If you use Otari: the account email and one or two sentences on a problem met and how it could improve.
- [ ] State which model sizes you tested, as the organisers asked.

## Text description (draft)

**Winnow: clinical trial criteria come to you, not your health data to them.**

Trial criteria are long free text. The registry's search cannot read them against your
situation, so people give up or hand their details to recruitment platforms, and studies
run late for lack of participants. A plain website cannot solve this, because it takes
reading. A model that reads medical fine print and guesses is not acceptable either.

Winnow is an open agentic website that runs the check in the visitor's browser. It
answers with no key, in a free demo mode with a daily allowance, or on the visitor's own
key, in which case nothing passes through the site:

- Plain code splits a study's criteria and checks age, sex, status and place.
- Each free-text criterion is one small question to a narrow agent, `criterion_judge`,
  sampled until one answer leads by two votes. Malformed answers are discarded. A "true"
  or "false" must quote the visitor's own words, verified by code. This follows MAKER
  (maximal decomposition, first-to-ahead-by-k voting, red-flagging). The model never
  learns whether a criterion includes or excludes: code applies that.
- Code counts the result and writes the headline. It never says "eligible". Unsettled
  points become a printable sheet of questions for the study team.
- Registry text is treated as hostile: hidden characters stripped, data fenced, text
  that addresses a model never sent to one. The sample study carries a live injection.
- The registry gets a condition and a place. A research site's agent, on a second origin,
  gets a study id and a question after a consent card; the page blocks any request that
  contains the visitor's details. Contact details are typed in the research site's own
  window and never reach an agent.
- A hash-chained log shows every send. Search and structured checks need no model.

**Technological implementation.** Conforms to MVP Profile 0.3 with the reference runtime
unchanged: public manifest and network, six site actions, a closed peer policy, a peer
on a second origin with a shared read and a shared write, and a bridge that shares two
public reads with every site. A publisher-funded router with per-visitor and daily
allowances, so judges can try it with no key. 48 unit tests, the official build and partner checks, and
a browser test against the live registry. Strict CSP, zero third-party scripts.
Measured on one model so far, every run published with its misses: 0 of 42 injections sent past the guard produced an unsupported answer; on 128 labelled cases the judge made three confident errors across four runs, each turned into a fix and a test case, and the latest run made none.

**Design.** The first screen says what Winnow does and offers one button, "Try the sample
check", that fills in a made-up person and starts a real check, with the usual consent
dialog first. Behind the headline a quiet field of points passes three screens and thins
out at each one: the tagline as a picture, drawn with WebGL, with a still frame where
WebGL or motion is not wanted. Below it the workspace is one surface in three panes:
your details, the studies, and the assistant with the sent log. A result shows one dot
per criterion (shape as well as colour carries the verdict), the votes behind each
point, filters, and a printable question sheet. The assistant's pane fits the window so
the composer is always in view; its chat is the reference runtime's, restyled from
outside. Light and dark themes, an action palette (Ctrl or Cmd K), a menu on small
screens. Readable type (Atkinson Hyperlegible Next), keyboard and screen-reader support,
text and field contrast checked, reduced motion respected.

**Potential impact.** Patients and caregivers get a private first pass and better
questions. Research sites get a way to say "still enrolling here" in their own voice,
with no recruitment platform in the middle. Shared with the community: the guard,
judge and ledger modules, the Site Desk pattern in `desk/`, and two public reads any
agent site can call.

**Quality of the idea.** It uses the one property only this architecture has: other
parties' logic runs in the visitor's browser, so the data never has to travel.

## Video script (about 1 min 50 s at an easy pace; record your own voice)

| Time | On screen | Say |
| --- | --- | --- |
| 0:00 | Title card over the hero | "To join a clinical trial, you first hand your medical history to a stranger. What if the fine print came to you instead?" |
| 0:10 | Fill the form | "This is Winnow. I describe a person: fifty-eight, type 2 diabetes, kidney disease, two medicines. It stays in this tab." |
| 0:24 | Search, consent dialog, results | "The registry only gets a condition and a country, and I approve that first. These are live recruiting studies." |
| 0:38 | Click Check, grid fills | "Now the check. Every criterion is one small question, asked several times. An answer only counts if it wins the vote and quotes my own words." |
| 0:56 | Open the points, hover E4 and E5 | "This one may rule the study out, because of a medicine I listed. And this criterion tried to instruct the model. It was never sent." |
| 1:12 | Headline and print sheet | "Code writes the result. It never says eligible. What it cannot settle becomes my list of questions for the study team." |
| 1:24 | Ask the desk, consent card, reply | "The research site runs its own agent, on its own website. Mine asks it one thing: are you still enrolling? Only the study id leaves." |
| 1:38 | Ledger, verify | "And here is everything that left my browser, chained and verifiable." |
| 1:46 | Hero | "Half a million studies. A handful worth a conversation. Your data stayed home." |
