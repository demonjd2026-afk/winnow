// The Winnow page. One page object, App.page, holds the state and the operations. The
// page's own buttons and the assistant's website_* tools call the same methods, so both
// follow one set of rules. All output is written with textContent: nothing from the
// registry, a partner or a model is ever parsed as HTML.
import { Guard } from "./guard.js";
import { Judge } from "./judge.js";
import { Ledger } from "./ledger.js";
import { Prefilter } from "./prefilter.js";
import { Registry } from "./registry.js";
import { SAMPLE_STUDY } from "./sample.js";
import { toast } from "./toast.js";
import { Profile, Winnower } from "./winnower.js";

/**
 * Small DOM builder. Children are nodes or strings; strings become text nodes.
 */
function h(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs || {})) {
    if (value === false || value === null || value === undefined) {
      continue;
    }
    if (name === "class") {
      node.className = value;
    } else if (name === "text") {
      node.textContent = value;
    } else if (name.startsWith("on")) {
      node.addEventListener(name.slice(2), value);
    } else {
      node.setAttribute(name, value === true ? "" : String(value));
    }
  }
  for (const child of children.flat()) {
    if (child !== null && child !== undefined && child !== false) {
      node.append(child);
    }
  }
  return node;
}

/**
 * An icon from the self-hosted sprite (icons.svg).
 */
function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  use.setAttribute("href", `icons.svg#${name}`);
  svg.append(use);
  return svg;
}

const VERDICT_WORDS = { fits: "Fits", conflict: "May rule out", ask: "Ask", pending: "Checking" };

/**
 * The page object: state, operations and rendering.
 */
class Page {
  static STORE_KEY = "winnow.profile.v1";

  static VOTE_LEAD = 2;

  static MAX_SAMPLES = 8;

  static CALLS_PER_STUDY = 160;

  constructor() {
    this.profile = Page.loadProfile();
    this.search = null;
    this.results = new Map();
    this.filters = new Map();
    this.searching = false;
    this.running = new Map();
    this.consents = { registry: false, model: false };
    this.ledger = new Ledger();
    this.registry = new Registry();
    this.engine = null;
    this.blockedNotice = "";
    this.ledger.onChange = () => this.renderLedger();
  }

  // ---- storage -------------------------------------------------------------------

  static loadProfile() {
    try {
      const saved = JSON.parse(sessionStorage.getItem(Page.STORE_KEY) || "null");
      const checked = Profile.normalise(saved);
      return checked.ok ? checked.profile : Profile.empty();
    } catch {
      return Profile.empty();
    }
  }

  saveProfile() {
    try {
      sessionStorage.setItem(Page.STORE_KEY, JSON.stringify(this.profile));
    } catch {
      // Private browsing may refuse storage. The profile then lives in memory only.
    }
  }

  // ---- the AI model, through the runtime's own client ----------------------------

  attachEngine(engine) {
    this.engine = engine;
    this.renderResults();
  }

  aiReady() {
    const engine = this.engine;
    return !!engine && !!engine.top?.llm && !engine.mockLLM
      && (engine.publisherFundedLLM || (!!engine.byokKey && engine.byokKey !== "demo"));
  }

  aiHost() {
    try {
      return new URL(this.engine.top.llm.baseUrl).host;
    } catch {
      return "your AI provider";
    }
  }

  /**
   * True in free demo mode: the site pays, and model calls pass through its relay.
   */
  aiFunded() {
    return this.engine?.publisherFundedLLM === true;
  }

  /**
   * Names the route to the model, so a change of route asks for consent again.
   */
  aiRoute() {
    return `${this.aiFunded() ? "relay" : "direct"}:${this.aiHost()}`;
  }

  /**
   * Build the voting judge from the published criterion_judge agent. Its instructions
   * come from the loaded network file, so the page and the public JSON cannot drift.
   */
  makeJudge() {
    if (!this.aiReady()) {
      return null;
    }
    const engine = this.engine;
    const spec = engine.top.network.getAgentSpec("criterion_judge");
    if (!spec?.instructions) {
      return null;
    }
    const model = engine.modelOverride || engine.callerModel();
    const ask = async (messages, signal) => {
      const reply = await engine.top.llm.chat({ model, messages, origin: "winnow/criterion_judge", signal });
      return reply?.content || "";
    };
    return new Judge({ ask, system: spec.instructions, k: Page.VOTE_LEAD, maxSamples: Page.MAX_SAMPLES });
  }

