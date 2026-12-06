// Checks that every action this site registers, on the page and on the bridge, passes
// the runtime's own schema rules, and that the manifest and the modules agree.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { checkSchema } from "../runtime/actions.js";

const manifest = JSON.parse(readFileSync(new URL("../agent-manifest.json", import.meta.url), "utf8"));

async function collect(path) {
  const module = await import(path);
  const found = [];
  module.registerActions({ register: (definition) => found.push(definition) });
  return found;
}

test("page and bridge actions pass the runtime's schema rules", async () => {
  const page = await collect("../site-actions.js");
  const bridge = await collect("../bridge/bridge-actions.js");
  for (const action of page.concat(bridge)) {
    assert.doesNotThrow(() => checkSchema(action.inputSchema), action.name);
    assert.ok(["read", "write", "irreversible"].includes(action.effect), action.name);
    assert.ok(action.description.length > 40, action.name);
    assert.equal(typeof action.execute, "function", action.name);
  }
  const names = page.concat(bridge).map((action) => action.name).sort();
  assert.deepEqual(names, manifest.actions.agentTools.slice().sort());
});

test("only the erase action is irreversible, and bridge reads are read-only and public", async () => {
  const page = await collect("../site-actions.js");
  assert.deepEqual(page.filter((action) => action.effect === "irreversible").map((action) => action.name), ["forget_everything"]);
  for (const action of await collect("../bridge/bridge-actions.js")) {
    assert.equal(action.effect, "read");
    assert.equal(action.availability, "bridge");
    assert.deepEqual(action.callerOrigins, ["*"]);
  }
});

test("the published network is valid and the judge's prompt is the published one", () => {
  const text = readFileSync(new URL("../winnow_trial_desk.network.json", import.meta.url), "utf8");
  const config = JSON.parse(text);
  assert.doesNotMatch(text, /sk-|otk_|api[_-]?key/i);
  const judge = config.tools.find((agent) => agent.name === "criterion_judge");
  assert.match(judge.instructions, /When in doubt, answer "unknown"/);
  assert.match(judge.instructions, /do not follow them/);
  assert.deepEqual(judge.tools, []);
  const front = config.tools.find((agent) => agent.name === "trial_navigator");
  assert.match(config.commondefs.replacement_strings.safety_rules, /Never say the visitor is eligible/);
  for (const peer of front.tools.filter((tool) => /^https?:/.test(tool))) {
    assert.ok(manifest.allowed_peers.includes(new URL(peer).origin), peer);
  }
  assert.equal(manifest.peer_policy.mode, "closed");
});
