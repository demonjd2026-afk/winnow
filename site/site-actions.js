// Registers Winnow's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps a method on App.page, the page object js/app.js exports, so the
// assistant and the page's own buttons share one set of rules. This module imports
// js/app.js by the same URL index.html loads it from, so both use the same page state.
import { App } from "./js/app.js";

/**
 * Describes the page's operations as actions the agents can call. The runtime checks
 * arguments against inputSchema before execute runs, and asks the visitor to confirm
 * "irreversible" actions first. Operations refuse bad input by returning
 * {ok: false, reason} and change nothing then.
 */
class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readState());
    actions.register(SiteActions.setProfile());
    actions.register(SiteActions.searchTrials());
    actions.register(SiteActions.checkTrial());
    actions.register(SiteActions.getTrialResult());
    actions.register(SiteActions.forgetEverything());
  }

  static readState() {
    return {
      name: "get_desk_state",
      description: "Read the page: the details the visitor saved, whether an AI key is set, the last search, the studies on the page with their ids, links and structured checks, which were checked, and this site's limits. Call it first in every turn: the visitor can also use the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static setProfile() {
    const list = (description) => ({
      type: "array", maxItems: 20, description: description,
      items: { type: "string", maxLength: 160 },
    });
    return {
      name: "set_profile",
      description: "Replace the visitor's saved details with the full set given here: what website_get_desk_state already has plus only what the visitor said. Never add anything they did not state. Clears earlier checks, because they were made against other details. The visitor can undo it by editing the form. Returns the saved profile, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          age: { type: "integer", minimum: 0, maximum: 120, description: "Age in years, if the visitor gave it." },
          sex: { type: "string", enum: ["female", "male", ""], description: "As the visitor stated it. Empty when not stated." },
          conditions: list("Diagnosed conditions, one per entry, in the visitor's words."),
          medications: list("Medicines the visitor takes, one per entry."),
          history: list("Other history the visitor stated, one short statement per entry."),
          country: { type: "string", maxLength: 60, description: "Country name in English." },
          city: { type: "string", maxLength: 60, description: "City, if given." },
        },
      },
      execute: (args) => App.page.setProfile(args),
    };
  }

  static searchTrials() {
    return {
      name: "search_trials",
      description: "Search recruiting studies on ClinicalTrials.gov for one condition and a place. Sends only the condition and the place to the registry. The first time, the browser asks the visitor to allow it. Returns up to eight studies in the registry's own order, each with its id, title, link and structured checks, or ok false with a reason.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["condition"],
        properties: {
          condition: { type: "string", minLength: 2, maxLength: 120, description: "One condition in plain medical words, such as type 2 diabetes." },
          country: { type: "string", maxLength: 60, description: "Country name in English. Leave out to use the saved one." },
          city: { type: "string", maxLength: 60, description: "City. Leave out to use the saved one." },
        },
      },
      execute: (args) => App.page.searchTrials(args),
    };
  }

  static checkTrial() {
    return {
      name: "check_trial",
      description: "Check one study on the page point by point against the visitor's saved details. Uses the visitor's AI key many times (up to 160 small calls), so call it only when they ask, for one study per message. The first time, the browser asks the visitor before their details go to their AI provider. Returns the headline, the counts, every point with its verdict (fits, conflict or ask) and a caveat. It never decides eligibility.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: {
          id: { type: "string", minLength: 10, maxLength: 11, description: "A study id from website_get_desk_state or website_search_trials, such as NCT01234567. The page refuses an id that is not on it." },
        },
      },
      execute: (args) => App.page.checkTrial(args),
    };
  }

  static getTrialResult() {
    return {
      name: "get_trial_result",
      description: "Read the result of a check already made in this tab for one study id. Changes nothing and uses no AI calls.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: {
          id: { type: "string", minLength: 10, maxLength: 11, description: "A study id that was checked." },
        },
      },
      execute: (args) => App.page.getTrialResult(args),
    };
  }

  static forgetEverything() {
    return {
      name: "forget_everything",
      description: "Erase the visitor's saved details, the search, every check and the disclosure log in this tab. Cannot be undone. The browser asks the visitor to confirm. Call it only when the visitor asks to erase or forget their data.",
      effect: "irreversible",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.forgetEverything(),
    };
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