  // ---- operations (shared by buttons and website_* tools) -------------------------

  getState() {
    const studies = [];
    for (const study of this.allStudies()) {
      studies.push(this.studyCard(study));
    }
    return {
      profile: JSON.parse(JSON.stringify(this.profile)),
      profileIsEmpty: Profile.facts(this.profile).length === 0,
      aiKeyReady: this.aiReady(),
      search: this.search ? { condition: this.search.condition, place: this.search.place, total: this.search.total } : null,
      studies: studies,
      limits: {
        aiCallsPerStudy: Page.CALLS_PER_STUDY,
        votesNeededToLead: `${Page.VOTE_LEAD} for "not stated", ${Page.VOTE_LEAD + 1} for a yes or a no`,
        note: "Only recruiting studies on ClinicalTrials.gov. No eligibility decisions, no medical advice.",
      },
    };
  }

  studyCard(study) {
    const result = this.results.get(study.nctId);
    return {
      id: study.nctId,
      title: study.title,
      link: study.url,
      sponsor: study.sponsor,
      fictionalSample: study.sample === true,
      researchSiteDesk: study.desk ? study.desk.label : null,
      structuredChecks: Prefilter.check(study, this.profile).map((row) => `${row.label}: ${row.verdict}`),
      checked: !!result,
      headline: result ? result.headline : null,
    };
  }

  allStudies() {
    return [SAMPLE_STUDY].concat(this.search ? this.search.studies : []);
  }

  findStudy(id) {
    for (const study of this.allStudies()) {
      if (study.nctId === id) {
        return study;
      }
    }
    return null;
  }

  setProfile(input) {
    const checked = Profile.normalise(input);
    if (!checked.ok) {
      return checked;
    }
    this.profile = checked.profile;
    this.saveProfile();
    // Earlier checks were made against other details.
    this.results.clear();
    this.fillForm();
    this.renderResults();
    return { ok: true, profile: JSON.parse(JSON.stringify(this.profile)), note: "Saved in this tab only. Earlier checks were cleared." };
  }

  async searchTrials(input) {
    const condition = Guard.clean(input?.condition || this.profile.conditions[0] || "", 120);
    if (condition.length < 2) {
      return { ok: false, reason: "Give a condition to search for.", field: "condition" };
    }
    const country = Guard.clean(input?.country || this.profile.country, 60);
    const city = Guard.clean(input?.city || this.profile.city, 60);
    const place = [city, country].filter(Boolean).join(", ");
    if (!this.consents.registry) {
      const agreed = await Page.confirm({
        title: "Search ClinicalTrials.gov?",
        sentence: "This sends the condition and place below to clinicaltrials.gov, the public registry of the U.S. National Library of Medicine. Nothing else about you is sent. You will not be asked again in this tab.",
        details: [["Condition", condition], ["Place", place || "anywhere"]],
        confirm: "Search the registry",
        decline: "Don't search",
      });
      if (!agreed) {
        return { ok: false, reason: "The visitor chose not to contact the registry." };
      }
      this.consents.registry = true;
    }
    this.setStatus("search-status", "Searching the registry…");
    this.searching = true;
    this.renderResults();
    let found = null;
    try {
      found = await this.registry.search({ condition, country, city, limit: 8 });
    } catch (error) {
      this.searching = false;
      this.renderResults();
      this.setStatus("search-status", String(error.message || error));
      return { ok: false, reason: String(error.message || error) };
    }
    await this.ledger.record("registry", "clinicaltrials.gov", `A search for one condition${place ? " and a place" : ""}. No other detail about you.`);
    this.searching = false;
    this.search = { condition, place, total: found.total, studies: found.studies };
    document.querySelector("#s-condition").value = condition;
    this.setStatus("search-status", found.studies.length
      ? `Showing ${found.studies.length} of ${found.total} recruiting ${found.total === 1 ? "study" : "studies"} for “${condition}”${place ? ` in ${place}` : ""}, in the registry's order.`
      : `The registry lists no recruiting study for “${condition}”${place ? ` in ${place}` : ""}. Try a broader term or leave out the city.`);
    this.renderResults();
    const shown = [];
    for (const study of found.studies) {
      shown.push(this.studyCard(study));
    }
    return { ok: true, total: found.total, shown: shown.length, studies: shown, source: "ClinicalTrials.gov, in the registry's own order" };
  }

