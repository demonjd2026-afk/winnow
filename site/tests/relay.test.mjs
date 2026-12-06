// Free demo mode's relay and its allowance, run without a network or a Worker.
import assert from "node:assert/strict";
import { test } from "node:test";
import { AllowanceBook } from "../server/allowance-book.js";
import { Relay } from "../server/relay.js";

const SITE = "https://winnow.example";
const PARTNER = "https://desk.example";
const NOON = Date.UTC(2026, 11, 6, 12, 0, 0);

class MapStorage {
  constructor() {
    this.map = new Map();
  }

  async get(key) {
    return this.map.get(key);
  }

  async put(entries) {
    for (const [key, value] of Object.entries(entries)) {
      this.map.set(key, value);
    }
  }

  async deleteAll() {
    this.map.clear();
  }
}

class Setup {
  constructor(options = {}) {
    this.calls = [];
    this.storage = new MapStorage();
    this.time = NOON;
    this.relay = new Relay({
      origins: [SITE, PARTNER],
      config: options.config || { baseUrl: "https://provider.example/v1/", apiKey: "secret-key", model: "small-model" },
      allowance: new AllowanceBook(this.storage, options.limits || AllowanceBook.LIMITS),
      fetch: async (target, init) => {
        this.calls.push({ target: target, init: init });
        return options.upstream ? options.upstream() : new Response("data: [DONE]\n\n", { headers: { "Content-Type": "text/event-stream" } });
      },
      now: () => this.time,
    });
  }

  post(body, headers = {}) {
    return this.relay.handle(new Request(`${SITE}${Relay.PATH}`, {
      method: "POST",
      headers: { Origin: SITE, "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.7", ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }));
  }
}

const ASK = { model: "small-model", stream: true, messages: [{ role: "user", content: "hello" }] };

test("the relay adds the site's key and passes on only the listed fields", async () => {
  const setup = new Setup();
  const response = await setup.post({ ...ASK, max_tokens: 999999, user: "someone", metadata: { a: 1 } }, { Authorization: "Bearer visitor-key", Cookie: "a=b" });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), SITE);
  assert.equal(await response.text(), "data: [DONE]\n\n");
  const call = setup.calls[0];
  assert.equal(call.target, "https://provider.example/v1/chat/completions");
  assert.deepEqual(call.init.headers, { "Content-Type": "application/json", Authorization: "Bearer secret-key" });
  assert.deepEqual(JSON.parse(call.init.body), { model: "small-model", max_tokens: Relay.MAX_TOKENS, messages: ASK.messages, stream: true });
});

test("the relay answers this site and its partners, and nobody else", async () => {
  const setup = new Setup();
  assert.equal((await setup.post(ASK, { Origin: PARTNER })).status, 200);
  const stranger = await setup.post(ASK, { Origin: "https://elsewhere.example" });
  assert.equal(stranger.status, 403);
  assert.equal(stranger.headers.get("Access-Control-Allow-Origin"), null);
  const missing = await setup.relay.handle(new Request(`${SITE}${Relay.PATH}`, { method: "POST", body: JSON.stringify(ASK) }));
  assert.equal(missing.status, 403);
  assert.equal(setup.calls.length, 1);
});

test("the preflight allows a listed origin to post JSON", async () => {
  const setup = new Setup();
  const response = await setup.relay.handle(new Request(`${SITE}${Relay.PATH}`, { method: "OPTIONS", headers: { Origin: PARTNER } }));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), PARTNER);
  assert.equal(response.headers.get("Access-Control-Allow-Headers"), "Content-Type");
});

test("the relay serves one model and refuses requests it cannot use", async () => {
  const setup = new Setup();
  assert.equal((await setup.post({ ...ASK, model: "big-model" })).status, 400);
  assert.equal((await setup.post("not json")).status, 400);
  assert.equal((await setup.post({ model: "small-model", messages: [] })).status, 400);
  assert.equal((await setup.post({ ...ASK, messages: new Array(Relay.MAX_MESSAGES + 1).fill(ASK.messages[0]) })).status, 400);
  assert.equal((await setup.post({ ...ASK, messages: [{ role: "user", content: "x".repeat(Relay.MAX_BODY_BYTES) }] })).status, 413);
  assert.equal(setup.calls.length, 0);
});

test("with no secrets set, the relay says how to carry on", async () => {
  const setup = new Setup({ config: { baseUrl: "", apiKey: "", model: "" } });
  const response = await setup.post(ASK);
  assert.equal(response.status, 503);
  assert.match(response.headers.get("Content-Type"), /^text\/plain/);
  assert.match(await response.text(), /add your own key/);
});

test("a provider error becomes a sentence for the visitor, without the provider's text", async () => {
  const setup = new Setup({ upstream: () => new Response("{\"error\":\"account acct_123 over quota\"}", { status: 429 }) });
  const response = await setup.post(ASK);
  assert.equal(response.status, 429);
  const text = await response.text();
  assert.match(text, /reached its limit/);
  assert.doesNotMatch(text, /acct_123/);
  const failed = await new Setup({ upstream: () => new Response("boom", { status: 500 }) }).post(ASK);
  assert.equal(failed.status, 502);
  assert.doesNotMatch(await failed.text(), /boom/);
});

test("each visitor and the whole site have a daily allowance", async () => {
  const setup = new Setup({ limits: { visitorPerDay: 2, visitorPerMinute: 10, sitePerDay: 3 } });
  assert.equal((await setup.post(ASK)).status, 200);
  assert.equal((await setup.post(ASK)).status, 200);
  const third = await setup.post(ASK);
  assert.equal(third.status, 429);
  assert.match(await third.text(), /You have used today's free allowance/);
  assert.equal((await setup.post(ASK, { "CF-Connecting-IP": "203.0.113.8" })).status, 200);
  const siteFull = await setup.post(ASK, { "CF-Connecting-IP": "203.0.113.9" });
  assert.equal(siteFull.status, 429);
  assert.match(await siteFull.text(), /Today's free allowance on this site is used up/);
  assert.equal(setup.calls.length, 3);
  // The next day starts again, and yesterday's visitor tags are gone.
  setup.time = NOON + 24 * 60 * 60 * 1000;
  assert.equal((await setup.post(ASK)).status, 200);
  assert.deepEqual([...setup.storage.map.keys()].filter((key) => key.startsWith("visitor:")).length, 1);
});

test("a burst in one minute is refused, then allowed the next minute", async () => {
  const setup = new Setup({ limits: { visitorPerDay: 100, visitorPerMinute: 2, sitePerDay: 100 } });
  assert.equal((await setup.post(ASK)).status, 200);
  assert.equal((await setup.post(ASK)).status, 200);
  assert.equal((await setup.post(ASK)).status, 429);
  setup.time = NOON + 61000;
  assert.equal((await setup.post(ASK)).status, 200);
});

test("the allowance keeps no address", async () => {
  const setup = new Setup();
  await setup.post(ASK);
  const stored = JSON.stringify([...setup.storage.map.entries()]);
  assert.doesNotMatch(stored, /203\.0\.113\.7/);
  assert.equal(await Relay.visitorTag(new Request(SITE, { headers: { "CF-Connecting-IP": "203.0.113.7" } }), NOON) === await Relay.visitorTag(new Request(SITE, { headers: { "CF-Connecting-IP": "203.0.113.7" } }), NOON + 24 * 60 * 60 * 1000), false);
});
