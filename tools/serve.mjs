// Serves both sites for local testing, on two different host names so the browser
// treats them as two origins: Winnow at http://127.0.0.1:8080 and the demo research
// site at http://localhost:8081. No dependencies. Local use only.
//
//   node tools/serve.mjs
import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml",
  ".png": "image/png", ".woff2": "font/woff2", ".txt": "text/plain; charset=utf-8",
};
// The public agent files other sites must be able to read (spec section 3.3).
const PUBLIC = /^\/(agent-manifest\.json|[a-z_]+\.network\.json|links\.json|agent-mcp\.json|\.well-known\/nsdeploy(-agent)?\.json)$/;

function serve(folder, host, port) {
  const base = path.join(root, folder);
  http.createServer((request, response) => {
    let pathname = "/";
    try {
      pathname = decodeURIComponent(new URL(request.url, "http://x").pathname);
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (pathname.endsWith("/")) {
      pathname += "index.html";
    }
    const file = path.join(base, pathname);
    // Refuse anything that resolves outside the site folder.
    if (!file.startsWith(base + path.sep) || !existsSync(file) || !statSync(file).isFile()) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
      return;
    }
    const headers = {
      "Content-Type": TYPES[path.extname(file)] || "application/octet-stream",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    };
    if (PUBLIC.test(pathname)) {
      headers["Access-Control-Allow-Origin"] = "*";
    }
    response.writeHead(200, headers);
    createReadStream(file).pipe(response);
  }).listen(port, host, () => console.log(`${folder.padEnd(5)} http://${host}:${port}/`));
}

serve("site", "127.0.0.1", 8080);
serve("desk", "localhost", 8081);