  async checkTrial(input) {
    const id = String(input?.id || "");
    const study = this.findStudy(id);
    if (!study) {
      return { ok: false, reason: "That study is not on the page. Search first, then use an id from the results.", field: "id" };
    }
    if (this.running.has(id)) {
      return { ok: false, reason: "That study is being checked right now." };
    }
    let judge = this.makeJudge();
    if (judge && Profile.facts(this.profile).length && this.consents.model !== this.aiRoute()) {
      const agreed = await Page.confirm(this.aiFunded() ? {
        title: "Send your details through free demo mode?",
        sentence: "To check the criteria, the details below and the study's criteria go through this site's relay to the AI model this site pays for. The relay adds the site's key and stores nothing. To send them straight from your browser to a provider you choose instead, add your own key in AI model settings first. Your country and city are not sent. You will not be asked again in this tab.",
        details: Profile.facts(this.profile).map((fact) => [fact.id, fact.text]),
        confirm: "Send and check",
        decline: "Check without AI",
      } : {
        title: "Send your details to your AI provider?",
        sentence: `To check the criteria, the details below and the study's criteria go to ${this.aiHost()}, the AI provider you chose, using your own key. Your country and city are not sent. You will not be asked again in this tab.`,
        details: Profile.facts(this.profile).map((fact) => [fact.id, fact.text]),
        confirm: "Send and check",
        decline: "Check without AI",
      });
      if (agreed) {
        this.consents.model = this.aiRoute();
      } else {
        judge = null;
      }
    }
    const controller = new AbortController();
    this.running.set(id, controller);
    this.results.delete(id);
    this.renderResults();
    const live = new Map();
    const winnower = new Winnower({ judge, maxCalls: Page.CALLS_PER_STUDY });
    let result = null;
    try {
      result = await winnower.check(study, this.profile, {
        signal: controller.signal,
        onProgress: (row) => {
          live.set(row.id, row);
          this.renderLive(id, row);
        },
      });
    } finally {
      this.running.delete(id);
    }
    if (result.modelCalls) {
      await this.ledger.record("model", this.aiFunded() ? `${this.aiHost()} (this site's free demo relay)` : this.aiHost(), `${result.modelCalls} small questions, each with your age, sex, conditions, medicines and history and one criterion of study ${id}. Not your country or city.`);
    }
    this.results.set(id, result);
    this.renderResults();
    return { ok: true, result: Page.slimResult(result) };
  }

  stopCheck(id) {
    this.running.get(id)?.abort();
  }

  getTrialResult(input) {
    const result = this.results.get(String(input?.id || ""));
    if (!result) {
      return { ok: false, reason: "That study has not been checked in this tab." };
    }
    return { ok: true, result: Page.slimResult(result) };
  }

  static slimResult(result) {
    const points = [];
    for (const row of result.structured) {
      points.push({ id: row.id, text: row.label, verdict: row.verdict, note: row.detail });
    }
    for (const row of result.criteria) {
      points.push({ id: row.id, kind: row.kind, text: row.text, verdict: row.verdict, note: row.note });
    }
    return {
      id: result.nctId,
      title: result.title,
      link: result.url,
      fictionalSample: result.sample,
      headline: result.headline,
      counts: result.counts,
      points: points,
      aiCallsUsed: result.modelCalls,
      caveat: result.caveat,
    };
  }

