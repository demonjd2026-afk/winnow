// Winnower: checks one study against one profile. It joins the structured checks
// (Prefilter), the criteria parser (Criteria) and the voting judge (Judge), and it is the
// only place that turns answers into a result. The result is counted by code. No model
// writes the summary, and the word "eligible" is never produced: only a study team can
// decide that.
import { Criteria } from "./criteria.js";
import { Judge } from "./judge.js";
import { Prefilter } from "./prefilter.js";

/**
 * Profile helpers: validation and the short fact lines a model is allowed to see.
 */
export class Profile {
  static LIST_FIELDS = ["conditions", "medications", "history"];

  static empty() {
    return { age: null, sex: "", conditions: [], medications: [], history: [], country: "", city: "" };
  }

  /**
   * Validate and normalise a profile. Refuses by returning, never by throwing.
   *
   * :param input: Untrusted object, from the form or from the assistant.
   * :return: {ok: true, profile} or {ok: false, reason, field}.
   */
  static normalise(input) {
    const profile = Profile.empty();
    const source = input && typeof input === "object" ? input : {};
    if (source.age !== null && source.age !== undefined && source.age !== "") {
      const age = Number(source.age);
      if (!Number.isFinite(age) || age < 0 || age > 120) {
        return { ok: false, reason: "Age must be a number from 0 to 120.", field: "age" };
      }
      profile.age = Math.floor(age);
    }
    const sex = String(source.sex || "").toLowerCase();
    if (sex && sex !== "female" && sex !== "male") {
      return { ok: false, reason: "Sex must be female, male or left empty.", field: "sex" };
    }
    profile.sex = sex;
    for (const field of Profile.LIST_FIELDS) {
      const raw = Array.isArray(source[field]) ? source[field] : String(source[field] || "").split(/[\n;,]+/);
      const seen = new Set();
      for (const entry of raw) {
        const text = String(entry).replace(/\s+/g, " ").trim().slice(0, 160);
        if (text && !seen.has(text.toLowerCase())) {
          seen.add(text.toLowerCase());
          profile[field].push(text);
        }
      }
      if (profile[field].length > 20) {
        return { ok: false, reason: `Give at most 20 ${field}.`, field: field };
      }
    }
    profile.country = String(source.country || "").replace(/\s+/g, " ").trim().slice(0, 60);
    profile.city = String(source.city || "").replace(/\s+/g, " ").trim().slice(0, 60);
    return { ok: true, profile: profile };
  }

  /**
   * The fact lines a model sees. Country and city are left out on purpose: only code
   * uses them, so where the visitor lives never reaches a model.
   *
   * :param profile: A normalised profile.
   * :return: [{id, text}].
   */
  static facts(profile) {
    const lines = [];
    if (Number.isFinite(profile.age)) {
      lines.push(`Age: ${profile.age} years`);
    }
    if (profile.sex) {
      lines.push(`Sex: ${profile.sex}`);
    }
    for (const condition of profile.conditions) {
      lines.push(`Has condition: ${condition}`);
    }
    for (const medication of profile.medications) {
      lines.push(`Takes medication: ${medication}`);
    }
    for (const note of profile.history) {
      lines.push(`Medical history: ${note}`);
    }
    const facts = [];
    for (let index = 0; index < lines.length; index += 1) {
      facts.push({ id: `F${index + 1}`, text: lines[index] });
    }
    return facts;
  }
}

/**
 * Runs the criterion-by-criterion check of one study.
 */
export class Winnower {
  static CONCURRENCY = 3;

  /**
   * :param judge: A Judge, or null when the visitor has no AI key: then only the
   *   structured checks run and every free-text criterion is listed to ask.
   * :param maxCalls: The most model samples one study check may use.
   */
  constructor({ judge = null, maxCalls = 160 } = {}) {
    this.judge = judge;
    this.maxCalls = Math.max(0, Math.trunc(maxCalls));
  }

