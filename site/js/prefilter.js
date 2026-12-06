// Prefilter: the checks the registry stores as structured fields. Code only, no model,
// so they work with no AI key at all.

/**
 * Deterministic checks of a study's structured eligibility fields against a profile.
 */
export class Prefilter {
  static UNIT_YEARS = {
    year: 1, years: 1, month: 1 / 12, months: 1 / 12, week: 1 / 52.18, weeks: 1 / 52.18,
    day: 1 / 365.25, days: 1 / 365.25, hour: 1 / 8766, hours: 1 / 8766, minute: 1 / 525960, minutes: 1 / 525960,
  };

  /**
   * Convert the registry's age text, such as "18 Years" or "6 Months", to years.
   *
   * :param text: The registry value, or nothing.
   * :return: Years as a number, or null when absent or unreadable.
   */
  static years(text) {
    const match = /^\s*(\d{1,3})\s+([A-Za-z]+)\s*$/.exec(text || "");
    if (!match) {
      return null;
    }
    const unit = Prefilter.UNIT_YEARS[match[2].toLowerCase()];
    return unit ? Number(match[1]) * unit : null;
  }

  /**
   * Run every structured check.
   *
   * :param study: A study from Registry (minimumAge, maximumAge, sex, status, locations).
   * :param profile: The visitor's profile (age, sex, country).
   * :return: [{id, label, verdict, detail}], verdict "fits", "conflict" or "ask".
   */
  static check(study, profile) {
    return [
      Prefilter.status(study),
      Prefilter.age(study, profile),
      Prefilter.sex(study, profile),
      Prefilter.place(study, profile),
    ];
  }

  static status(study) {
    const open = study.status === "RECRUITING";
    return {
      id: "S-status",
      label: "Study is recruiting",
      verdict: open ? "fits" : "conflict",
      detail: `The registry lists it as ${String(study.status || "unknown").toLowerCase().replace(/_/g, " ")}, last updated ${study.lastUpdate || "on an unknown date"}.`,
    };
  }

  static age(study, profile) {
    const min = Prefilter.years(study.minimumAge);
    const max = Prefilter.years(study.maximumAge);
    const range = `${study.minimumAge || "no minimum"} to ${study.maximumAge || "no maximum"}`;
    const base = { id: "S-age", label: "Age range" };
    if (!Number.isFinite(profile.age)) {
      return { ...base, verdict: "ask", detail: `The study takes ages ${range}. You have not given your age.` };
    }
    // An unreadable limit is unknown, not absent.
    if ((study.minimumAge && min === null) || (study.maximumAge && max === null)) {
      return { ...base, verdict: "ask", detail: `The study's age range (${range}) could not be read.` };
    }
    const tooYoung = min !== null && profile.age < min;
    // "65 Years" as a maximum includes the whole 65th year.
    const tooOld = max !== null && profile.age >= max + 1;
    return {
      ...base,
      verdict: tooYoung || tooOld ? "conflict" : "fits",
      detail: `The study takes ages ${range}. You gave ${profile.age}.`,
    };
  }

  static sex(study, profile) {
    const base = { id: "S-sex", label: "Sex" };
    const wanted = String(study.sex || "ALL").toUpperCase();
    if (wanted === "ALL") {
      return { ...base, verdict: "fits", detail: "The study takes all sexes." };
    }
    if (profile.sex !== "female" && profile.sex !== "male") {
      return { ...base, verdict: "ask", detail: `The study takes ${wanted.toLowerCase()} participants only. You have not given your sex.` };
    }
    return {
      ...base,
      verdict: profile.sex.toUpperCase() === wanted ? "fits" : "conflict",
      detail: `The study takes ${wanted.toLowerCase()} participants only. You gave ${profile.sex}.`,
    };
  }

  static place(study, profile) {
    const base = { id: "S-place", label: "A site in your country" };
    if (study.sample === true) {
      return { ...base, verdict: "ask", detail: "This is a made-up study with one made-up site." };
    }
    const country = String(profile.country || "").trim().toLowerCase();
    if (!country) {
      return { ...base, verdict: "ask", detail: "You have not given a country." };
    }
    let total = 0;
    let open = 0;
    for (const location of study.locations || []) {
      if (String(location.country || "").toLowerCase() === country) {
        total += 1;
        if (location.status === "RECRUITING") {
          open += 1;
        }
      }
    }
    if (!total) {
      return { ...base, verdict: "conflict", detail: `The registry lists no site in ${profile.country}.` };
    }
    return {
      ...base,
      verdict: open ? "fits" : "ask",
      detail: open
        ? `${open} of ${total} listed sites in ${profile.country} are marked recruiting.`
        : `${total} sites are listed in ${profile.country}, none marked recruiting. Ask the study team.`,
    };
  }
}
