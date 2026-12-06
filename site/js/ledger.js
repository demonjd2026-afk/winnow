// Ledger: a hash-chained record of everything this page sent out of the browser.
// It stores destinations and categories, never the health details themselves and never
// a key. The visitor can read it, verify it and export it.

/**
 * Append-only disclosure log. Each entry carries the SHA-256 of the entry before it, so
 * removing or editing one breaks the chain.
 */
export class Ledger {
  constructor() {
    this.entries = [];
    this.tail = Promise.resolve();
    this.onChange = null;
  }

  static async sha256(text) {
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
    let hex = "";
    for (const byte of new Uint8Array(digest)) {
      hex += byte.toString(16).padStart(2, "0");
    }
    return hex;
  }

  static canonical(entry) {
    return JSON.stringify([entry.n, entry.at, entry.kind, entry.to, entry.what, entry.prev]);
  }

  /**
   * Record one disclosure. Calls are serialised, so the chain order is the call order.
   *
   * :param kind: "registry", "model", "partner" or "blocked".
   * :param to: The destination host.
   * :param what: A plain sentence naming the categories of data, not the data.
   * :return: A promise of the stored entry.
   */
  record(kind, to, what) {
    const run = async () => {
      const prev = this.entries.length ? this.entries[this.entries.length - 1].hash : "genesis";
      const entry = {
        n: this.entries.length + 1,
        at: new Date().toISOString(),
        kind: String(kind),
        to: String(to),
        what: String(what),
        prev: prev,
      };
      entry.hash = await Ledger.sha256(Ledger.canonical(entry));
      this.entries.push(entry);
      this.onChange?.(this.entries);
      return entry;
    };
    this.tail = this.tail.then(run, run);
    return this.tail;
  }

  /**
   * Recompute the chain.
   *
   * :param entries: Entries to check; this ledger's own by default.
   * :return: {ok, brokenAt} where brokenAt is the first bad entry number, or null.
   */
  static async verify(entries) {
    let prev = "genesis";
    for (const entry of entries) {
      if (entry.prev !== prev || entry.hash !== await Ledger.sha256(Ledger.canonical(entry))) {
        return { ok: false, brokenAt: entry.n };
      }
      prev = entry.hash;
    }
    return { ok: true, brokenAt: null };
  }

  clear() {
    this.entries = [];
    this.onChange?.(this.entries);
  }
}
