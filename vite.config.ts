import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

// The Z3 engine files keep their names across upgrades, and this site's server
// never answers a revalidation with "not modified". The page therefore asks for
// them under a hash of their contents, an address that can be cached for good
// (see public/.htaccess). A new engine gets a new address.
const z3_asset_version = createHash("sha256")
  .update(readFileSync("public/z3-built.js"))
  .update(readFileSync("public/z3-built.wasm"))
  .digest("hex").slice(0, 16);

export default defineConfig({
  base: './',
  define: { __Z3_ASSET_VERSION__: JSON.stringify(z3_asset_version) },
  plugins: [{
    name: "z3-asset-version",
    transformIndexHtml(html, context) {
      const versioned = html.replace('src="z3-built.js"', `src="z3-built.js?v=${z3_asset_version}"`);
      // Only the production entry is published; the reference pages run locally.
      if (versioned === html && context.path === "/index.html") throw new Error("index.html no longer loads z3-built.js as expected.");
      return versioned;
    },
  }],
  build: { emptyOutDir: false, rolldownOptions: { input: { dosat: 'index.html' } } },
  server: {
    headers: {
      "Cross-Origin-Embedder-Policy": "require-corp",
      "Cross-Origin-Opener-Policy": "same-origin",
    },
  },
});
