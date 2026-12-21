import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { PAGE_TITLES, pageTitle, type PageTitleKey } from "./src/lib/pageTitles.ts";
import { GOAL_PAGES, PAGES, SITE, calcScript, renderGoalPage, renderPage, renderRobots, renderSitemap, setBase, setFont, setLogos, themeScript } from "./scripts/seo-pages.mjs";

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

const isBetaBuild = (process.env.BASE_PATH || "/") === "/beta/";

/** The beta build writes the same titles the app sets in JS, so the tab does not change when scripts run. */
function betaTitles(): Plugin {
  return {
    name: "beta-titles",
    transformIndexHtml: {
      order: "pre",
      handler(html, ctx) {
        if (!isBetaBuild) return html;
        const key: PageTitleKey = ctx.path.startsWith("/recap/") ? "recap" : "home";
        const plain = PAGE_TITLES[key];
        const beta = pageTitle(key, true);
        return html
          .replace(`<title>${plain}</title>`, `<title>${beta}</title>`)
          .replace(`<meta property="og:title" content="${plain}" />`, `<meta property="og:title" content="${beta}" />`)
          .replace(`<meta name="twitter:title" content="${plain}" />`, `<meta name="twitter:title" content="${beta}" />`);
      },
    },
  };
}

/** Own title and description per copied page, so they stop repeating the home page meta. */
const COPIED_PAGE_META: Record<string, { title: string; description: string; noindex: boolean }> = {
  privacy: {
    title: pageTitle("privacy", isBetaBuild),
    description: "How DPACER handles your race plans and your Garmin connection.",
    noindex: false,
  },
  terms: {
    title: pageTitle("terms", isBetaBuild),
    description: "The terms for using the DPACER race pace calculator and Garmin workout sending.",
    noindex: false,
  },
  "403": {
    title: pageTitle("403", isBetaBuild),
    description: "You do not have access to this page.",
    noindex: true,
  },
  "404": {
    title: pageTitle("404", isBetaBuild),
    description: "This page does not exist. Head back to the DPACER race pace calculator.",
    noindex: true,
  },
};

/**
 * CloudFront serves one 404 page for the whole site, so a missing page under /beta/ lands on the production
 * 404.html. This external script (inline would need a CSP hash) runs first in that page's head and swaps in
 * /beta/404.html. The address bar and the 404 status are untouched; on any failure the production page stays.
 */
const BETA_404_HANDOFF = `(function () {
  var p = location.pathname;
  if (p !== "/beta" && p.indexOf("/beta/") !== 0) return;
  var hide = document.createElement("style");
  hide.textContent = "html{visibility:hidden}";
  document.head.appendChild(hide);
  // Wait for the production page to finish parsing, otherwise its parser keeps writing after ours.
  document.addEventListener("DOMContentLoaded", function () {
    try {
      var request = new XMLHttpRequest();
      request.open("GET", "/beta/404.html", false);
      request.send();
      if (request.status === 200 && request.responseText.indexOf("DPACER Beta") !== -1) {
        document.open();
        document.write(request.responseText);
        document.close();
        return;
      }
    } catch (error) {}
    hide.remove();
  });
})();
`;

