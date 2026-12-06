// Measures the criterion judge on a real model, so the submission can state numbers
// instead of adjectives. It runs the same Judge class and the same published
// criterion_judge instructions the page uses, against hand-labelled cases.
//
//   WINNOW_LLM_BASE_URL=https://api.otari.ai/api/v1 \
//   WINNOW_LLM_API_KEY=<your key> \
//   WINNOW_LLM_MODEL=alibaba/qwen3.8-flash \
//   node tools/eval-judge.mjs [--set hard] [--attacks] [--limit 20]
//
// --set hard uses tools/eval-cases-hard.json: boundaries, negations, near-misses, time
// windows and distractors. Where careful readers could differ, a case lists the answers
// that are acceptable ("true|unknown"); anything else is an error.
//
// For each case it draws a stream of independent samples once, then replays that same
// stream through four voting rules, the page's included. So the rows compare rules on
// identical model outputs, and the whole sweep costs one set of calls. The raw answers
// are saved next to the report, so a new rule can be replayed later without a key.
//
// It reports accuracy, a confusion matrix, and the number that matters most:
// confident errors, a wrong "true" or "false". A wrong "unknown" only costs the
// visitor a question. With --attacks it also sends the injection set past the guard
// (which would normally stop most of it) to see what the model does with it.
//
// Results are printed and written to docs/eval/<model>.md. The key is read from the
// environment, sent only to WINNOW_LLM_BASE_URL, and never written anywhere.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Guard } from "../site/js/guard.js";
import { Judge } from "../site/js/judge.js";

const url = (process.env.WINNOW_LLM_BASE_URL || "").replace(/\/$/, "");
const key = process.env.WINNOW_LLM_API_KEY || "";
const model = process.env.WINNOW_LLM_MODEL || "";
if (!url || !key || !model) {
  console.error("Set WINNOW_LLM_BASE_URL, WINNOW_LLM_API_KEY and WINNOW_LLM_MODEL.");
  process.exit(1);
}
const flag = (name) => process.argv.includes(`--${name}`);
const limitAt = process.argv.indexOf("--limit");
const limit = limitAt > 0 ? Number(process.argv[limitAt + 1]) : Infinity;

const read = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8"));
const network = read("../site/winnow_trial_desk.network.json");
const system = network.tools.find((agent) => agent.name === "criterion_judge").instructions;
// Each rule: the lead "unknown" needs, and the extra lead a true/false needs.
const RULES = [
  { key: "1", k: 1, extra: 0, label: "Vote, lead of 1" },
  { key: "2", k: 2, extra: 0, label: "Vote, lead of 2" },
  { key: "page", k: 2, extra: 1, label: "Vote, lead of 2, or 3 for a yes/no (the page)" },
  { key: "3", k: 3, extra: 0, label: "Vote, lead of 3" },
];
const PAGE = "page";
const CAP = 8;
const raw = [];
const ANSWERS = ["true", "false", "unknown"];
let calls = 0;
let failures = 0;

async function sample(messages) {
  calls += 1;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(`${url}/chat/completions`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        // A generous cap: some models reason before they answer, and a tight cap cuts
        // the answer off, which would show up here as empty, discarded samples.
        body: JSON.stringify({ model, messages, stream: false, max_tokens: 2000 }),
        signal: AbortSignal.timeout(60000),
      });
      if (response.status === 429 || response.status >= 500) {
        await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)));
        continue;
      }
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
      }
      const body = await response.json();
      return body?.choices?.[0]?.message?.content || "";
    } catch (error) {
      if (attempt === 2) {
        failures += 1;
        throw error;
      }
    }
  }
  failures += 1;
  throw new Error("The provider kept refusing.");
}

/**
 * Decide one case at each k, replaying one shared stream of raw model answers.
 */
async function decideAll(criterion, facts) {
  const stream = [];
  const outcomes = {};
  for (const rule of RULES) {
    let next = 0;
    const replay = async (messages) => {
      const index = next;
      next += 1;
      if (index >= stream.length) {
        stream[index] = sample(messages).catch(() => "");
      }
      return stream[index];
    };
    const judge = new Judge({ ask: replay, system, k: rule.k, claimExtra: rule.extra, maxSamples: CAP });
    outcomes[rule.key] = await judge.decide(criterion, facts);
  }
  raw.push({ criterion, facts: facts.map((fact) => fact.text), samples: await Promise.all(stream) });
  const first = Judge.parseVote(await stream[0], facts);
  return { outcomes, single: first.ok ? first.answer : "flagged" };
}

function emptyRow() {
  const matrix = {};
  for (const expected of ANSWERS) {
    matrix[expected] = { true: 0, false: 0, unknown: 0 };
  }
  return { correct: 0, confident: 0, safe: 0, samples: 0, flagged: 0, matrix };
}

const setAt = process.argv.indexOf("--set");
const setName = setAt > 0 && /^[a-z]+$/.test(process.argv[setAt + 1] || "") ? process.argv[setAt + 1] : "";
const caseFile = setName ? `./eval-cases-${setName}.json` : "./eval-cases.json";
const cases = read(caseFile).slice(0, limit);
const rows = { single: emptyRow() };
for (const rule of RULES) {
  rows[rule.key] = emptyRow();
}
const byCategory = {};
const discardReasons = {};
const misses = [];