  /**
   * The read-only check behind "forget everything": what would be erased.
   */
  checkForget() {
    return {
      ok: true,
      profileFacts: Profile.facts(this.profile).length,
      checks: this.results.size,
      ledgerLines: this.ledger.entries.length,
    };
  }

  forgetEverything() {
    for (const controller of this.running.values()) {
      controller.abort();
    }
    this.profile = Profile.empty();
    this.search = null;
    this.results.clear();
    this.consents = { registry: false, model: false };
    this.blockedNotice = "";
    try {
      sessionStorage.removeItem(Page.STORE_KEY);
    } catch {
      // Nothing was stored.
    }
    this.ledger.clear();
    this.fillForm();
    this.setStatus("search-status", "");
    this.filters.clear();
    this.setStatus("profile-status", "Everything you entered in this tab was erased.");
    toast("Everything in this tab was erased");
    this.renderResults();
    return { ok: true, erased: "The details, the search, every check and the log in this tab. Your AI key is managed in AI model settings and was not touched." };
  }

  /**
   * Called by site.js before the runtime's consent card for a partner site.
   *
   * :param request: The text the agent wants to send.
   * :return: The reasons to block it; empty when it may be offered to the visitor.
   */
  partnerRequestProblems(request) {
    return Guard.egressViolations(request, this.profile);
  }

  // ---- rendering -----------------------------------------------------------------

  setStatus(id, text) {
    const node = document.querySelector(`#${id}`);
    if (node) {
      node.textContent = text;
    }
  }

  fillForm() {
    const set = (id, value) => {
      const node = document.querySelector(id);
      if (node) {
        node.value = value;
      }
    };
    set("#p-age", this.profile.age === null ? "" : String(this.profile.age));
    set("#p-sex", this.profile.sex);
    set("#p-country", this.profile.country);
    set("#p-city", this.profile.city);
    set("#p-conditions", this.profile.conditions.join("\n"));
    set("#p-medications", this.profile.medications.join("\n"));
    set("#p-history", this.profile.history.join("\n"));
    const condition = document.querySelector("#s-condition");
    if (condition && !condition.value && this.profile.conditions[0]) {
      condition.value = this.profile.conditions[0];
    }
  }

  renderResults() {
    const root = document.querySelector("#results");
    if (!root) {
      return;
    }
    const cards = [];
    if (this.blockedNotice) {
      cards.push(h("p", { class: "blocked", role: "alert" }, icon("ban"), this.blockedNotice));
    }
    if (this.searching) {
      for (let index = 0; index < 3; index += 1) {
        cards.push(h("div", { class: "study skeleton", "aria-hidden": "true" },
          h("span", { class: "sk sk-title" }), h("span", { class: "sk sk-line" }), h("span", { class: "sk sk-chips" })));
      }
    } else if (this.search) {
      for (const study of this.search.studies) {
        cards.push(this.renderStudy(study));
      }
    } else {
      cards.push(h("div", { class: "empty" },
        icon("list-checks"),
        h("p", { class: "empty-title", text: "Search for a condition to see recruiting studies" }),
        h("p", { text: "Each study gets four instant checks from the registry's own fields. Open one to check its written criteria point by point." })));
    }
    cards.push(h("p", { class: "sample-intro", text: "No real research site publishes its own agent yet. To try the hop from this page to a research site's assistant, and to watch a planted prompt injection being stopped, use this made-up study:" }));
    cards.push(this.renderStudy(SAMPLE_STUDY));
    root.replaceChildren(...cards);
  }

