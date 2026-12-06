// Runs the public MCP endpoint on Node, for local checks and for hosts without edge
// functions (a Render web service, for example). It adapts Node's http to the same
// McpCore the Cloudflare function uses, and serves nothing else.
//
//   node tools/mcp-server.mjs            # http://127.0.0.1:8090/mcp
//   PORT=10000 HOST=0.0.0.0 node tools/mcp-server.mjs
import http from "node:http";
import { McpCore } from "../site/js/mcp-core.js";

const port = Number(process.env.PORT || 8090);
const host = process.env.HOST || "127.0.0.1";

const server = http.createServer(async (incoming, outgoing) => {
  const url = new URL(incoming.url || "/", `http://${incoming.headers.host || "localhost"}`);
  if (url.pathname !== "/mcp") {
    outgoing.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    outgoing.end("The MCP endpoint is at /mcp.");
    return;
  }
  // Read at most a little over the core's limit, so a huge body cannot fill memory.
  const chunks = [];
  let size = 0;
  for await (const chunk of incoming) {
    size += chunk.length;
    if (size > McpCore.MAX_BODY + 1024) {
      incoming.destroy();
      return;
    }
    chunks.push(chunk);
  }
  const hasBody = incoming.method !== "GET" && incoming.method !== "HEAD" && incoming.method !== "OPTIONS";
  const response = await McpCore.handle(new Request(url, {
    method: incoming.method,
    headers: { "content-type": String(incoming.headers["content-type"] || "") },
    body: hasBody ? Buffer.concat(chunks) : undefined,
  }));
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(Buffer.from(await response.arrayBuffer()));
});

server.listen(port, host, () => {
  console.log(`Winnow MCP endpoint: http://${host}:${port}/mcp`);
});
