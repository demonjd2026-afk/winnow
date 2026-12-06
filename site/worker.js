// Cloudflare Worker entry for Winnow's origin. It runs for three paths only (see
// run_worker_first in wrangler.jsonc); every other path is a static file that never
// reaches this code.
//   /mcp   the public MCP endpoint. On a host without workers, use tools/mcp-server.mjs.
//   /v1/…  free demo mode's relay to the model provider (server/relay.js).
//   /      the home page. Static files are served under their exact names, with no
//          redirect from "page.html" to "page", so the bridge page keeps the address
//          the manifest gives for it; that setting leaves "/" to be mapped here.
// Cloudflare bundles the imports at deploy time.
import { DurableObject } from "cloudflare:workers";
import manifest from "./agent-manifest.json";
import { McpCore } from "./js/mcp-core.js";
import { AllowanceBook } from "./server/allowance-book.js";
import { Relay } from "./server/relay.js";

/**
 * The site's one allowance book, kept in a Durable Object so every call counts once.
 */
export class Allowance extends DurableObject {
  take(visitor, now) {
    return new AllowanceBook(this.ctx.storage).take(visitor, now);
  }
}

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/mcp") {
      return McpCore.handle(request);
    }
    if (url.pathname === Relay.PATH) {
      const relay = new Relay({
        // The pages the relay answers: this site, and the partner sites its manifest lists.
        origins: [url.origin, ...manifest.allowed_peers],
        config: {
          baseUrl: env.WINNOW_LLM_BASE_URL,
          apiKey: env.WINNOW_LLM_API_KEY,
          model: env.WINNOW_LLM_MODEL,
        },
        allowance: env.ALLOWANCE.get(env.ALLOWANCE.idFromName("site")),
        fetch: (target, init) => fetch(target, init),
      });
      return relay.handle(request);
    }
    if (url.pathname === "/") {
      url.pathname = "/index.html";
      return env.ASSETS.fetch(new Request(url, request));
    }
    return env.ASSETS.fetch(request);
  },
};