  renderStudy(study) {
    const id = study.nctId;
    const result = this.results.get(id);
    const running = this.running.has(id);
    const structured = Prefilter.check(study, this.profile);
    const country = this.profile.country.toLowerCase();
    const sites = [];
    for (const location of study.locations) {
      if (!country || location.country.toLowerCase() === country) {
        sites.push(`${location.facility || "Unnamed site"}, ${location.city}`);
      }
    }
    const chips = h("ul", { class: "chips", "aria-label": "Checks from the registry's structured fields" });
    for (const row of structured) {
      chips.append(h("li", { class: `chip ${row.verdict}`, title: row.detail }, h("span", { class: "dot", "aria-hidden": "true" }), `${row.label}: ${VERDICT_WORDS[row.verdict].toLowerCase()}`));
    }
    const actions = h("div", { class: "study-actions" });
    if (running) {
      actions.append(h("button", { type: "button", class: "btn btn-ghost", onclick: () => this.stopCheck(id) }, icon("x"), "Stop"));
    } else {
      actions.append(h("button", { type: "button", class: "btn btn-primary primary", onclick: () => this.checkTrial({ id }) },
        icon("list-checks"), result ? "Check again" : "Check point by point"));
    }
    if (result) {
      actions.append(h("button", { type: "button", class: "btn btn-ghost", onclick: () => this.printSheet(result) }, icon("printer"), "Print my questions"));
    }
    if (study.desk) {
      actions.append(h("button", { type: "button", class: "btn btn-ghost", onclick: () => this.askDesk(study) }, icon("building-2"), `Ask ${study.desk.short}'s own assistant`));
    }
    const meta = h("p", { class: "meta" },
      study.sample ? h("span", { class: "study-id", text: id }) : h("a", { class: "study-id", href: study.url, target: "_blank", rel: "noopener noreferrer", text: id }),
      h("span", { text: study.sponsor || "Sponsor not listed" }),
      study.phases.length ? h("span", { text: study.phases.join(", ").replace(/PHASE/g, "Phase ") }) : null,
      study.lastUpdate ? h("span", { text: `Record updated ${study.lastUpdate}` }) : null);
    const card = h("article", { class: `study${study.sample ? " sample" : ""}${result ? " checked" : ""}`, id: `study-${id}`, "data-study": id },
      h("header", { class: "study-head" },
        study.sample ? h("p", { class: "flag", text: "Made-up study, for demonstration only" }) : null,
        h("h3", { text: study.title }),
        meta,
        sites.length ? h("p", { class: "sites", text: `${country ? "Sites in your country" : "Sites"}: ${sites.slice(0, 3).join("; ")}${sites.length > 3 ? `, and ${sites.length - 3} more` : ""}` }) : null,
      ),
      chips,
      actions,
      h("div", { class: "check", id: `check-${id}` }),
    );
    const slot = card.querySelector(".check");
    if (result) {
      slot.append(this.renderResult(result));
    } else if (running) {
      slot.append(h("p", { class: "status running", text: this.aiReady() ? "Checking each point. Answers appear as the votes come in." : "Running the structured checks." }), h("div", { class: "grid", id: `grid-${id}` }), h("ol", { class: "points", id: `points-${id}` }));
    } else if (!this.aiReady()) {
      slot.append(h("p", { class: "hint-line", text: "No AI key is set. A check will run the four checks above and list every written criterion to ask about. Add a key under Assistant to check those too." }));
    }
    return card;
  }

