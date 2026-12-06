// The research unit's page: renders the status board and the study list from DeskStore,
// and runs the page's own "ask for a call" form through the same rules the bridge uses.
import { InterestWindow } from "../bridge/interest-window.js";
import { DeskStore } from "./desk-data.js";

/**
 * Small helpers for building the page without HTML strings.
 */
class Dom {
  static el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) {
      node.className = className;
    }
    if (text) {
      node.textContent = text;
    }
    return node;
  }

  static icon(name) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "icon");
    svg.setAttribute("aria-hidden", "true");
    const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", `icons.svg#${name}`);
    svg.append(use);
    return svg;
  }

  /**
   * "2026-12-04" as "4 December 2026". The stored date has no time zone, so it is read
   * and printed in UTC and never shifts by a day.
   */
  static date(iso) {
    const format = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
    return format.format(new Date(`${iso}T00:00:00Z`));
  }
}

class Page {
  getState() {
    return DeskStore.status("");
  }

  getStudyStatus(args) {
    return DeskStore.status(args?.studyId || "");
  }

  start() {
    this.form = document.querySelector("#interest-form");
    this.select = document.querySelector("#interest-study");
    this.status = document.querySelector("#interest-status");
    this.renderBoard();
    this.renderStudies();
    this.renderCallers();
    this.form.addEventListener("submit", (event) => this.submit(event));
    new Chrome().start();
  }

  static stateLabel(study) {
    return study.enrolling ? "Taking new participants" : "Closed to new participants";
  }

  static state(study) {
    const pill = Dom.el("span", `state ${study.enrolling ? "open" : "closed"}`);
    pill.append(Dom.icon(study.enrolling ? "check" : "ban"), Page.stateLabel(study));
    return pill;
  }

  /**
   * The hero's board: one row per study, with the site's own status and check date.
   */
  renderBoard() {
    const rows = document.querySelector("#board-rows");
    let open = 0;
    let latest = "";
    for (const study of DeskStore.STUDIES) {
      open += study.enrolling ? 1 : 0;
      latest = study.lastChecked > latest ? study.lastChecked : latest;
      const row = Dom.el("li", "board-row");
      const link = Dom.el("a", "board-link");
      link.href = `#study-${study.id}`;
      const text = Dom.el("span", "board-text");
      text.append(Dom.el("span", "board-id", study.id), Dom.el("span", "board-title", study.title));
      link.append(text, Page.state(study));
      row.append(link);
      rows.append(row);
    }
    const total = DeskStore.STUDIES.length;
    document.querySelector("#board-count").textContent = `${open} of ${total} studies taking new participants`;
    document.querySelector("#board-checked").textContent = `Checked by the site on ${Dom.date(latest)}`;
  }

  renderStudies() {
    const list = document.querySelector("#study-list");
    for (const study of DeskStore.STUDIES) {
      list.append(this.studyCard(study));
      if (study.enrolling) {
        const option = Dom.el("option", "", `${study.id}: ${study.title}`);
        option.value = study.id;
        this.select.append(option);
      }
    }
  }

  studyCard(study) {
    const card = Dom.el("article", `study ${study.enrolling ? "open" : "closed"}`);
    card.id = `study-${study.id}`;
    const head = Dom.el("header", "study-head");
    head.append(Dom.el("span", "study-id", study.id), Page.state(study));
    const facts = Dom.el("dl", "facts");
    facts.append(
      Page.fact("calendar", "Visits", study.visits),
      Page.fact("globe", "Languages", study.languages.join(", ")),
      Page.fact("map-pin", "Travel support", study.travelSupport),
    );
    const foot = Dom.el("footer", "study-foot");
    foot.append(Dom.el("p", "study-checked", `Last checked by the site on ${Dom.date(study.lastChecked)}`));
    if (study.enrolling) {
      const ask = Dom.el("button", "btn btn-primary");
      ask.type = "button";
      ask.append(Dom.icon("phone"), "Ask for a call");
      ask.setAttribute("aria-label", `Ask for a call about ${study.id}`);
      ask.addEventListener("click", () => this.chooseStudy(study.id));
      foot.append(ask);
    }
    card.append(head, Dom.el("h3", "", study.title), Dom.el("p", "study-note", study.statusNote), facts, foot);
    return card;
  }

