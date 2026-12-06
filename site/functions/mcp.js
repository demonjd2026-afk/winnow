// Cloudflare Pages Function: serves the public MCP endpoint at /mcp on Winnow's own
// origin. Cloudflare bundles the imports at deploy time. On a host without functions
// this file is simply never run; use tools/mcp-server.mjs there instead.
import { McpCore } from "../js/mcp-core.js";

export function onRequest(context) {
  return McpCore.handle(context.request);
}
