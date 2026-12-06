// Free demo mode: a small relay that lets visitors use the assistant with no key of
// their own. The page calls it with no key (agent-manifest.json marks it
// "publisher_funded"); the relay adds the site's key from a server secret and passes the
// call to the model provider. A visitor who adds their own key never touches this file:
// their browser then calls their provider directly.
//
// What it does to keep that safe and cheap:
//   - answers only pages on this site's own origin and its listed partner origins;
//   - never forwards a header from the browser, and never logs or stores a request;
//   - rebuilds the request from a short list of fields, with the site's one model and
//     its own max_tokens;
//   - counts calls per visitor and per day (see allowance-book.js) and refuses with a
//     sentence written for the visitor, which the chat shows as it is.
//
// The provider, model and key are three server secrets, so this file names none of them.

/**
 * Answers POST /v1/chat/completions in the OpenAI format for the site's own pages.
 */
export class Relay {
  static PATH = "/v1/chat/completions";

  static MAX_BODY_BYTES = 120000;

  static MAX_MESSAGES = 80;

  static MAX_TOOLS = 32;

  static MAX_TOKENS = 2000;

  /**
   * The only fields taken from the browser's request. "model" is checked, not passed on.
   */
  static PASSED_FIELDS = ["messages", "tools", "tool_choice", "stream", "temperature", "top_p"];

  static OWN_KEY = "add your own key in ⚙ AI model settings";

  static REFUSALS = {
    site: `Today's free allowance on this site is used up. To keep going, ${Relay.OWN_KEY}.`,
    visitor: `You have used today's free allowance on this site. To keep going, ${Relay.OWN_KEY}.`,
    burst: `Too many questions in one minute for free demo mode. Wait a minute, or ${Relay.OWN_KEY}.`,
  };

  /**
   * :param options.origins: The page origins the relay answers.
   * :param options.config: {baseUrl, apiKey, model} from the server's secrets.
   * :param options.allowance: An object with async take(visitor, now).
   * :param options.fetch: The fetch to reach the provider with.
   * :param options.now: Returns the time in milliseconds.
   */
  constructor({ origins, config, allowance, fetch, now }) {
    this.origins = origins;
    this.config = config;
    this.allowance = allowance;
    this.fetch = fetch;
    this.now = now || (() => Date.now());
  }

