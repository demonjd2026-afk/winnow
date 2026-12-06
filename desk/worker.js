// Cloudflare Worker entry for the demo research site. It runs for "/" only (see
// run_worker_first in wrangler.jsonc) and answers it with the home page. Static files
// are served under their exact names, with no redirect from "page.html" to "page", so
// the bridge page keeps the address the manifest gives for it; that setting leaves "/"
// to be mapped here.
export default {
  fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/") {
      url.pathname = "/index.html";
      return env.ASSETS.fetch(new Request(url, request));
    }
    return env.ASSETS.fetch(request);
  },
};