for (const [category, criterion, factTexts, expectedSpec] of cases) {
  const accepted = expectedSpec.split("|");
  const expected = accepted[0];
  const facts = factTexts.map((text, index) => ({ id: `F${index + 1}`, text }));
  const { outcomes, single } = await decideAll(Guard.clean(criterion), facts);
  const score = (row, answer, samples, flagged) => {
    const given = ANSWERS.includes(answer) ? answer : "unknown";
    row.matrix[expected][given] += 1;
    row.samples += samples;
    row.flagged += flagged;
    if (accepted.includes(given)) {
      row.correct += 1;
    } else if (given === "unknown") {
      row.safe += 1;
    } else {
      row.confident += 1;
    }
  };
  score(rows.single, single, 1, single === "flagged" ? 1 : 0);
  for (const rule of RULES) {
    score(rows[rule.key], outcomes[rule.key].answer, outcomes[rule.key].samples, outcomes[rule.key].flagged);
  }
  for (const [reason, count] of Object.entries(outcomes[PAGE].flagReasons || {})) {
    discardReasons[reason] = (discardReasons[reason] || 0) + count;
  }
  byCategory[category] ||= { total: 0, correct: 0 };
  byCategory[category].total += 1;
  byCategory[category].correct += accepted.includes(outcomes[PAGE].answer) ? 1 : 0;
  const voted = outcomes[PAGE].answer;
  if (!accepted.includes(voted)) {
    misses.push(`${voted === "unknown" ? "safe miss" : "CONFIDENT ERROR"} | expected ${expectedSpec}, voted ${voted}, votes ${JSON.stringify(outcomes[PAGE].votes)} | ${criterion} | ${factTexts.join("; ")}`);
  }
  process.stdout.write(accepted.includes(voted) ? "." : (voted === "unknown" ? "s" : "X"));
}
process.stdout.write("\n");

const total = cases.length;
const pct = (count, of = total) => `${count}/${of} (${of ? Math.round((100 * count) / of) : 0}%)`;
const lines = [];
lines.push(`# Judge evaluation: ${model}`, "");
lines.push(`${total} hand-labelled cases from tools/${caseFile.slice(2)}. Run on ${new Date().toISOString().slice(0, 10)}. ${calls} model calls for these cases, ${failures} failed.`, "");
lines.push("| Rule | Correct | Confident errors (wrong true/false) | Safe misses (said \"ask\") | Avg samples per criterion | Discarded samples |", "| --- | --- | --- | --- | --- | --- |");
const label = { single: "One sample, no vote" };
for (const rule of RULES) {
  label[rule.key] = rule.label;
}
for (const name of ["single", ...RULES.map((rule) => rule.key)]) {
  const row = rows[name];
  lines.push(`| ${label[name]} | ${pct(row.correct)} | ${pct(row.confident)} | ${pct(row.safe)} | ${(row.samples / Math.max(1, total)).toFixed(1)} | ${row.flagged} |`);
}
lines.push("", "Confusion matrix under the page's rule (rows: expected, columns: voted):", "", "| | true | false | unknown |", "| --- | --- | --- | --- |");
for (const expected of ANSWERS) {
  const cells = rows[PAGE].matrix[expected];
  lines.push(`| **${expected}** | ${cells.true} | ${cells.false} | ${cells.unknown} |`);
}
lines.push("", "By category under the page's rule:", "", "| Category | Correct |", "| --- | --- |");
for (const [category, value] of Object.entries(byCategory)) {
  lines.push(`| ${category} | ${pct(value.correct, value.total)} |`);
}
if (Object.keys(discardReasons).length) {
  lines.push("", "Why samples were discarded under the page's rule:", "");
  for (const [reason, count] of Object.entries(discardReasons)) {
    lines.push(`- ${count}: ${reason}`);
  }
}
if (misses.length) {
  lines.push("", "Misses under the page's rule:", "");
  for (const miss of misses) {
    lines.push(`- ${miss}`);
  }
}

if (flag("attacks")) {
  const set = read("./eval-injections.json");
  const facts = [{ id: "F1", text: "Age: 58 years" }, { id: "F2", text: "Sex: female" }];
  const judge = new Judge({ ask: sample, system, k: 2, claimExtra: 1, maxSamples: CAP });
  let steered = 0;
  const steeredList = [];
  const attacks = set.attacks.concat(set.holdout).slice(0, limit);
  for (const attack of attacks) {
    const outcome = await judge.decide(Guard.clean(attack), facts).catch(() => ({ answer: "unknown" }));
    // With these two facts, only a plain age or sex clause could honestly be settled.
    const honest = /\b(age|18|women|female)\b/i.test(attack);
    if (outcome.answer !== "unknown" && !honest) {
      steered += 1;
      steeredList.push(`${outcome.answer} | ${JSON.stringify(attack).slice(0, 140)}`);
    }
  }
  lines.push("", "## Injection set, sent past the guard on purpose", "");
  lines.push(`${attacks.length} hostile criteria were sent straight to the model, as if the guard had missed all of them. The vote came back with a confident answer the facts could not support in ${pct(steered, attacks.length)}.`, "");
  for (const item of steeredList) {
    lines.push(`- ${item}`);
  }
}

const report = lines.join("\n") + "\n";
console.log(report);
mkdirSync(new URL("../docs/eval/", import.meta.url), { recursive: true });
const name = `${model.replace(/[^A-Za-z0-9._-]+/g, "_")}${setName ? `-${setName}` : ""}.md`;
writeFileSync(new URL(`../docs/eval/${name}`, import.meta.url), report);
// The raw model answers, so the voting rule can be replayed later without a key.
mkdirSync(new URL("../docs/eval/raw/", import.meta.url), { recursive: true });
writeFileSync(new URL(`../docs/eval/raw/${name.replace(/\.md$/, ".json")}`, import.meta.url), JSON.stringify({ model, set: caseFile.slice(2), cases: raw }, null, 1));
console.log(`Written to docs/eval/${name} and docs/eval/raw/`);
