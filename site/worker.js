// Cloudflare Worker entry for Winnow's origin. It runs for two paths only (see
// run_worker_first in wrangler.jsonc); every other path is a static file that never
// reaches this code.
//   /mcp  the public MCP endpoint. Cloudflare bundles the import at deploy time; on a
//         host without workers, use tools/mcp-server.mjs instead.
//   /     the home page. Static files are served under their exact names, with no
//         redirect from "page.html" to "page", so the bridge page keeps the address
//         the manifest gives for it; that setting leaves "/" to be mapped here.
import { McpCore } from "./js/mcp-core.js";

export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/mcp") {
      return McpCore.handle(request);
    }
    if (url.pathname === "/") {
      url.pathname = "/index.html";
      return env.ASSETS.fetch(new Request(url, request));
    }
    return env.ASSETS.fetch(request);
  },
};
