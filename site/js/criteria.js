// Criteria: splits a registry record's free-text eligibility block into single criteria.
// Plain code, no model. If the text has no recognisable structure, nothing is guessed:
// the whole block is handed to the visitor as "ask the study team".
import { Guard } from "./guard.js";

/**
 * Parser for the "Inclusion Criteria / Exclusion Criteria" text ClinicalTrials.gov stores.
 */
export class Criteria {
  /**
   * The most criteria one study may contribute, and the longest single criterion. Both
   * bound what a single record can cost the visitor.
   */
  static MAX_ITEMS = 40;

  static MAX_CHARS = 700;

  static HEADING = /^\s*(?:key\s+|main\s+|major\s+|general\s+)?(inclusion|exclusion)(?:\s+criteria)?\s*:?\s*$/i;

  static BULLET = /^\s*(?:[*•·-]|\d{1,2}[.)]|[a-z][.)])\s+/i;

  /**
   * Split eligibility text into criteria.
   *
   * :param raw: The registry's eligibilityCriteria text.
   * :return: {structured, items, truncated}. Each item has id (I1, E3), kind
   *   ("inclusion" or "exclusion"), text, and blocked (a reason when the text must not be
   *   sent to a model). structured is false when no heading was found.
   */
  static parse(raw) {
    // Clean line by line, remembering which raw lines carried smuggling characters:
    // cleaning removes them, and a criterion built from such a line must not be trusted.
    const rawLines = typeof raw === "string" ? raw.slice(0, 30000).split(/\r?\n/) : [];
    const items = [];
    let kind = null;
    let current = null;
    let truncated = false;
    const counts = { inclusion: 0, exclusion: 0 };

    const close = () => {
      if (!current) {
        return;
      }
      const body = current.text.trim();
      const smuggled = current.smuggled;
      current = null;
      if (body.length < 3) {
        return;
      }
      if (items.length >= Criteria.MAX_ITEMS) {
        truncated = true;
        return;
      }
      counts[kind] += 1;
      const item = {
        id: `${kind === "inclusion" ? "I" : "E"}${counts[kind]}`,
        kind: kind,
        text: body.slice(0, Criteria.MAX_CHARS),
        blocked: null,
      };
      if (body.length > Criteria.MAX_CHARS) {
        item.blocked = "too long to check reliably";
      } else if (smuggled) {
        item.blocked = "contained hidden characters";
      } else if (Guard.steering(body).length) {
        item.blocked = "contains text addressed to an AI model";
      }
      items.push(item);
    };

    for (const rawLine of rawLines) {
      const line = Guard.clean(rawLine, 4000);
      const smuggled = Guard.smuggles(rawLine);
      const heading = Criteria.HEADING.exec(line);
      if (heading) {
        close();
        kind = heading[1].toLowerCase();
        continue;
      }
      if (!kind || !line.trim()) {
        continue;
      }
      if (Criteria.BULLET.test(line) || !current) {
        close();
        current = { text: line.replace(Criteria.BULLET, ""), smuggled: smuggled };
      } else {
        // A wrapped line continues the criterion above it.
        current.text += ` ${line.trim()}`;
        current.smuggled = current.smuggled || smuggled;
      }
    }
    close();
    return {
      structured: items.length > 0,
      items: items,
      truncated: truncated,
    };
  }
}