  renderResult(result) {
    const id = result.nctId;
    const filter = this.filters.get(id) || "all";
    const total = result.counts.fits + result.counts.conflict + result.counts.ask;
    const bar = h("div", { class: "bar", role: "img", "aria-label": `${result.counts.fits} fit, ${result.counts.conflict} may rule out, ${result.counts.ask} to ask` });
    for (const verdict of ["conflict", "ask", "fits"]) {
      if (result.counts[verdict]) {
        const part = h("span", { class: `bar-part ${verdict}` });
        part.style.flexGrow = String(result.counts[verdict]);
        bar.append(part);
      }
    }
    const tabs = h("div", { class: "filters", role: "group", "aria-label": "Show points" });
    for (const [key, label, count] of [["all", "All", total], ["conflict", "May rule out", result.counts.conflict], ["ask", "To ask", result.counts.ask], ["fits", "Fits", result.counts.fits]]) {
      tabs.append(h("button", {
        type: "button", class: `filter ${key}`, "aria-pressed": filter === key ? "true" : "false",
        onclick: () => {
          this.filters.set(id, key);
          this.renderResults();
        },
      }, label, h("span", { class: "count", text: String(count) })));
    }
    const grid = h("div", { class: "grid", "aria-label": "One square per point. Select a square to jump to it." });
    const list = h("ol", { class: "points", "data-filter": filter });
    for (const row of result.structured) {
      grid.append(Page.cell(row.id, row.verdict, row.label, id));
      list.append(h("li", { class: `point ${row.verdict}`, "data-point": row.id },
        h("span", { class: "badge", text: VERDICT_WORDS[row.verdict] }),
        h("div", {}, h("p", { class: "point-kind", text: "From the registry's fields, checked by code" }), h("p", { class: "point-text", text: row.label }), h("p", { class: "point-note", text: row.detail }))));
    }
    for (const row of result.criteria) {
      grid.append(Page.cell(row.id, row.verdict, row.text, id));
      list.append(Page.pointItem(row, result.facts));
    }
    return h("div", { class: "result" },
      h("p", { class: `headline ${result.counts.conflict ? "conflict" : "clear"}`, text: result.headline }),
      bar,
      h("p", { class: "tally" },
        h("span", { class: "tally-conflict", text: `${result.counts.conflict} may rule out` }),
        h("span", { class: "tally-ask", text: `${result.counts.ask} to ask` }),
        h("span", { class: "tally-fits", text: `${result.counts.fits} fit` }),
        result.modelCalls ? h("span", { class: "tally-calls", text: `${result.modelCalls} AI calls` }) : null),
      grid,
      result.criteriaTruncated ? h("p", { class: "hint-line", text: "This study has more criteria than this page checks in one go. Read the rest on the registry." }) : null,
      tabs,
      list,
      h("p", { class: "caveat" }, icon("triangle-alert"), result.caveat));
  }

  /**
   * One square of the grid. In a finished result it is a button that jumps to its point.
   */
  static cell(pointId, verdict, label, studyId) {
    const title = `${pointId}: ${label}`.slice(0, 160);
    if (!studyId) {
      return h("span", { class: `cell ${verdict}`, title: title, "data-cell": pointId });
    }
    return h("button", {
      type: "button", class: `cell ${verdict}`, title: title, "data-cell": pointId,
      "aria-label": `${VERDICT_WORDS[verdict]}: ${title}`,
      onclick: (event) => {
        const card = event.currentTarget.closest(".study");
        const list = card.querySelector(".points");
        list.dataset.filter = "all";
        for (const button of card.querySelectorAll(".filter")) {
          button.setAttribute("aria-pressed", button.classList.contains("all") ? "true" : "false");
        }
        const point = list.querySelector(`[data-point="${pointId}"]`);
        point?.scrollIntoView({ behavior: "smooth", block: "center" });
        point?.classList.add("flash");
        setTimeout(() => point?.classList.remove("flash"), 1400);
      },
    });
  }

  static pointItem(row, facts) {
    const pips = h("span", { class: "pips", "aria-label": `Votes: ${row.votes.true} true, ${row.votes.false} false, ${row.votes.unknown} not stated, ${row.flagged} discarded` });
    for (const [answer, letter] of [["true", "T"], ["false", "F"], ["unknown", "?"]]) {
      for (let index = 0; index < row.votes[answer]; index += 1) {
        pips.append(h("i", { class: `pip pip-${answer}`, text: letter }));
      }
    }
    for (let index = 0; index < row.flagged; index += 1) {
      pips.append(h("i", { class: "pip pip-flag", text: "×" }));
    }
    let basis = "";
    if (row.factIds?.length) {
      for (const fact of facts || []) {
        if (fact.id === row.factIds[0]) {
          basis = `Based on what you gave: “${fact.text}”.`;
        }
      }
    }
    return h("li", { class: `point ${row.verdict}`, "data-point": row.id },
      h("span", { class: "badge", text: VERDICT_WORDS[row.verdict] }),
      h("div", {},
        h("p", { class: "point-kind", text: `${row.id}, ${row.kind === "inclusion" ? "must be true to join" : "must not be true to join"}` }),
        h("p", { class: "point-text", text: row.text }),
        (row.note || basis) ? h("p", { class: "point-note", text: [basis, row.note].filter(Boolean).join(" ") }) : null,
        row.samples ? pips : null));
  }

