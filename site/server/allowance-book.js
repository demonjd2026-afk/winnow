// The free demo mode's daily allowance, as plain counting rules. The Durable Object in
// worker.js keeps one book for the site; tests run the same class on a Map.
//
// It stores three kinds of value and nothing else: the day, the site's total for the
// day, and one small counter per visitor tag. A visitor tag is a one-day hash made by
// the relay; the book never sees an address or a request.

/**
 * Counts model calls per visitor and for the whole site, one day at a time.
 */
export class AllowanceBook {
  /**
   * Calls allowed. One study check asks up to 160 small questions, usually about 40.
   */
  static LIMITS = {
    visitorPerDay: 500,
    visitorPerMinute: 150,
    sitePerDay: 2000,
  };

  /**
   * :param storage: An object with async get(key), put(entries) and deleteAll().
   * :param limits: The limits, by default AllowanceBook.LIMITS.
   */
  constructor(storage, limits = AllowanceBook.LIMITS) {
    this.storage = storage;
    this.limits = limits;
  }

  /**
   * Take one call from the allowance, if any is left.
   *
   * :param visitor: The visitor's tag for today.
   * :param now: The time in milliseconds.
   * :return: {ok: true}, or {ok: false, reason} with reason "site", "visitor" or "burst".
   */
  async take(visitor, now) {
    const day = new Date(now).toISOString().slice(0, 10);
    if ((await this.storage.get("day")) !== day) {
      // A new day: yesterday's counters, and with them yesterday's visitor tags, go.
      await this.storage.deleteAll();
      await this.storage.put({ day: day });
    }
    const total = (await this.storage.get("total")) || 0;
    if (total >= this.limits.sitePerDay) {
      return { ok: false, reason: "site" };
    }
    const key = `visitor:${visitor}`;
    const mine = (await this.storage.get(key)) || { count: 0, minute: 0, inMinute: 0 };
    if (mine.count >= this.limits.visitorPerDay) {
      return { ok: false, reason: "visitor" };
    }
    const minute = Math.floor(now / 60000);
    const inMinute = mine.minute === minute ? mine.inMinute : 0;
    if (inMinute >= this.limits.visitorPerMinute) {
      return { ok: false, reason: "burst" };
    }
    await this.storage.put({
      total: total + 1,
      [key]: { count: mine.count + 1, minute: minute, inMinute: inMinute + 1 },
    });
    return { ok: true };
  }
}
