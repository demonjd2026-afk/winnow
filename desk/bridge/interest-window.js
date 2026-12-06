// A shared write: registering interest in a study, made in a window on this site.
// Adapted from the agentify-website skill's templates/bridge/write-window.js.
// A partner's agent may ask for it with a study id only. The window shows what will
// happen and takes the visitor's name and phone number here, on the research site's own
// origin, so they never pass through an agent, a model or the calling site.
import { DeskStore } from "../js/desk-data.js";

/**
 * Shares one write, made in one call, with the rules the page's own form uses.
 *
 * The window starts a fresh store, like a fresh page, so it cannot see what the visitor
 * did on the site's page, such as a basket. A site with no server keeps the change only
 * in this window. A real site sends it to its own server in submit.
 */
export class InterestWindow {
  /**
   * The sites allowed to make this write, as exact origins with the port. Never "*".
   */
  static CALLERS = [
    "https://winnow-trials.jayanthdolai.workers.dev",
  ];

  /**
   * The visitor's own details, which the agents never see.
   * own form asks for, with the store's names.
   */
  static FIELDS = [
    {
      name: "name",
      label: "Name the team should ask for",
      type: "text",
      autocomplete: "name",
      maxLength: 80,
    },
    {
      name: "phone",
      label: "Phone number",
      type: "tel",
      autocomplete: "tel",
      maxLength: 24,
    },
  ];

  /**
   */
  static SITE_NAME = "Mistral Bay Research Unit (demo)";

  /**
   */
  static CONFIRM_LABEL = "Ask the team to call me";