  static fact(icon, label, value) {
    const wrap = Dom.el("div", "fact");
    const term = Dom.el("dt");
    term.append(Dom.icon(icon), label);
    wrap.append(term, Dom.el("dd", "", value));
    return wrap;
  }

  /**
   * The sites allowed to open the call-back window, read from the bridge's own list so
   * the page cannot say something the bridge does not enforce.
   */
  renderCallers() {
    const list = document.querySelector("#callers");
    for (const origin of InterestWindow.CALLERS) {
      const item = Dom.el("li");
      const link = Dom.el("a", "", new URL(origin).host);
      link.href = origin;
      link.rel = "noopener noreferrer";
      link.append(Dom.icon("external-link"));
      item.append(link);
      list.append(item);
    }
  }

  chooseStudy(id) {
    this.select.value = id;
    document.querySelector("#call").scrollIntoView({ block: "start" });
    this.form.elements.name.focus({ preventScroll: true });
  }

  submit(event) {
    event.preventDefault();
    const store = new DeskStore();
    const request = { studyId: this.select.value };
    const details = { name: this.form.elements.name.value, phone: this.form.elements.phone.value };
    const first = Object.values(store.detailErrors(request, details))[0];
    if (first) {
      this.say(first, false);
      return;
    }
    const done = store.submit(request, details);
    this.form.reset();
    this.say(`${done.summary} Your reference is ${done.reference}.`, true);
  }

  say(text, ok) {
    this.status.hidden = false;
    this.status.textContent = text;
    this.status.classList.toggle("ok", ok);
  }
}

/**
 * The page's frame: theme switch, the masthead's border once the page scrolls, and the
 * current section in the navigation.
 */
class Chrome {
  static STORAGE_KEY = "mistralbay.theme";

  start() {
    this.toggle = document.querySelector("#theme-toggle");
    this.toggle.addEventListener("click", () => this.switchTheme());
    this.labelToggle();
    // The small-screen menu is a popover: Escape and a click outside close it without
    // code. Choosing a link closes it here.
    const menu = document.querySelector("#menu");
    menu?.addEventListener("click", (event) => {
      if (event.target.closest("a")) {
        menu.hidePopover?.();
      }
    });
    const masthead = document.querySelector("#masthead");
    const mark = () => masthead.classList.toggle("scrolled", window.scrollY > 8);
    window.addEventListener("scroll", mark, { passive: true });
    mark();
    this.watchSections();
  }

  theme() {
    const chosen = document.documentElement.dataset.theme;
    if (chosen === "light" || chosen === "dark") {
      return chosen;
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }

  switchTheme() {
    const next = this.theme() === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(Chrome.STORAGE_KEY, next);
    } catch (error) {
      // Storage can be unavailable. The choice then lasts for this visit only.
    }
    this.labelToggle();
  }

  labelToggle() {
    const dark = this.theme() === "dark";
    this.toggle.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
    this.toggle.classList.toggle("is-dark", dark);
  }

  watchSections() {
    const links = new Map();
    for (const link of document.querySelectorAll(".mainnav a")) {
      const target = document.querySelector(link.getAttribute("href"));
      if (target) {
        links.set(target, link);
      }
    }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          for (const link of links.values()) {
            link.removeAttribute("aria-current");
          }
          links.get(entry.target).setAttribute("aria-current", "true");
        }
      }
    }, { rootMargin: "-30% 0px -60% 0px" });
    for (const target of links.keys()) {
      observer.observe(target);
    }
  }
}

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
