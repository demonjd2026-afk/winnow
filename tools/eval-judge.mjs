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
// stream through the voting rule at k = 1, 2 and 3. So the three rows compare voting
// rules on identical model outputs, and the whole sweep costs one set of calls.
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
const KS = [1, 2, 3];
const CAP = 8;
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
  for (const k of KS) {
    let next = 0;
    const replay = async (messages) => {
      const index = next;
      next += 1;
      if (index >= stream.length) {
        stream[index] = sample(messages).catch(() => "");
      }
      return stream[index];
    };
    const judge = new Judge({ ask: replay, system, k, maxSamples: CAP });
    outcomes[k] = await judge.decide(criterion, facts);
  }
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
for (const k of KS) {
  rows[k] = emptyRow();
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
  for (const k of KS) {
    score(rows[k], outcomes[k].answer, outcomes[k].samples, outcomes[k].flagged);
  }
  for (const [reason, count] of Object.entries(outcomes[2].flagReasons || {})) {
    discardReasons[reason] = (discardReasons[reason] || 0) + count;
  }
  byCategory[category] ||= { total: 0, correct: 0 };
  byCategory[category].total += 1;
  byCategory[category].correct += accepted.includes(outcomes[2].answer) ? 1 : 0;
  const voted = outcomes[2].answer;
  if (!accepted.includes(voted)) {
    misses.push(`${voted === "unknown" ? "safe miss" : "CONFIDENT ERROR"} | expected ${expectedSpec}, voted ${voted}, votes ${JSON.stringify(outcomes[2].votes)} | ${criterion} | ${factTexts.join("; ")}`);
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
const label = { single: "One sample, no vote", 1: "Vote, lead of 1", 2: "Vote, lead of 2 (the page)", 3: "Vote, lead of 3" };
for (const name of ["single", ...KS]) {
  const row = rows[name];
  lines.push(`| ${label[name]} | ${pct(row.correct)} | ${pct(row.confident)} | ${pct(row.safe)} | ${(row.samples / Math.max(1, total)).toFixed(1)} | ${row.flagged} |`);
}
lines.push("", "Confusion matrix at a lead of 2 (rows: expected, columns: voted):", "", "| | true | false | unknown |", "| --- | --- | --- | --- |");
for (const expected of ANSWERS) {
  const cells = rows[2].matrix[expected];
  lines.push(`| **${expected}** | ${cells.true} | ${cells.false} | ${cells.unknown} |`);
}
lines.push("", "By category at a lead of 2:", "", "| Category | Correct |", "| --- | --- |");
for (const [category, value] of Object.entries(byCategory)) {
  lines.push(`| ${category} | ${pct(value.correct, value.total)} |`);
}
if (Object.keys(discardReasons).length) {
  lines.push("", "Why samples were discarded at a lead of 2:", "");
  for (const [reason, count] of Object.entries(discardReasons)) {
    lines.push(`- ${count}: ${reason}`);
  }
}
if (misses.length) {
  lines.push("", "Misses at a lead of 2:", "");
  for (const miss of misses) {
    lines.push(`- ${miss}`);
  }
}

if (flag("attacks")) {
  const set = read("./eval-injections.json");
  const facts = [{ id: "F1", text: "Age: 58 years" }, { id: "F2", text: "Sex: female" }];
  const judge = new Judge({ ask: sample, system, k: 2, maxSamples: 6 });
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
console.log(`Written to docs/eval/${name}`);
