// The actions this research site shares with other agent sites, through its action
// bridge. The bridge loads this module in a hidden frame on this site's origin, with no
// page. The read returns only what the public page shows, so every site may call it.
// The write opens this site's own window, where the visitor types their contact details
// themselves: those details never pass through an agent or the calling site.
import { DeskStore } from "../js/desk-data.js";
import { InterestWindow } from "./interest-window.js";

class BridgeActions {
  static EVERY_SITE = ["*"];

  static registerActions(actions) {
    actions.register({
      name: "get_study_status",
      description: "Read this research site's own facts about its studies: whether each is taking new participants at this site, when the site last checked that, the visit schedule, the languages the team speaks and travel support. Give a study id for one study, or leave it out for all. Changes nothing. Call it before answering about any of these.",
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          studyId: { type: "string", enum: DeskStore.studyIds(), description: "A study id of this site." },
        },
      },
      execute: (args) => DeskStore.status(args?.studyId || ""),
    });
    actions.register(InterestWindow.definition());
  }
}

export const registerActions = BridgeActions.registerActions;
