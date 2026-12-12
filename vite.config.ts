import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { GOAL_PAGES, PAGES, SITE, calcScript, renderGoalPage, renderPage, renderRobots, renderSitemap, setLogos, themeScript } from "./scripts/seo-pages.mjs";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));

/** csp.json lists each directive with its sources. */
function betaContentSecurityPolicy() {
  const directives = JSON.parse(readFileSync(path.join(projectRoot, "csp.json"), "utf8")) as Record<
    string,
    string[]
  >;
  return Object.entries(directives)
    .map(([directive, sources]) => [directive, ...sources].join(" "))
    .join("; ");
}

/** The beta pages are served from the same site as the live app, so lock the beta document itself. */
function betaCspMeta(): Plugin {
  const policy = betaContentSecurityPolicy();
  return {
    name: "beta-csp-meta",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        if ((process.env.BASE_PATH || "/") !== "/beta/" || !policy) return html;
        const tag = `    <meta http-equiv="Content-Security-Policy" content="${policy}" />`;
        return html.replace("</head>", `${tag}\n  </head>`);
      },
    },
  };
}

/** CloudFront serves privacy, terms, 403, and 404 from copied index.html files. */
function legalPageFiles(): Plugin {
  return {
    name: "legal-page-files",
    apply: "build",
    writeBundle(options) {
      if (!options.dir) return;
      const indexHtml = path.join(options.dir, "index.html");
      const home = readFileSync(indexHtml, "utf8");
      // These pages are copies of the planner shell, so the home canonical must not follow them.
      const canonical = /\s*<link rel="canonical" href="[^"]*" \/>/;
      const withCanonical = (page: string) => home.replace(canonical, page ? `\n    <link rel="canonical" href="${SITE}/${page}/" />` : "");
      writeFileSync(path.join(options.dir, "403.html"), withCanonical(""));
      writeFileSync(path.join(options.dir, "404.html"), withCanonical(""));
      for (const page of ["privacy", "terms", "403", "404"]) {
        const pageDir = path.join(options.dir, page);
        mkdirSync(pageDir, { recursive: true });
        writeFileSync(path.join(pageDir, "index.html"), withCanonical(page === "privacy" || page === "terms" ? page : ""));
      }
    },
  };
}

/** Static race-distance pages, sitemap, and robots.txt. Only the live build at / gets them. */
function seoPages(): Plugin {
  return {
    name: "seo-pages",
    apply: "build",
    generateBundle() {
      if ((process.env.BASE_PATH || "/") !== "/") return;
      // Use the app's own logos so the static pages match the planner in light and dark mode.
      const logoUrl = (file: string) => {
        const source = readFileSync(path.join(projectRoot, "src/assets", file));
        const hash = createHash("sha256").update(source).digest("hex").slice(0, 8);
        const fileName = `assets/seo-${file.replace(".webp", "")}-${hash}.webp`;
        this.emitFile({ type: "asset", fileName, source });
        return `/${fileName}`;
      };
      setLogos({ light: logoUrl("dpacer-logo.webp"), dark: logoUrl("dpacer-logo-dark.webp") });
      for (const page of PAGES) {
        this.emitFile({ type: "asset", fileName: `${page.slug}/index.html`, source: renderPage(page) });
      }
      for (const goal of GOAL_PAGES) {
        this.emitFile({ type: "asset", fileName: `${goal.slug}/index.html`, source: renderGoalPage(goal) });
      }
      this.emitFile({ type: "asset", fileName: "seo-calc.js", source: calcScript });
      this.emitFile({ type: "asset", fileName: "seo-theme.js", source: themeScript });
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: renderSitemap() });
      this.emitFile({ type: "asset", fileName: "robots.txt", source: renderRobots() });
    },
  };
}

/** The live app is canonical at the site root; the beta copy must stay out of search results. */
function channelSeoMeta(): Plugin {
  return {
    name: "channel-seo-meta",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        const beta = (process.env.BASE_PATH || "/") === "/beta/";
        const page = ctx.path.startsWith("/recap/") ? "/recap/" : "/";
        const tag = beta
          ? `    <meta name="robots" content="noindex, nofollow" />`
          : `    <link rel="canonical" href="${SITE}${page}" />`;
        return html.replace("</head>", `${tag}\n  </head>`);
      },
    },
  };
}

export default defineConfig({
  base: process.env.BASE_PATH || "/",
  plugins: [betaCspMeta(), channelSeoMeta(), seoPages(), legalPageFiles(), react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(projectRoot, "src"),
    },
  },
  server: {
    host: "0.0.0.0",
    port: parseInt(process.env.PORT || "8443"),
    strictPort: true,
  },
  preview: {
    host: "0.0.0.0",
    port: parseInt(process.env.PORT || "8443"),
  },
  build: {
    rollupOptions: {
      input: {
        main: path.resolve(projectRoot, "index.html"),
        recap: path.resolve(projectRoot, "recap/index.html"),
      },
    },
  },
});