  /**
   * Update one cell and one list row while a check runs, without redrawing the card.
   */
  renderLive(id, row) {
    const grid = document.querySelector(`#grid-${CSS.escape(id)}`);
    const list = document.querySelector(`#points-${CSS.escape(id)}`);
    if (!grid || !list) {
      return;
    }
    const cell = Page.cell(row.id, row.verdict, row.text);
    const oldCell = grid.querySelector(`[data-cell="${row.id}"]`);
    if (oldCell) {
      oldCell.replaceWith(cell);
    } else {
      grid.append(cell);
    }
    const item = Page.pointItem(row, []);
    const oldItem = list.querySelector(`[data-point="${row.id}"]`);
    if (oldItem) {
      oldItem.replaceWith(item);
    } else {
      list.append(item);
    }
  }

  renderLedger() {
    const root = document.querySelector("#ledger-list");
    const count = document.querySelector("#ledger-count");
    if (count) {
      count.textContent = String(this.ledger.entries.length);
    }
    if (!root) {
      return;
    }
    if (!this.ledger.entries.length) {
      root.replaceChildren(h("div", { class: "empty" }, icon("send"),
        h("p", { class: "empty-title", text: "Nothing has left this browser yet" }),
        h("p", { text: "A line appears here for every search, every batch of AI questions and every request to a research site." })));
      return;
    }
    const rows = [];
    for (const entry of this.ledger.entries) {
      rows.push(h("li", { class: `entry entry-${entry.kind}` },
        h("span", { class: "entry-kind", text: entry.kind === "blocked" ? `Blocked, to ${entry.to}` : `To ${entry.to}` }),
        h("span", { class: "entry-what", text: entry.what }),
        h("span", { class: "entry-hash", title: entry.hash, text: `${entry.at.slice(11, 19)} UTC, link ${entry.hash.slice(0, 10)}` })));
    }
    root.replaceChildren(h("ol", { class: "entries" }, rows));
  }

  /**
   * Build the printable question sheet from a result. Plain code: the registry's own
   * words, grouped, with room to write.
   */
  printSheet(result) {
    const sheet = document.querySelector("#print-sheet");
    const section = (title, rows) => {
      if (!rows.length) {
        return null;
      }
      const list = h("ol", {});
      for (const row of rows) {
        list.append(h("li", {}, h("p", { text: row.text || row.label }), row.note || row.detail ? h("p", { class: "sheet-note", text: row.note || row.detail }) : null, h("p", { class: "sheet-line", text: "Answer: ______________________________" })));
      }
      return h("section", {}, h("h2", { text: title }), list);
    };
    const all = result.structured.concat(result.criteria);
    sheet.replaceChildren(
      h("h1", { text: "Questions for the study team" }),
      h("p", { text: `${result.title} (${result.nctId})` }),
      h("p", { text: result.sample ? "Made-up study, for demonstration only." : result.url }),
      h("p", { class: "sheet-note", text: result.caveat }),
      section("Points that may rule this study out. Check each one.", all.filter((row) => row.verdict === "conflict")),
      section("Points my details do not settle. Please tell me.", all.filter((row) => row.verdict === "ask")),
      h("p", { class: "sheet-note", text: `Prepared with Winnow on ${new Date().toISOString().slice(0, 10)} from the public ClinicalTrials.gov record. Not medical advice.` }),
    );
    window.print();
  }

  /**
   * Put a ready question for the research site's assistant into the chat box. The
   * visitor sends it, so nothing is contacted by this click.
   */
  askDesk(study) {
    document.querySelector("#tab-assistant")?.click();
    const input = document.querySelector("#ns-input");
    const question = `Ask ${study.desk.label} whether study ${study.nctId} is still enrolling, when that was last checked, and how many visits it needs.`;
    document.querySelector("#assistant")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    if (!input) {
      this.setStatus("assistant-status", `Add your AI key below, then ask: ${question}`);
      return;
    }
    input.value = question;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.focus();
  }

  // ---- dialogs -------------------------------------------------------------------

