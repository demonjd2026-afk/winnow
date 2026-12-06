// The research unit's page: renders the study list from DeskStore and runs the page's
// own "register interest" form through the same rules the bridge uses.
import { DeskStore } from "./desk-data.js";

class Page {
  getState() {
    return DeskStore.status("");
  }

  getStudyStatus(args) {
    return DeskStore.status(args?.studyId || "");
  }

  start() {
    const list = document.querySelector("#studies");
    const select = document.querySelector("#interest-study");
    for (const study of DeskStore.STUDIES) {
      const card = document.createElement("article");
      card.className = `study ${study.enrolling ? "open" : "closed"}`;
      const add = (tag, text, className) => {
        const node = document.createElement(tag);
        node.textContent = text;
        if (className) {
          node.className = className;
        }
        card.append(node);
      };
      add("p", study.enrolling ? "Enrolling" : "Closed", "state");
      add("h3", `${study.id}: ${study.title}`);
      add("p", `${study.statusNote} Last checked by the site on ${study.lastChecked}.`);
      add("p", `Visits: ${study.visits}`);
      add("p", `Languages: ${study.languages.join(", ")}. Travel: ${study.travelSupport}`);
      list.append(card);
      if (study.enrolling) {
        const option = document.createElement("option");
        option.value = study.id;
        option.textContent = study.id;
        select.append(option);
      }
    }
    const form = document.querySelector("#interest-form");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const store = new DeskStore();
      const request = { studyId: select.value };
      const details = { name: form.elements.name.value, phone: form.elements.phone.value };
      const errors = store.detailErrors(request, details);
      const status = document.querySelector("#interest-status");
      const first = Object.values(errors)[0];
      if (first) {
        status.textContent = first;
        return;
      }
      const done = store.submit(request, details);
      form.reset();
      status.textContent = `${done.summary} Your reference is ${done.reference}.`;
    });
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
