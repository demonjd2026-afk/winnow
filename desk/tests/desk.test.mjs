// Tests for the research site's rules and the actions it shares.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DeskStore } from "../js/desk-data.js";
import { checkSchema } from "../runtime/actions.js";

test("status returns public site facts and refuses unknown studies", () => {
  assert.equal(DeskStore.status("").studies.length, 2);
  assert.equal(DeskStore.status("MB-DEMO-01").studies[0].enrolling, true);
  assert.equal(DeskStore.status("NCT00000000").ok, false);
});

test("interest is refused for a closed study and for bad details", () => {
  const store = new DeskStore();
  assert.match(store.problem({ studyId: "MB-DEMO-02" }), /not taking new participants/);
  assert.equal(store.problem({ studyId: "MB-DEMO-01" }), "");
  assert.deepEqual(Object.keys(store.detailErrors({ studyId: "MB-DEMO-01" }, { name: "", phone: "x" })).sort(), ["name", "phone"]);
  assert.deepEqual(store.detailErrors({ studyId: "MB-DEMO-01" }, { name: "Asha", phone: "+91 98765 43210" }), {});
});

test("a registered interest returns a reference and never the typed details", () => {
  const done = new DeskStore().submit({ studyId: "MB-DEMO-01" }, { name: "Asha", phone: "+91 98765 43210" });
  assert.match(done.reference, /^MB-[0-9A-F]{8}$/);
  assert.doesNotMatch(JSON.stringify(done) + JSON.stringify(DeskStore.registered), /Asha|98765/);
});

test("shared actions pass the runtime's schema rules; the write names exact callers", async () => {
  const found = [];
  (await import("../bridge/bridge-actions.js")).registerActions({ register: (definition) => found.push(definition) });
  const manifest = JSON.parse(readFileSync(new URL("../agent-manifest.json", import.meta.url), "utf8"));
  assert.deepEqual(found.map((action) => action.name).sort(), manifest.actions.agentTools.slice().sort());
  for (const action of found) {
    checkSchema(action.inputSchema);
    assert.equal(action.availability, "bridge");
  }
  const write = found.find((action) => action.name === "register_interest");
  assert.equal(write.effect, "irreversible");
  assert.equal(write.confirmsInWindow, true);
  assert.ok(!write.callerOrigins.includes("*"));
  assert.deepEqual(Object.keys(write.inputSchema.properties), ["studyId"]);
});
