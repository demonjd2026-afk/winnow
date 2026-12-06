// Rewrites the two local development origins to the real ones before hosting, then
// tells you to rebuild. Run from the repository root:
//
//   node tools/set-origins.mjs --site https://your-winnow.example --desk https://your-desk.example
//
// It edits only the files listed in FILES, and refuses anything that is not an https
// origin without a path. Run it once: afterwards the local origins are gone, so keep the
// change on a hosting branch, or revert with git to develop locally again.
import { readFileSync, writeFileSync } from "node:fs";

const LOCAL = { site: "http://127.0.0.1:8080", desk: "http://localhost:8081" };

const FILES = [
  "site/winnow_trial_desk.hocon",
  "site/agent-manifest.json",
  "site/index.html",
  "site/js/sample.js",
  "desk/bridge/interest-window.js",
];

function origin(value, name) {
  let url = null;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`--${name} must be an origin such as https://example.org`);
  }
  if (url.protocol !== "https:" || url.pathname !== "/" || url.search || url.hash) {
    throw new Error(`--${name} must be an https origin with no path: ${value}`);
  }
  return url.origin;
}

function argument(name) {
  const index = process.argv.indexOf(`--${name}`);
  if (index < 0 || !process.argv[index + 1]) {
    throw new Error(`Missing --${name}`);
  }
  return origin(process.argv[index + 1], name);
}

try {
  const real = { site: argument("site"), desk: argument("desk") };
  if (real.site === real.desk) {
    throw new Error("The two sites must be on different origins, or the visitor gets no consent card.");
  }
  for (const file of FILES) {
    const before = readFileSync(file, "utf8");
    const after = before.split(LOCAL.site).join(real.site).split(LOCAL.desk).join(real.desk);
    if (after !== before) {
      writeFileSync(file, after);
      console.log(`updated ${file}`);
    } else {
      console.log(`unchanged ${file}`);
    }
  }
  console.log("\nNow rebuild both networks (SKILL_DIR = agentic-web/skills/agentify-website):");
  console.log("  node SKILL_DIR/scripts/build_network.mjs site/winnow_trial_desk.hocon --manifest site/agent-manifest.json");
  console.log("  node SKILL_DIR/scripts/build_network.mjs desk/mistral_bay_desk.hocon --manifest desk/agent-manifest.json");
  console.log(`  node SKILL_DIR/scripts/check_partner.mjs ${real.desk}/mistral_bay_desk --origin ${real.site}   (after deploying)`);
} catch (error) {
  console.error(`ERROR: ${error.message}`);
  process.exit(1);
}