  /**
   * Describe the shared write.
   *
   * :return: The action definition.
   */
  static definition() {
    return {
      name: "register_interest",
      // Say that a window opens and that the visitor types their own details, so the agent
      // never asks for them, and what comes back.
      description: "Ask this research site's study team to call the visitor about one study. Call get_study_status first and use its study id. A window opens on this site, where the visitor checks it and types their own name and phone number, so never ask for them and never send anything else about the visitor. It returns only once the visitor has confirmed or cancelled there. Returns a reference, or ok false with the site's reason. It does not enrol anyone.",
      // "irreversible" for a change the visitor cannot undo, such as a booking or an order,
      // or "write" for one they can. A partner's write opens this window either way.
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: InterestWindow.CALLERS,
      // The form below shows the change and asks the visitor to confirm or cancel, so the
      // bridge's generic dialog of the raw arguments is not needed.
      confirmsInWindow: true,
      // Never names, emails, phone numbers or addresses.
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: [
          "studyId",
        ],
        properties: {
          studyId: {
            type: "string",
            enum: DeskStore.studyIds(),
            description: "Study id from get_study_status.",
          },
        },
      },
      execute: InterestWindow.start,
    };
  }

  /**
   * Check the request with the site's rules, then ask the visitor in this window.
   *
   * :param args: The validated request.
   * :param context: The bridge's call details, with the calling site's origin.
   * :return: A refusal now, or a promise of the result or the visitor's cancel.
   */
  static start(args, context) {
    const store = new DeskStore();
    // A request the site would refuse gets no form, only the site's reason.
    const problem = store.problem(args);
    if (problem) {
      return {
        ok: false,
        reason: problem,
      };
    }
    const state = {
      store: store,
      request: args,
      caller: InterestWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise(InterestWindow.showForm.bind(null, state));
  }

  /**
   * Show what will happen and the details form, and wait for the visitor.
   *
   * :param state: The store, the request, the caller and whether the form is done.
   * :param resolve: Resolves the action with its result.
   */
  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = InterestWindow.SITE_NAME;
    InterestWindow.addStyles();
    const box = InterestWindow.element("main", "");
    box.append(
      InterestWindow.intro(state),
      InterestWindow.summaryCard(state),
      InterestWindow.form(state, box),
    );
    document.body.append(InterestWindow.header(), box);
    state.form.elements[InterestWindow.FIELDS[0].name].focus();
  }

  /**
   * Add the site's stylesheet to the page head.
   */
  static addStyles() {
    // Resolved from this module, so the bridge page's own location does not matter.
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../styles.css", import.meta.url).href;
    document.head.append(sheet);
  }

  /**
   * Make the site's header, with its name, so the visitor sees whose window this is.
   *
   * :return: The header element.
   */
  static header() {
    const header = document.createElement("header");
    header.append(InterestWindow.element("span", InterestWindow.SITE_NAME, "brand"));
    return header;
  }

  /**
   * Say which site asked for this, and where the visitor's details go.
   *
   * :param state: The window's state, with the caller's host.
   * :return: The intro section.
   */
  static intro(state) {
    const intro = InterestWindow.element("section", "", "intro");
    intro.append(
      InterestWindow.element("h1", "Ask the study team to call you"),
      InterestWindow.element("p", `The assistant on ${state.caller} asked us to do this for you. Type your details here, not in the chat. When you confirm, its chat gets the reference and what was done, not your details.`),
    );
    return intro;
  }

  /**
   * Show what will happen and what it costs, with the site's own terms.
   *
   * :param state: The window's state, with the store and the request.
   * :return: The summary section.
   */
  static summaryCard(state) {
    const card = InterestWindow.element("section", "", "panel");
    card.setAttribute("aria-label", "What you are confirming");
    // the date, the price and the cancelling terms, from the store's own methods.
    for (const line of state.store.summaryLines(state.request)) {
      card.append(InterestWindow.element("p", line));
    }
    return card;
  }

  /**
   * Make the details form, with the confirm button and Cancel.
   *
   * :param state: The window's state. The form and its error lines are stored on it.
   * :param box: The window's content, replaced once the visitor confirms or cancels.
   * :return: The form.
   */
  static form(state, box) {
    const form = InterestWindow.element("form", "", "panel");
    form.noValidate = true;
    state.form = form;
    state.messages = {};
    // A problem with the request itself, found when the visitor confirms, shows first.
    state.messages.request = InterestWindow.message("request");
    state.messages.request.setAttribute("role", "alert");
    const fieldset = document.createElement("fieldset");
    fieldset.append(InterestWindow.element("legend", "Your details"));
    for (const field of InterestWindow.FIELDS) {
      fieldset.append(InterestWindow.field(state, field));
    }
    const confirmButton = InterestWindow.element("button", InterestWindow.CONFIRM_LABEL);
    confirmButton.type = "submit";
    const cancelButton = InterestWindow.element("button", "Cancel", "secondary");
    cancelButton.type = "button";
    const actions = InterestWindow.element("div", "", "actions");
    actions.append(confirmButton, cancelButton);
    form.append(state.messages.request, fieldset, actions);
    form.addEventListener("submit", InterestWindow.submit.bind(null, state, box));
    cancelButton.addEventListener("click", InterestWindow.cancel.bind(null, state, box));
    return form;
  }

  /**
   * Make one labelled input with its error line.
   *
   * :param state: The window's state. The field's error line is stored on it.
   * :param field: The field from FIELDS.
   * :return: The field's wrapper.
   */
  static field(state, field) {
    const id = `write-${field.name}`;
    const wrap = InterestWindow.element("div", "", "field");
    const label = InterestWindow.element("label", field.label);
    label.htmlFor = id;
    const input = document.createElement("input");
    input.id = id;
    input.name = field.name;
    input.type = field.type;
    input.autocomplete = field.autocomplete;
    input.maxLength = field.maxLength;
    input.required = true;
    state.messages[field.name] = InterestWindow.message(field.name);
    input.setAttribute("aria-describedby", state.messages[field.name].id);
    wrap.append(label, input, state.messages[field.name]);
    return wrap;
  }

  /**
   * Check the details with the site's rules, and make the change when they pass.
   *
   * :param state: The window's state, with the form, the store and the resolver.
   * :param box: The window's content, replaced once the change is made.
   * :param event: The submit event.
   */
  static submit(state, box, event) {
    event.preventDefault();
    if (state.done) {
      return;
    }
    const details = {};
    for (const field of InterestWindow.FIELDS) {
      details[field.name] = state.form.elements[field.name].value;
    }
    // problem with the request itself under "request".
    const errors = state.store.detailErrors(state.request, details);
    InterestWindow.showErrors(state, errors);
    if (Object.keys(errors).length > 0) {
      return;
    }
    const done = state.store.submit(state.request, details);
    state.done = true;
    box.replaceChildren(InterestWindow.confirmation(state, done));
    state.resolve(InterestWindow.result(done));
  }

  /**
   * Show each error under its field, mark the field invalid, and focus the first one.
   *
   * :param state: The window's state, with the form and its error lines.
   * :param errors: The store's errors by field name, empty when all is fine.
   */
  static showErrors(state, errors) {
    let first = null;
    for (const name of Object.keys(state.messages)) {
      const text = errors[name] || "";
      state.messages[name].textContent = text;
      state.messages[name].hidden = !text;
      const input = state.form.elements[name];
      if (input) {
        input.setAttribute("aria-invalid", text ? "true" : "false");
        if (text && !first) {
          first = input;
        }
      }
    }
    first?.focus();
  }

  /**
   * Show the result in this window.
   * such as what was done and the details the visitor typed, so they can check them here.
   *
   * :param state: The window's state, with the caller's host.
   * :param done: The store's result, with its reference.
   * :return: The confirmation section.
   */
  static confirmation(state, done) {
    const box = InterestWindow.element("section", "", "confirmation");
    box.append(
      InterestWindow.element("h2", "Done"),
      InterestWindow.element("p", `Your reference is ${done.reference}.`),
      InterestWindow.element("p", `This window closes now. The chat on ${state.caller} shows the reference too.`),
    );
    return box;
  }

  /**
   * End the action without a change, after the visitor clicks Cancel.
   *
   * :param state: The resolver, the caller's host and whether the form is done.
   * :param box: The window's content.
   */
  static cancel(state, box) {
    if (state.done) {
      return;
    }
    state.done = true;
    const notice = InterestWindow.element("section", "", "panel");
    notice.append(
      InterestWindow.element("h2", "Cancelled"),
      InterestWindow.element("p", `Nothing was done. This window closes now, and the chat on ${state.caller} carries on.`),
    );
    box.replaceChildren(notice);
    state.resolve({
      ok: false,
      reason: "The visitor cancelled in this site's window. Nothing was done.",
    });
  }

  /**
   * Describe the result for the calling assistant. It leaves out what the visitor typed:
   * that stays in this site's window.
   *
   * :param done: The store's result.
   * :return: The reference and what was done.
   */
  static result(done) {
    return {
      ok: true,
      // Never the visitor's details.
      reference: done.reference,
      summary: done.summary,
      note: "Done. The visitor checked it and typed their details in this site's window, which has now closed.",
    };
  }

  /**
   * Give the host of the calling site, for the window's text.
   *
   * :param origin: The caller's origin from the bridge, if any.
   * :return: The host, or "another site" when the origin is missing or not a URL.
   */
  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  /**
   * Make an element with text and an optional class.
   *
   * :param tag: The tag name.
   * :param text: The text.
   * :param className: The class, or "" for none.
   * :return: The element.
   */
  static element(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) {
      element.className = className;
    }
    return element;
  }

  /**
   * Make a hidden error line for one field.
   *
   * :param name: The field's name, for the line's id.
   * :return: The element.
   */
  static message(name) {
    const line = InterestWindow.element("p", "", "field-error");
    line.id = `write-${name}-error`;
    line.hidden = true;
    return line;
  }
}