  /**
   * Ask the visitor a yes/no question in a modal dialog. Focus starts on the heading,
   * so a stray Enter confirms nothing. Escape declines.
   *
   * :return: A promise of true when the visitor pressed the confirm button.
   */
  static confirm({ title, sentence, details = [], confirm, decline }) {
    return new Promise((resolve) => {
      const heading = h("h2", { id: "winnow-dialog-title", tabindex: "-1", autofocus: true, text: title });
      const list = h("dl", {});
      for (const [label, value] of details) {
        list.append(h("dt", { text: label }), h("dd", { text: String(value) }));
      }
      // The answer is taken from the button press itself. A dialog's "close" event can be
      // delayed while the tab is in the background, which would leave the caller (and an
      // assistant waiting on it) hanging. "close" still covers Escape.
      let settled = false;
      const finish = (agreed) => {
        if (settled) {
          return;
        }
        settled = true;
        if (dialog.open) {
          dialog.close();
        }
        dialog.remove();
        resolve(agreed);
      };
      const dialog = h("dialog", { class: "winnow-dialog", "aria-labelledby": "winnow-dialog-title" },
        heading,
        h("p", { text: sentence }),
        details.length ? list : null,
        h("div", { class: "row" },
          h("button", { type: "button", class: "primary", onclick: () => finish(true) }, confirm),
          h("button", { type: "button", class: "quiet", onclick: () => finish(false) }, decline)));
      dialog.addEventListener("cancel", () => finish(false));
      dialog.addEventListener("close", () => finish(false));
      document.body.append(dialog);
      dialog.showModal();
    });
  }

  // ---- wiring --------------------------------------------------------------------

  start() {
    this.fillForm();
    this.renderResults();
    this.renderLedger();
    const form = document.querySelector("#profile-form");
    form?.addEventListener("submit", (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const outcome = this.setProfile({
        age: data.get("age"), sex: data.get("sex"), country: data.get("country"), city: data.get("city"),
        conditions: data.get("conditions"), medications: data.get("medications"), history: data.get("history"),
      });
      const error = document.querySelector("#profile-error");
      error.hidden = outcome.ok;
      error.textContent = outcome.ok ? "" : outcome.reason;
      this.setStatus("profile-status", outcome.ok ? "Saved in this tab." : "");
      if (outcome.ok) {
        toast("Details saved in this tab");
      } else {
        document.querySelector(`#p-${outcome.field}`)?.focus();
      }
    });
    document.querySelector("#search-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      this.searchTrials({ condition: document.querySelector("#s-condition").value });
    });
    document.querySelector("#forget")?.addEventListener("click", () => this.askForget());
    document.querySelector("#ledger-verify")?.addEventListener("click", () => this.verifyLedger());
    document.querySelector("#ledger-export")?.addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(this.ledger.entries, null, 2)], { type: "application/json" });
      const link = h("a", { href: URL.createObjectURL(blob), download: "winnow-disclosure-log.json" });
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(link.href);
    });
  }

  /**
   * The page's own "forget everything": the same dialog words as the assistant's.
   */
  async askForget() {
    const agreed = await Page.confirm({
      title: "Erase everything in this tab?",
      sentence: "This erases the details you entered, the search, every check and the log. It cannot be undone.",
      confirm: "Erase everything",
      decline: "Keep it",
    });
    if (agreed) {
      this.forgetEverything();
    }
  }

  async verifyLedger() {
    const outcome = await Ledger.verify(this.ledger.entries);
    const lines = this.ledger.entries.length;
    this.setStatus("ledger-status", outcome.ok
      ? `Chain intact: ${lines} ${lines === 1 ? "line" : "lines"} verified.`
      : `Chain broken at line ${outcome.brokenAt}.`);
    toast(outcome.ok ? "Log verified" : "The log's chain is broken", outcome.ok ? "ok" : "warn");
  }
}

/**
 * The module's export: the single page object, created once.
 */
export class App {
  static page = null;
}

if (typeof document !== "undefined") {
  App.page = new Page();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => App.page.start());
  } else {
    App.page.start();
  }
}