/** CloudFront serves privacy, terms, 403, and 404 from copied index.html files. */
function legalPageFiles(): Plugin {
  return {
    name: "legal-page-files",
    apply: "build",
    writeBundle(options) {
      if (!options.dir) return;
      const indexHtml = path.join(options.dir, "index.html");
      const home = readFileSync(indexHtml, "utf8");
      // These pages are copies of the planner shell, so the home canonical and meta must not follow them.
      const canonical = /\s*<link rel="canonical" href="[^"]*" \/>/;
      const replaceAttr = (html: string, pattern: RegExp, value: string) => html.replace(pattern, (_m, head: string, tail: string) => `${head}${value}${tail}`);
      const pageHtml = (page: string) => {
        const meta = COPIED_PAGE_META[page];
        const url = `${SITE}/${page}/`;
        let html = home.replace(canonical, page === "privacy" || page === "terms" ? `\n    <link rel="canonical" href="${url}" />` : "");
        html = html.replace(/<title>[^<]*<\/title>/, `<title>${meta.title}</title>`);
        html = replaceAttr(html, /(<meta name="description" content=")[^"]*(" \/>)/, meta.description);
        html = replaceAttr(html, /(<meta property="og:url" content=")[^"]*(" \/>)/, url);
        html = replaceAttr(html, /(<meta property="og:title" content=")[^"]*(" \/>)/, meta.title);
        html = replaceAttr(html, /(<meta property="og:description" content=")[^"]*(" \/>)/, meta.description);
        html = replaceAttr(html, /(<meta name="twitter:title" content=")[^"]*(" \/>)/, meta.title);
        html = replaceAttr(html, /(<meta name="twitter:description" content=")[^"]*(" \/>)/, meta.description);
        if (meta.noindex && !html.includes('name="robots"')) {
          html = html.replace("</head>", `    <meta name="robots" content="noindex, nofollow" />\n  </head>`);
        }
        return html;
      };
      // Only the production build hands /beta/ misses over to the beta 404 page.
      // Hashed name: the deploy uploads non-HTML files as immutable for a year.
      const handoffFile = `beta-404.${createHash("sha256").update(BETA_404_HANDOFF).digest("hex").slice(0, 8)}.js`;
      const withHandoff = (html: string) =>
        isBetaBuild ? html : html.replace("<head>", `<head>\n    <script src="/${handoffFile}"></script>`);
      if (!isBetaBuild) writeFileSync(path.join(options.dir, handoffFile), BETA_404_HANDOFF);
      writeFileSync(path.join(options.dir, "403.html"), pageHtml("403"));
      writeFileSync(path.join(options.dir, "404.html"), withHandoff(pageHtml("404")));
      for (const page of Object.keys(COPIED_PAGE_META)) {
        const pageDir = path.join(options.dir, page);
        mkdirSync(pageDir, { recursive: true });
        writeFileSync(path.join(pageDir, "index.html"), page === "404" ? withHandoff(pageHtml(page)) : pageHtml(page));
      }
    },
  };
}

/**
 * The beta copy of a race page, so a beta visitor can try it: the beta CSP, "DPACER Beta" in the titles and
 * noindex, as the other beta pages get from betaCspMeta, betaTitles and channelSeoMeta. The canonical stays on
 * the live page. Analytics follow the same plugins as every other beta page.
 */
function betaRacePage(html: string) {
  const policy = betaContentSecurityPolicy();
  const head = [`<meta name="robots" content="noindex, nofollow" />`];
  if (policy) head.push(`<meta http-equiv="Content-Security-Policy" content="${policy}" />`);
  return html
    .replace(/(<title>[^<]*)\| DPACER(<\/title>)/, "$1| DPACER Beta$2")
    .replace(/(<meta property="og:title" content="[^"]*)\| DPACER(" \/>)/, "$1| DPACER Beta$2")
    .replace("</head>", `${head.join("\n")}\n</head>`);
}

/**
 * Static race-distance pages. The live build at / also writes the sitemap and robots.txt; the beta build at
 * /beta/ writes noindexed copies of the pages (no sitemap or robots.txt) whose links and files stay on /beta/.
 */
function seoPages(): Plugin {
  return {
    name: "seo-pages",
    apply: "build",
    generateBundle() {
      const base = process.env.BASE_PATH || "/";
      if (base !== "/" && base !== "/beta/") return;
      const beta = base === "/beta/";
      setBase(base);
      // Use the app's own logos so the static pages match the planner in light and dark mode.
      const logoUrl = (file: string) => {
        const source = readFileSync(path.join(projectRoot, "src/assets", file));
        const hash = createHash("sha256").update(source).digest("hex").slice(0, 8);
        const fileName = `assets/seo-${file.replace(".webp", "")}-${hash}.webp`;
        this.emitFile({ type: "asset", fileName, source });
        return `${base}${fileName}`;
      };
      setLogos({ light: logoUrl("dpacer-logo.webp"), dark: logoUrl("dpacer-logo-dark.webp") });
      // Archivo, the planner's typeface, as a hashed file: the CSP allows fonts from 'self' only.
      const fontSource = readFileSync(path.join(projectRoot, "node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2"));
      const fontName = `assets/seo-archivo-${createHash("sha256").update(fontSource).digest("hex").slice(0, 8)}.woff2`;
      this.emitFile({ type: "asset", fileName: fontName, source: fontSource });
      setFont(`${base}${fontName}`);
      const page = (html: string) => (beta ? betaRacePage(html) : html);
      for (const race of PAGES) {
        this.emitFile({ type: "asset", fileName: `${race.slug}/index.html`, source: page(renderPage(race)) });
      }
      for (const goal of GOAL_PAGES) {
        this.emitFile({ type: "asset", fileName: `${goal.slug}/index.html`, source: page(renderGoalPage(goal)) });
      }
      this.emitFile({ type: "asset", fileName: "seo-calc.js", source: calcScript });
      this.emitFile({ type: "asset", fileName: "seo-theme.js", source: themeScript });
      if (beta) return;
      this.emitFile({ type: "asset", fileName: "sitemap.xml", source: renderSitemap() });
      this.emitFile({ type: "asset", fileName: "robots.txt", source: renderRobots() });
    },
  };
}

/**
 * Cloudflare Web Analytics on every page the build writes: the planner, the recap, the copied legal and
 * error pages (copies of the built index.html), and the static pace pages. A plain tag in each page's
 * head, so a page counts even before or without its app script. Builds without a token get none.
 */
function cloudflareAnalytics(): Plugin {
  let token = "";
  const tag = () =>
    `    <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "${token}"}'></script>`;
  const addTag = (html: string) =>
    !token || html.includes("static.cloudflareinsights.com/beacon.min.js") ? html : html.replace("</head>", `${tag()}\n  </head>`);
  return {
    name: "cloudflare-analytics",
    apply: "build",
    configResolved(config) {
      const value = config.env.VITE_CLOUDFLARE_ANALYTICS_TOKEN || process.env.VITE_CLOUDFLARE_ANALYTICS_TOKEN || "";
      // The token goes inside an HTML attribute: accept only what Cloudflare issues.
      token = /^[A-Za-z0-9]+$/.test(value) ? value : "";
    },
    transformIndexHtml: { order: "post", handler: addTag },
    generateBundle(_options, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === "asset" && file.fileName.endsWith(".html") && typeof file.source === "string") {
          file.source = addTag(file.source);
        }
      }
    },
  };
}

/**
 * Google Analytics 4 on every page the production build writes, the same pages as Cloudflare Web Analytics.
 * Beta must not count: beta builds get no GA at all, and the production 404 page, which CloudFront also
 * serves for a missing /beta/ path before handing off to the beta 404, sends nothing there either.
 * So each page loads one small same-origin script (the CSP allows no inline scripts; hashed name, since the
 * deploy uploads non-HTML files as immutable for a year) that skips /beta paths and otherwise sets up gtag
 * and loads Google's gtag.js. Dev builds get none.
 */
const DEFAULT_GA_ID = "G-QSKGP5VQLG";

function googleAnalytics(): Plugin {
  let id = "";
  let base = "/";
  let initFile = "";
  let initSource = "";
  const addTag = (html: string) => {
    if (!id || html.includes(`src="${base}${initFile}"`)) return html;
    return html.replace("</head>", `    <script src="${base}${initFile}"></script>\n  </head>`);
  };
  return {
    name: "google-analytics",
    apply: "build",
    configResolved(config) {
      const value = config.env.VITE_GA_MEASUREMENT_ID || process.env.VITE_GA_MEASUREMENT_ID || DEFAULT_GA_ID;
      // The ID goes into a URL and a script: accept only a GA4 measurement ID. Beta builds get none.
      id = !isBetaBuild && /^G-[A-Z0-9]+$/.test(value) ? value : "";
      base = config.base;
      initSource =
        "(function () {\n" +
        "  // Beta visits (including the production 404 shown for a missing /beta/ path) send nothing to Google.\n" +
        "  var path = location.pathname;\n" +
        "  if (path === \"/beta\" || path.indexOf(\"/beta/\") === 0) return;\n" +
        "  window.dataLayer = window.dataLayer || [];\n" +
        "  window.gtag = function () { dataLayer.push(arguments); };\n" +
        "  gtag(\"js\", new Date());\n" +
        `  gtag("config", "${id}");\n` +
        "  var script = document.createElement(\"script\");\n" +
        "  script.async = true;\n" +
        `  script.src = "https://www.googletagmanager.com/gtag/js?id=${id}";\n` +
        "  document.head.appendChild(script);\n" +
        "})();\n";
      initFile = `ga-init.${createHash("sha256").update(initSource).digest("hex").slice(0, 8)}.js`;
    },
    transformIndexHtml: { order: "post", handler: addTag },
    generateBundle(_options, bundle) {
      if (!id) return;
      this.emitFile({ type: "asset", fileName: initFile, source: initSource });
      for (const file of Object.values(bundle)) {
        if (file.type === "asset" && file.fileName.endsWith(".html") && typeof file.source === "string") {
          file.source = addTag(file.source);
        }
      }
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

/**
 * Dev and preview only: /recap (no slash) goes to /recap/, as the production host already does. Without this
 * the dev server's SPA fallback serves the planner, which shows its 404 for /recap. The query string is kept.
 */
function recapSlash(): Plugin {
  const redirect = (base: string) => (req: { url?: string }, res: { statusCode: number; setHeader(k: string, v: string): void; end(): void }, next: () => void) => {
    const [pathname, query] = (req.url || "").split("?", 2);
    if (pathname !== `${base}recap`) return next();
    res.statusCode = 301;
    res.setHeader("Location", `${base}recap/${query === undefined ? "" : `?${query}`}`);
    res.end();
  };
  return {
    name: "recap-slash",
    configureServer(server) {
      server.middlewares.use(redirect(server.config.base));
    },
    configurePreviewServer(server) {
      server.middlewares.use(redirect(server.config.base));
    },
  };
}

// Listen on this machine only. A host that must be reachable from outside (a container, Figma Make) sets HOST=0.0.0.0.
const devHost = process.env.HOST || "localhost";

export default defineConfig({
  base: process.env.BASE_PATH || "/",
  plugins: [betaCspMeta(), betaTitles(), channelSeoMeta(), seoPages(), cloudflareAnalytics(), googleAnalytics(), legalPageFiles(), recapSlash(), react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(projectRoot, "src"),
    },
  },
  server: {
    host: devHost,
    port: parseInt(process.env.PORT || "8443"),
    strictPort: true,
  },
  preview: {
    host: devHost,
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
