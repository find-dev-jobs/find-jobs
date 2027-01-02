// The site's pages. `npm run dev` serves them on :5173 and forwards api/* to the dev
// server (node scripts/dev-server.js, :4173), which answers the same paths the static
// build writes and the Lambda serves. `npm run build` writes web/dist.
//
// public/ (og.png, robots.txt, sitemap.xml, featured.json) is copied into the build
// as is. shared/description.js sits outside web/ because the scraper and the API use it
// too, hence the wider fs.allow.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const page = (name) => fileURLToPath(new URL(name, import.meta.url));

// src/moved-in.js, inline and first in every page's <head>: it has to run before the
// theme and country scripts and the app read browser storage.
const movedIn = {
  name: "moved-in",
  transformIndexHtml: {
    order: "pre",
    handler(html) {
      // Its comments stay in the source; every page would download them otherwise.
      const script = readFileSync(fileURLToPath(new URL("src/moved-in.js", import.meta.url)), "utf8")
        .split("\n").filter((line) => !/^\s*\/\//.test(line)).join("\n");
      return html.replace(/<head>/, () => `<head>\n  <script>\n${script}</script>`);
    },
  },
};

// An investor's page for search engines (/<id>-portfolio-jobs) is written only by the
// full build (scripts/landing.js). In `npm run dev` it is the plain investor page.
const firmPages = {
  name: "firm-pages",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const m = /^\/([a-z0-9-]+)-portfolio-jobs(?:\?|$)/.exec(req.url || "");
      if (!m) return next();
      res.statusCode = 302;
      res.setHeader("location", `/firm.html?id=${m[1]}`);
      res.end();
    });
  },
};

export default defineConfig({
  plugins: [movedIn, firmPages, react(), tailwindcss()],
  // "@/…" is src/, as shadcn's components import it (components.json, jsconfig.json).
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Relative: Pages and S3 serve the site from the root, but nothing here assumes it.
  base: "./",
  server: {
    port: 5173,
    fs: { allow: [repoRoot] },
    proxy: { "/api": "http://localhost:4173" },
  },
  // One entry per page; shared code (React, the header, the job list) is split into
  // chunks the pages share.
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        index: page("index.html"),
        in: page("in.html"),
        firm: page("firm.html"),
        firms: page("firms.html"),
        about: page("about.html"),
        404: page("404.html"),
      },
    },
  },
});