  /**
   * :param request: The browser's request.
   * :return: The response, always with the CORS headers a listed origin needs.
   */
  async handle(request) {
    const origin = request.headers.get("Origin") || "";
    if (!this.origins.includes(origin)) {
      return Relay.text(403, "This relay answers only the Winnow demo sites.", "");
    }
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: Relay.cors(origin, true) });
    }
    if (request.method !== "POST") {
      return Relay.text(405, "Use POST.", origin);
    }
    if (!this.config.baseUrl || !this.config.apiKey || !this.config.model) {
      return Relay.text(503, `Free demo mode is not switched on for this site. To use the assistant, ${Relay.OWN_KEY}.`, origin);
    }
    const body = await Relay.readBody(request);
    if (body.problem) {
      return Relay.text(body.status, body.problem, origin);
    }
    if (body.value.model !== this.config.model) {
      return Relay.text(400, `Free demo mode runs one model, ${this.config.model}. To use another, ${Relay.OWN_KEY}.`, origin);
    }
    const visitor = await Relay.visitorTag(request, this.now());
    const allowed = await this.allowance.take(visitor, this.now());
    if (!allowed.ok) {
      return Relay.text(429, Relay.REFUSALS[allowed.reason] || Relay.REFUSALS.site, origin);
    }
    return this.forward(body.value, origin);
  }

  /**
   * Read and check the request body.
   *
   * :param request: The browser's request.
   * :return: {value}, or {status, problem} with a sentence for the visitor.
   */
  static async readBody(request) {
    const tooLong = { status: 413, problem: `That request is too long for free demo mode. Start a new chat, or ${Relay.OWN_KEY}.` };
    if (Number(request.headers.get("Content-Length") || 0) > Relay.MAX_BODY_BYTES) {
      return tooLong;
    }
    const raw = await request.text();
    if (raw.length > Relay.MAX_BODY_BYTES) {
      return tooLong;
    }
    let value = null;
    try {
      value = JSON.parse(raw);
    } catch {
      return { status: 400, problem: "The request was not JSON." };
    }
    const messages = value?.messages;
    if (!Array.isArray(messages) || messages.length < 1 || messages.length > Relay.MAX_MESSAGES) {
      return { status: 400, problem: `That conversation is too long for free demo mode. Start a new chat, or ${Relay.OWN_KEY}.` };
    }
    if (value.tools !== undefined && (!Array.isArray(value.tools) || value.tools.length > Relay.MAX_TOOLS)) {
      return { status: 400, problem: "The request named too many tools." };
    }
    return { value: value };
  }

  /**
   * A tag that tells today's visitors apart without keeping an address: a hash of the
   * day and the address, shortened. It changes every day and is erased with the day.
   *
   * :param request: The browser's request.
   * :param now: The time in milliseconds.
   * :return: The tag.
   */
  static async visitorTag(request, now) {
    const address = request.headers.get("CF-Connecting-IP") || "unknown";
    const day = new Date(now).toISOString().slice(0, 10);
    const bytes = new TextEncoder().encode(`winnow-relay:${day}:${address}`);
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    let tag = "";
    for (const byte of digest.slice(0, 12)) {
      tag += byte.toString(16).padStart(2, "0");
    }
    return tag;
  }

  /**
   * Send the rebuilt request to the provider and stream its answer back unchanged.
   *
   * :param value: The checked request body.
   * :param origin: The page's origin.
   * :return: The provider's stream, or a sentence for the visitor when it fails.
   */
  async forward(value, origin) {
    const outgoing = { model: this.config.model, max_tokens: Relay.MAX_TOKENS };
    for (const field of Relay.PASSED_FIELDS) {
      if (value[field] !== undefined) {
        outgoing[field] = value[field];
      }
    }
    let upstream = null;
    try {
      upstream = await this.fetch(`${this.config.baseUrl.replace(/\/$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.config.apiKey}`,
        },
        body: JSON.stringify(outgoing),
      });
    } catch {
      return Relay.text(502, `The model behind free demo mode could not be reached. Try again, or ${Relay.OWN_KEY}.`, origin);
    }
    if (!upstream.ok) {
      // The provider's own error text stays here: it is written for the key's owner.
      const spent = upstream.status === 402 || upstream.status === 429;
      const sentence = spent
        ? `Free demo mode has reached its limit with the model provider. To keep going, ${Relay.OWN_KEY}.`
        : `The model behind free demo mode did not answer (status ${upstream.status}). Try again, or ${Relay.OWN_KEY}.`;
      return Relay.text(spent ? 429 : 502, sentence, origin);
    }
    const headers = Relay.cors(origin, false);
    headers.set("Content-Type", upstream.headers.get("Content-Type") || "text/event-stream");
    headers.set("Cache-Control", "no-store");
    return new Response(upstream.body, { status: 200, headers: headers });
  }

  static cors(origin, preflight) {
    const headers = new Headers();
    if (origin) {
      headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Vary", "Origin");
    }
    if (preflight) {
      headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
      headers.set("Access-Control-Allow-Headers", "Content-Type");
      headers.set("Access-Control-Max-Age", "86400");
    }
    return headers;
  }

  /**
   * A plain-text reply. The chat shows a publisher-funded router's plain text as written.
   */
  static text(status, sentence, origin) {
    const headers = Relay.cors(origin, false);
    headers.set("Content-Type", "text/plain; charset=utf-8");
    headers.set("Cache-Control", "no-store");
    return new Response(sentence, { status: status, headers: headers });
  }
}
