// Cloudflare Worker entry for Winnow's origin. It runs only for /mcp, where it serves the
// public MCP endpoint; every other path is answered from the static files without
// reaching this code (see run_worker_first in wrangler.jsonc). Cloudflare bundles the
// import at deploy time. On a host without workers, use tools/mcp-server.mjs instead.
import { McpCore } from "./js/mcp-core.js";

export default {
  fetch(request, env) {
    if (new URL(request.url).pathname === "/mcp") {
      return McpCore.handle(request);
    }
    return env.ASSETS.fetch(request);
  },
};
