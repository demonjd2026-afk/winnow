// The research unit's own data and rules. The page, the assistant's actions and the
// bridge that other agent sites call all use this one class, so they cannot disagree.
// Everything here is made up: Mistral Bay Research Unit does not exist.

/**
 * Study list and the rules for registering interest.
 */
export class DeskStore {
  static STUDIES = [
    {
      id: "MB-DEMO-01",
      title: "A once-weekly tablet for adults with type 2 diabetes and reduced kidney function",
      enrolling: true,
      statusNote: "Open to new participants at this site.",
      lastChecked: "2026-12-04",
      visits: "9 visits over 26 weeks. The first visit takes about 3 hours, the others about 1 hour.",
      languages: ["English", "Telugu", "Hindi"],
      travelSupport: "Local travel costs are paid back against receipts.",
    },
    {
      id: "MB-DEMO-02",
      title: "A breathing-exercise programme for adults with mild asthma",
      enrolling: false,
      statusNote: "Closed to new participants at this site since 2026-10-30.",
      lastChecked: "2026-12-04",
      visits: "4 visits over 8 weeks.",
      languages: ["English", "Telugu"],
      travelSupport: "None.",
    },
  ];

  static registered = [];

  static studyIds() {
    return DeskStore.STUDIES.map((study) => study.id);
  }

  static find(id) {
    for (const study of DeskStore.STUDIES) {
      if (study.id === id) {
        return study;
      }
    }
    return null;
  }

  /**
   * What the site tells anyone about its studies. Public facts only.
   *
   * :param id: A study id, or nothing for all studies.
   * :return: {ok, site, studies} or {ok: false, reason}.
   */
  static status(id) {
    const wanted = id ? [DeskStore.find(id)] : DeskStore.STUDIES;
    if (wanted[0] === null) {
      return { ok: false, reason: `This site runs no study with the id ${id}. Its studies are ${DeskStore.studyIds().join(" and ")}.` };
    }
    return {
      ok: true,
      site: "Mistral Bay Research Unit (made-up demo site)",
      note: "Site-level facts from the research site itself. They can differ from the registry record, which the sponsor updates.",
      studies: JSON.parse(JSON.stringify(wanted)),
    };
  }

  /**
   * The read-only check before registering interest.
   *
   * :param request: {studyId}.
   * :return: A reason to refuse, or "" when the request can go ahead.
   */
  problem(request) {
    const study = DeskStore.find(request?.studyId);
    if (!study) {
      return `This site runs no study with that id. Its studies are ${DeskStore.studyIds().join(" and ")}.`;
    }
    if (!study.enrolling) {
      return `${study.id} is not taking new participants: ${study.statusNote}`;
    }
    return "";
  }

  summaryLines(request) {
    const study = DeskStore.find(request.studyId);
    return [
      `Study ${study.id}: ${study.title}`,
      "The study team will call you once to talk it through. This does not enrol you and you can say no at any time.",
      "Demo site: nothing is stored or sent, and nobody will call.",
    ];
  }

  detailErrors(request, details) {
    const errors = {};
    const problem = this.problem(request);
    if (problem) {
      errors.request = problem;
    }
    if (String(details.name || "").trim().length < 2) {
      errors.name = "Enter the name the team should ask for.";
    }
    if (!/^[+\d][\d\s().-]{6,20}$/.test(String(details.phone || "").trim())) {
      errors.phone = "Enter a phone number the team can call.";
    }
    return errors;
  }

  submit(request, details) {
    const bytes = new Uint8Array(4);
    globalThis.crypto.getRandomValues(bytes);
    let code = "";
    for (const byte of bytes) {
      code += byte.toString(16).padStart(2, "0");
    }
    const reference = `MB-${code.toUpperCase()}`;
    // The demo keeps only a count, never the typed details.
    DeskStore.registered.push({ reference: reference, studyId: request.studyId });
    return {
      reference: reference,
      summary: `Interest registered for ${request.studyId}. The study team will call once. This is a demo: nothing was stored.`,
    };
  }
}