  /**
   * Check one study.
   *
   * :param study: A study from Registry.
   * :param profile: A normalised profile.
   * :param onProgress: Optional callback (criterion) as each one settles or updates.
   * :param signal: Optional AbortSignal; an abort leaves unsettled criteria as "ask".
   * :return: A promise of the result object.
   */
  async check(study, profile, { onProgress, signal } = {}) {
    const structured = Prefilter.check(study, profile);
    const parsed = Criteria.parse(study.criteriaText);
    const facts = Profile.facts(profile);
    const rows = [];
    for (const item of parsed.items) {
      rows.push({
        id: item.id, kind: item.kind, text: item.text,
        verdict: "pending", note: "", votes: { true: 0, false: 0, unknown: 0 },
        flagged: 0, samples: 0, factIds: [], decided: false,
      });
    }
    let used = 0;
    const settle = (row, verdict, note) => {
      row.verdict = verdict;
      row.note = note;
      onProgress?.(row);
    };
    const work = async (row, item) => {
      if (item.blocked) {
        // Marked, so the printed sheet can leave the point's own text out.
        row.blocked = true;
        return settle(row, "ask", `Not sent to the AI model: ${item.blocked}.`);
      }
      if (!this.judge) {
        return settle(row, "ask", "No AI key set, so this point was not checked.");
      }
      if (!facts.length) {
        return settle(row, "ask", "You have not given any details to check against.");
      }
      if (signal?.aborted) {
        return settle(row, "ask", "Stopped before this point was checked.");
      }
      if (used + this.judge.k > this.maxCalls) {
        return settle(row, "ask", "Your limit of AI calls for one study was reached first.");
      }
      // Reserve the worst case up front, so parallel criteria cannot overspend together.
      used += this.judge.maxSamples;
      let outcome = null;
      try {
        outcome = await this.judge.decide(item.text, facts, {
          signal,
          onSample: (state) => {
            row.votes = state.votes;
            row.flagged = state.flagged;
            row.samples = state.samples;
            onProgress?.(row);
          },
        });
      } catch {
        used -= this.judge.maxSamples;
        return settle(row, "ask", "The check was stopped or the AI provider failed.");
      }
      used -= this.judge.maxSamples - outcome.samples;
      row.votes = outcome.votes;
      row.flagged = outcome.flagged;
      row.samples = outcome.samples;
      row.factIds = outcome.factIds;
      row.decided = outcome.decided;
      if (!outcome.decided) {
        const why = outcome.errors && outcome.errors === outcome.samples
          ? "The AI provider did not answer."
          : "The answers did not agree clearly enough.";
        return settle(row, "ask", why);
      }
      const verdict = Judge.verdict(item.kind, outcome.answer);
      return settle(row, verdict, verdict === "ask" ? "Your details do not say." : "");
    };
    // A small worker pool keeps provider rate limits and cost predictable.
    let next = 0;
    const worker = async () => {
      while (next < rows.length) {
        const index = next;
        next += 1;
        await work(rows[index], parsed.items[index]);
      }
    };
    const pool = [];
    for (let index = 0; index < Winnower.CONCURRENCY; index += 1) {
      pool.push(worker());
    }
    await Promise.all(pool);
    return Winnower.summarise(study, structured, rows, parsed, used, facts);
  }

  /**
   * Count the verdicts and write the headline. Fixed wording, chosen by code.
   */
  static summarise(study, structured, rows, parsed, calls, facts) {
    const counts = { fits: 0, conflict: 0, ask: 0 };
    for (const row of structured.concat(rows)) {
      counts[row.verdict] = (counts[row.verdict] || 0) + 1;
    }
    const checked = counts.fits + counts.conflict;
    let headline = "";
    if (!parsed.structured) {
      headline = "This study's criteria are not written as a list, so they could not be checked one by one. Read them with the study team.";
    } else if (counts.conflict) {
      headline = `${counts.conflict} ${counts.conflict === 1 ? "point" : "points"} may rule this study out. Check ${counts.conflict === 1 ? "it" : "them"} with the study team before you decide.`;
    } else {
      headline = `No conflict found in the ${checked} ${checked === 1 ? "point" : "points"} that could be checked. ${counts.ask} to ask the study team.`;
    }
    return {
      nctId: study.nctId,
      title: study.title,
      url: study.url,
      sample: study.sample === true,
      structured: structured,
      criteria: rows,
      criteriaStructured: parsed.structured,
      criteriaTruncated: parsed.truncated,
      counts: counts,
      headline: headline,
      modelCalls: calls,
      facts: facts,
      caveat: "This is not a decision on whether you can join. Only the study team can decide that, and this page can be wrong.",
    };
  }
}
