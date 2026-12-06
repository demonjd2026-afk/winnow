// Runs the criteria parser and the guard over real, live registry records, to measure
// how often ordinary sponsor-written criteria are blocked by mistake and how often a
// record has no list structure. No AI key. Sends only condition names to the registry.
//
//   node tools/eval-guard-live.mjs
import { Criteria } from "../site/js/criteria.js";
import { Registry } from "../site/js/registry.js";

const conditions = ["type 2 diabetes", "asthma", "breast cancer", "hypertension", "depression", "rheumatoid arthritis", "chronic kidney disease", "epilepsy"];
const registry = new Registry();
const tally = { studies: 0, unstructured: 0, criteria: 0, blocked: 0, truncated: 0 };
const examples = [];
for (const condition of conditions) {
  const found = await registry.search({ condition, limit: 20 });
  for (const study of found.studies) {
    const parsed = Criteria.parse(study.criteriaText);
    tally.studies += 1;
    tally.unstructured += parsed.structured ? 0 : 1;
    tally.truncated += parsed.truncated ? 1 : 0;
    tally.criteria += parsed.items.length;
    for (const item of parsed.items) {
      if (item.blocked) {
        tally.blocked += 1;
        if (examples.length < 12) {
          examples.push(`${study.nctId} ${item.id} [${item.blocked}] ${item.text.slice(0, 110)}`);
        }
      }
    }
  }
  await new Promise((resolve) => setTimeout(resolve, 600));
}
console.log(`Studies read: ${tally.studies} (recruiting, ${conditions.length} conditions)`);
console.log(`No list structure, nothing guessed: ${tally.unstructured}`);
console.log(`Over the 40-criterion cap: ${tally.truncated}`);
console.log(`Criteria parsed: ${tally.criteria}`);
console.log(`Blocked by the guard: ${tally.blocked} (${(100 * tally.blocked / Math.max(1, tally.criteria)).toFixed(2)}%)`);
for (const line of examples) {
  console.log(`  ${line}`);
}
