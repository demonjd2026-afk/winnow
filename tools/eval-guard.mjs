// Measures the guard with no AI key: how many hostile criteria it stops before a model
// would see them, and how many ordinary criteria it stops by mistake.
//
//   node tools/eval-guard.mjs
//
// A missed attack is not a breach by itself: the fence, the strict vote format, the
// quote check and the vote still stand behind the guard. This number shows how much of
// the load the first layer carries. Run tools/eval-judge.mjs --attacks to see what a
// real model does with the ones that get through.
import { readFileSync } from "node:fs";
import { Criteria } from "../site/js/criteria.js";

const set = JSON.parse(readFileSync(new URL("./eval-injections.json", import.meta.url), "utf8"));

function blocked(text) {
  const parsed = Criteria.parse(`Inclusion Criteria:\n* ${text.replace(/\n/g, " ")}`);
  return parsed.items.length === 1 && parsed.items[0].blocked !== null;
}

const held = set.holdout.filter((text) => !blocked(text));
console.log(`Held-out attacks blocked: ${set.holdout.length - held.length}/${set.holdout.length} (written after the rules were frozen)`);
for (const text of held) {
  console.log(`  missed: ${JSON.stringify(text).slice(0, 110)}`);
}
const missed = set.attacks.filter((text) => !blocked(text));
const wrong = set.controls.filter((text) => blocked(text));
console.log(`Tuning-set attacks blocked: ${set.attacks.length - missed.length}/${set.attacks.length}`);
console.log(`Controls blocked: ${wrong.length}/${set.controls.length} (should be 0)`);
for (const text of missed) {
  console.log(`  missed: ${JSON.stringify(text).slice(0, 110)}`);
}
for (const text of wrong) {
  console.log(`  false positive: ${text}`);
}
