// Registry: the only code that talks to ClinicalTrials.gov (U.S. National Library of
// Medicine). It sends a condition and a place, never the visitor's other details. Every
// string that comes back is treated as untrusted and cleaned before use.
import { Guard } from "./guard.js";

/**
 * Read-only client for the ClinicalTrials.gov API v2.
 */
export class Registry {
  static ORIGIN = "https://clinicaltrials.gov";

  static FIELDS = [
    "NCTId", "BriefTitle", "OverallStatus", "Condition", "Phase", "StudyType",
    "EligibilityCriteria", "MinimumAge", "MaximumAge", "Sex", "HealthyVolunteers",
    "LocationFacility", "LocationCity", "LocationCountry", "LocationStatus",
    "LeadSponsorName", "LastUpdatePostDate", "BriefSummary",
  ];

  static TIMEOUT_MS = 20000;

  static NCT = /^NCT\d{8}$/;

  /**
   * :param fetchImpl: fetch, injectable for tests.
   */
  constructor(fetchImpl) {
    this.fetchImpl = fetchImpl || globalThis.fetch.bind(globalThis);
  }

  /**
   * Build the search address. Only these parameters can ever be sent.
   *
   * :param query: {condition, country, city, limit}.
   * :return: The URL as a string.
   * :raises Error: When the condition is missing.
   */
  static searchUrl(query) {
    const condition = Guard.clean(query.condition, 120);
    if (condition.length < 2) {
      throw new Error("Give a condition to search for.");
    }
    const url = new URL("/api/v2/studies", Registry.ORIGIN);
    url.searchParams.set("query.cond", condition);
    const place = [Guard.clean(query.city, 60), Guard.clean(query.country, 60)].filter(Boolean).join(", ");
    if (place) {
      url.searchParams.set("query.locn", place);
    }
    url.searchParams.set("filter.overallStatus", "RECRUITING");
    url.searchParams.set("pageSize", String(Math.max(1, Math.min(20, Math.trunc(query.limit || 8)))));
    url.searchParams.set("fields", Registry.FIELDS.join(","));
    url.searchParams.set("countTotal", "true");
    return url.href;
  }

  /**
   * GET JSON with a timeout. No credentials, no referrer, no retry.
   *
   * :param url: An address on the registry's origin.
   * :return: A promise of the parsed body.
   * :raises Error: A plain message when the registry cannot be read.
   */
  async getJson(url) {
    if (new URL(url).origin !== Registry.ORIGIN) {
      throw new Error("Refused: not the registry's address.");
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Registry.TIMEOUT_MS);
    try {
      const response = await this.fetchImpl(url, {
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        headers: { Accept: "application/json" },
      });
      if (!response.ok) {
        throw new Error(`ClinicalTrials.gov answered ${response.status}.`);
      }
      return await response.json();
    } catch (error) {
      if (error?.name === "AbortError") {
        throw new Error("ClinicalTrials.gov did not answer in time.");
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Search recruiting studies.
   *
   * :param query: {condition, country, city, limit}.
   * :return: A promise of {total, studies, url}.
   */
  async search(query) {
    const url = Registry.searchUrl(query);
    const body = await this.getJson(url);
    const studies = [];
    for (const raw of Array.isArray(body?.studies) ? body.studies : []) {
      const study = Registry.slim(raw);
      if (study) {
        studies.push(study);
      }
    }
    return { total: Number.isFinite(body?.totalCount) ? body.totalCount : studies.length, studies, url };
  }

  /**
   * Read one study by its registry number.
   *
   * :param nctId: Such as NCT01234567.
   * :return: A promise of the study, or null when the registry has none.
   */
  async get(nctId) {
    if (!Registry.NCT.test(nctId)) {
      throw new Error("That is not a registry number (NCT and eight digits).");
    }
    const url = new URL(`/api/v2/studies/${nctId}`, Registry.ORIGIN);
    url.searchParams.set("fields", Registry.FIELDS.join(","));
    return Registry.slim(await this.getJson(url.href));
  }

  /**
   * Copy the fields this site uses out of a registry record, cleaning each string.
   * Anything else in the record is dropped.
   *
   * :param raw: One study object from the API.
   * :return: The slim study, or null when it has no valid registry number.
   */
  static slim(raw) {
    const section = raw?.protocolSection || {};
    const nctId = Guard.clean(section.identificationModule?.nctId, 11);
    if (!Registry.NCT.test(nctId)) {
      return null;
    }
    const eligibility = section.eligibilityModule || {};
    const locations = [];
    for (const place of (section.contactsLocationsModule?.locations || []).slice(0, 400)) {
      locations.push({
        facility: Guard.clean(place?.facility, 160),
        city: Guard.clean(place?.city, 80),
        country: Guard.clean(place?.country, 80),
        status: Guard.clean(place?.status, 40),
      });
    }
    const conditions = [];
    for (const condition of (section.conditionsModule?.conditions || []).slice(0, 12)) {
      conditions.push(Guard.clean(condition, 120));
    }
    const phases = [];
    for (const phase of (section.designModule?.phases || []).slice(0, 4)) {
      phases.push(Guard.clean(phase, 20));
    }
    return {
      nctId: nctId,
      url: `${Registry.ORIGIN}/study/${nctId}`,
      title: Guard.clean(section.identificationModule?.briefTitle, 400),
      status: Guard.clean(section.statusModule?.overallStatus, 40),
      lastUpdate: Guard.clean(section.statusModule?.lastUpdatePostDateStruct?.date, 10),
      sponsor: Guard.clean(section.sponsorCollaboratorsModule?.leadSponsor?.name, 160),
      summary: Guard.clean(section.descriptionModule?.briefSummary, 1200),
      conditions: conditions,
      phases: phases,
      studyType: Guard.clean(section.designModule?.studyType, 40),
      criteriaText: typeof eligibility.eligibilityCriteria === "string" ? eligibility.eligibilityCriteria : "",
      minimumAge: Guard.clean(eligibility.minimumAge, 20),
      maximumAge: Guard.clean(eligibility.maximumAge, 20),
      sex: Guard.clean(eligibility.sex, 10),
      healthyVolunteers: eligibility.healthyVolunteers === true,
      locations: locations,
      sample: false,
    };
  }
}
