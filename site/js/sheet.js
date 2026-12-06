// The printable question sheet, as data. Plain code: the registry's own words, grouped,
// with nothing a model wrote. The page (app.js) turns these sections into the print
// layout; tests check them here without a browser.

/**
 * Builds the sections of the question sheet from a finished check.
 */
export class QuestionSheet {
  /**
   * What is printed for a point that was set aside because it was written to instruct
   * an AI model. Its own text is never printed: a sheet goes to a study team, and the
   * planted text is not a question.
   */
  static BLOCKED = "One point in this study's record was set aside, because it was written to instruct an AI rather than to describe who can join. Please ask the study team to state that point plainly.";

  /**
   * :param result: A finished check, with structured and criteria rows.
   * :return: The sections that have at least one row, each {title, rows: [{text, note}]}.
   */
  static sections(result) {
    const all = (result.structured || []).concat(result.criteria || []);
    const sections = [];
    for (const [verdict, title] of [
      ["conflict", "Points that may rule this study out. Check each one."],
      ["ask", "Points my details do not settle. Please tell me."],
    ]) {
      const rows = [];
      for (const row of all) {
        if (row.verdict !== verdict) {
          continue;
        }
        if (row.blocked) {
          rows.push({ text: QuestionSheet.BLOCKED, note: "" });
        } else {
          rows.push({ text: row.text || row.label || "", note: row.note || row.detail || "" });
        }
      }
      if (rows.length) {
        sections.push({ title: title, rows: rows });
      }
    }
    return sections;
  }
}
