// Registers the research unit's page action with the agent runtime. The same read is
// shared with other agent sites in bridge/bridge-actions.js.
import { App } from "./js/desk.js";
import { DeskStore } from "./js/desk-data.js";

class SiteActions {
  static registerActions(actions) {
    actions.register({
      name: "get_study_status",
      description: "Read this research site's own facts about its studies: whether each is taking new participants at this site, when the site last checked that, the visit schedule, the languages the team speaks and travel support. Give a study id for one study, or leave it out for all. Changes nothing. Call it before answering about any of these.",
      effect: "read",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          studyId: { type: "string", enum: DeskStore.studyIds(), description: "A study id of this site." },
        },
      },
      execute: (args) => App.page.getStudyStatus(args),
    });
  }
}

export const registerActions = SiteActions.registerActions;
