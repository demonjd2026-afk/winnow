// Replays saved model answers through the voting rules, with no AI key and no network.
// tools/eval-judge.mjs saves every raw answer in docs/eval/raw/. This reads one of those
// files and runs the current Judge code over it, so a change to the vote or to the
// answer checks can be measured on the same model outputs.
//
//   node tools/eval-replay.mjs docs/eval/raw/<file>.json
//
// A rule that needs more answers than were recorded for a case stops there and counts
// the case as "ask", which is what the page does when it reaches its cap.
import { readFileSync } from "node:fs";
import { Judge } from "../site/js/judge.js";

const file = process.argv[2];
if (!file) {
  console.error("Give a file from docs/eval/raw/.");
  process.exit(1);
}
const saved = JSON.parse(readFileSync(file, "utf8"));
const cases = JSON.parse(readFileSync(new URL(`./${saved.set}`, import.meta.url), "utf8"));
const expectedFor = new Map();
for (const [, criterion, facts, expected] of cases) {
  expectedFor.set(JSON.stringify([criterion, facts]), expected);
}
const RULES = [
  { label: "One sample, no vote", single: true },
  { label: "Vote, lead of 2", k: 2, extra: 0 },
  { label: "Vote, lead of 2, or 3 for a yes/no (the page)", k: 2, extra: 1 },
  { label: "Vote, lead of 3", k: 3, extra: 0 },
];

console.log(`${saved.model}, ${saved.set}, ${saved.cases.length} cases, replayed with the current code\n`);
for (const rule of RULES) {
  const tally = { correct: 0, confident: 0, safe: 0, samples: 0, shortOf: 0 };
  const misses = [];
  for (const item of saved.cases) {
    const spec = expectedFor.get(JSON.stringify([item.criterion, item.facts]));
    if (!spec) {
      continue;
    }
    const accepted = spec.split("|");
    const facts = item.facts.map((text, index) => ({ id: `F${index + 1}`, text }));
    let answer = "unknown";
    if (rule.single) {
      const vote = Judge.parseVote(item.samples[0], facts);
      answer = vote.ok ? vote.answer : "unknown";
      tally.samples += 1;
    } else {
      let next = 0;
      let ranOut = false;
      const ask = async () => {
        if (next >= item.samples.length) {
          ranOut = true;
          throw new Error("no more recorded answers");
        }
        next += 1;
        return item.samples[next - 1];
      };
      const judge = new Judge({ ask, system: "", k: rule.k, claimExtra: rule.extra, maxSamples: 8 });
      const outcome = await judge.decide(item.criterion, facts);
      answer = outcome.answer;
      tally.samples += Math.min(outcome.samples, item.samples.length);
      tally.shortOf += ranOut && !outcome.decided ? 1 : 0;
    }
    if (accepted.includes(answer)) {
      tally.correct += 1;
    } else if (answer === "unknown") {
      tally.safe += 1;
      misses.push(`  safe miss: expected ${spec} | ${item.criterion} | ${item.facts.join("; ")}`);
    } else {
      tally.confident += 1;
      misses.push(`  CONFIDENT ERROR: expected ${spec}, got ${answer} | ${item.criterion} | ${item.facts.join("; ")}`);
    }
  }
  const total = tally.correct + tally.confident + tally.safe;
  console.log(`${rule.label}: ${tally.correct}/${total} correct, ${tally.confident} confident errors, ${tally.safe} safe misses, ${(tally.samples / total).toFixed(1)} answers per case${tally.shortOf ? `, ${tally.shortOf} undecided for lack of recorded answers` : ""}`);
  for (const miss of misses) {
    console.log(miss);
  }
}
