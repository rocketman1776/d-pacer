// Static, crawlable pace-calculator pages generated at build time.
// The planner itself is a client-rendered app, so these pages give search engines
// real HTML (headings, pace tables, FAQ, structured data) for each race distance.

export const SITE = "https://dpacer.app";
const MILE = 1609.344;

/** Same logo files the app uses; the build swaps in hashed URLs via setLogos. One logo element whose image is
    a CSS background picked by the theme, so a page load fetches only the logo it shows (the other only after a
    theme switch), without relying on lazy-loading. Its 180:51 box is sized by CSS, so it never shifts. */
let LOGOS = { light: "/dpacer-logo.png", dark: "/dpacer-logo.png" };
export function setLogos(logos) {
  LOGOS = logos;
}

/** Self-hosted Archivo (the CSP allows fonts from 'self' only); the build swaps in the hashed file URL via setFont. */
let FONT_URL = "/archivo-latin-wdth-normal.woff2";
export function setFont(url) {
  FONT_URL = url;
}
/** Where the site is served: "/" for live, "/beta/" for the beta copies. Every internal link and file follows it.
    The beta copies are noindexed, so they carry no canonical, og:url or JSON-LD url pointing at the live page:
    with noindex that would be a mixed signal. */
let BASE = "/";
export function setBase(base) {
  BASE = base;
}
const isLive = () => BASE === "/";
/** The canonical and og:url tags: live pages only. */
const ownUrlTags = (url) => (isLive() ? { canonical: `<link rel="canonical" href="${url}" />\n`, og: `<meta property="og:url" content="${url}" />\n` } : { canonical: "", og: "" });

const SUN = '<svg class="sun" aria-hidden="true" fill="none" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" stroke="currentColor" stroke-linecap="round" stroke-width="1.8"/></svg>';
const MOON = '<svg class="moon" aria-hidden="true" fill="none" viewBox="0 0 24 24"><path d="M20 15.3A8.5 8.5 0 0 1 8.7 4a8.5 8.5 0 1 0 11.3 11.3Z" stroke="currentColor" stroke-linejoin="round" stroke-width="1.8"/></svg>';

const headerHtml = () => `<header>
<a class="logo-link" href="${BASE}" aria-label="DPACER"><span class="logo" role="img" aria-label="DPACER"></span></a>
<nav class="top"><a href="${BASE}">Race planner</a><a href="${BASE}recap/">Garmin recap</a><button id="theme" class="theme-button" type="button" aria-label="Switch to dark mode">${MOON}${SUN}</button></nav>
</header>`;


const fmt = (seconds) => {
  const s = Math.round(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
};
const paceRange = (a, b) => `${fmt(a)}–${fmt(b)}`;
const esc = (text) =>
  String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Rough guide to how training paces relate to goal race pace (multiples of race pace). */
export const PAGES = [
  {
    slug: "5k-pace-calculator",
    id: "5k",
    strategyTip: "The 5K is short enough that a fast start feels fine for the first kilometer and then costs you badly. Run the first mile about 3 to 5 seconds slower than goal pace, settle in, and spend whatever is left over the final kilometer.",
    name: "5K",
    meters: 5000,
    title: "5K Pace Calculator & 5K Training Pace Chart | DPACER",
    description:
      "Free 5K pace calculator. Enter your goal time to get your pace per mile and per km, a 5K pace chart, and the easy, tempo and interval paces to train at.",
    h1: "5K pace calculator and training paces",
    intro:
      "Enter the 5K time you want to run and get the pace you need per mile and per kilometer, plus the paces to train at for easy runs, tempo runs and intervals.",
    goals: [900, 1020, 1080, 1200, 1320, 1440, 1500, 1620, 1710, 1800, 1980, 2100, 2400],
    defaultGoal: 1500,
    training: [
      ["Easy / recovery run", 1.18, 1.32, "Conversational. Most of your weekly miles belong here."],
      ["Tempo run", 1.06, 1.1, "Comfortably hard, about what you could hold for an hour."],
      ["Interval repeats (800 m to 1 mile)", 0.97, 1.0, "Hard efforts with jog recoveries to build 5K speed."],
      ["Strides (100 m)", 0.88, 0.94, "Short, relaxed accelerations after easy runs."],
    ],
    faq: [
      [
        "What pace do I need for a 25 minute 5K?",
        "A 25:00 5K is 8:03 per mile, or 5:00 per kilometer.",
      ],
      [
        "How do I train for a 5K?",
        "Most 5K training plans run three to five days a week: mostly easy runs, one session of intervals or tempo running, and one longer run. Build mileage gradually over 6 to 10 weeks and keep easy days genuinely easy.",
      ],
      [
        "Should I run an even pace in a 5K?",
        "Even or very slightly negative pacing works best for most runners. Going out too fast in the first kilometer is the most common reason a 5K falls apart in the last mile.",
      ],
    ],
  },
  {
    slug: "10k-pace-calculator",
    id: "10k",
    strategyTip: "Hold back through the first 2 km, lock into goal pace through the middle, and decide at 8 km whether you have room to push. Negative splits of 5 to 10 seconds per mile are realistic for well-trained runners.",
    name: "10K",
    meters: 10000,
    title: "10K Pace Calculator & 10K Training Pace Chart | DPACER",
    description:
      "Free 10K pace calculator. Enter your goal time to get your pace per mile and per km, a 10K pace chart, and the easy, tempo and interval paces for 10K training.",
    h1: "10K pace calculator and training paces",
    intro:
      "Enter your 10K goal time to see the pace you need per mile and per kilometer, then use the training paces below to plan your 10K workouts.",
    goals: [2100, 2400, 2700, 2880, 3000, 3300, 3600, 3900, 4200, 4500, 4800, 5400],
    defaultGoal: 3000,
    training: [
      ["Easy / recovery run", 1.17, 1.3, "Conversational pace for most of your weekly mileage."],
      ["Long run", 1.12, 1.27, "Steady and relaxed; builds the endurance a 10K rests on."],
      ["Tempo run", 1.03, 1.07, "Comfortably hard; roughly 15 to 30 seconds per mile slower than 10K pace."],
      ["Interval repeats (1 km to 2 km)", 0.94, 0.99, "Controlled hard efforts with short jog recoveries."],
    ],
    faq: [
      [
        "What pace do I need for a 50 minute 10K?",
        "A 50:00 10K is 8:03 per mile, or 5:00 per kilometer.",
      ],
      [
        "How do I train for a 10K?",
        "A typical 10K plan is 8 to 12 weeks with three to five runs a week: easy runs, one tempo or interval workout, and a weekly long run of about 60 to 90 minutes. Add distance gradually, about 10 percent per week at most.",
      ],
      [
        "How many miles is a 10K?",
        "A 10K is 6.21 miles (10 kilometers).",
      ],
    ],
  },
  {
    slug: "half-marathon-pace-calculator",
    id: "half",
    strategyTip: "Treat the first 5 km as a warm-up that happens to be at goal pace or a few seconds slower. Stay even through 10 miles, then use the last 5 km to speed up if you feel good. Plan fuel at roughly every 5 km.",
    name: "Half marathon",
    meters: 21097.5,
    title: "Half Marathon Pace Calculator & Training Pace Chart | DPACER",
    description:
      "Free half marathon pace calculator. Enter your goal time to get your pace per mile and per km, a half marathon pace chart, and training paces for your long runs and workouts.",
    h1: "Half marathon pace calculator and training paces",
    intro:
      "Enter your half marathon goal time to get the pace you need per mile and per kilometer, plus the training paces for easy runs, long runs and tempo work.",
    goals: [4800, 5400, 5700, 6000, 6300, 6600, 6900, 7200, 7800, 8400, 9000, 9900, 10800],
    defaultGoal: 6600,
    training: [
      ["Easy / recovery run", 1.15, 1.28, "Conversational; keeps the weekly volume sustainable."],
      ["Long run", 1.1, 1.25, "Time on your feet at a relaxed effort, building toward 10 to 12 miles."],
      ["Half marathon pace segments", 1.0, 1.0, "Blocks inside long runs to rehearse race effort."],
      ["Tempo run", 0.95, 0.99, "Comfortably hard, a little quicker than goal race pace."],
    ],
    faq: [
      [
        "What pace do I need for a 2 hour half marathon?",
        "A 2:00:00 half marathon is 9:09 per mile, or 5:41 per kilometer.",
      ],
      [
        "How do I train for a half marathon?",
        "Most plans run 10 to 14 weeks with three to five runs a week: easy runs, one tempo or interval session, and a weekly long run that grows to 10 to 12 miles. Cut back the final two weeks before race day.",
      ],
      [
        "How many miles is a half marathon?",
        "A half marathon is 13.1 miles (21.0975 kilometers).",
      ],
    ],
  },
  {
    slug: "marathon-pace-calculator",
    id: "marathon",
    strategyTip: "Start 5 to 10 seconds per mile slower than goal pace for the first 3 to 5 miles, run even splits to halfway, then reassess at 20 miles. Most marathon blowups come from a first half that was too fast, so protect the second half.",
    name: "Marathon",
    meters: 42195,
    title: "Marathon Pace Calculator & Marathon Training Pace Chart | DPACER",
    description:
      "Free marathon pace calculator. Enter your goal time to get your pace per mile and per km, a marathon pace chart for 3:00 to 6:00, and long run and training paces.",
    h1: "Marathon pace calculator and training paces",
    intro:
      "Enter your marathon goal time to get the pace you need per mile and per kilometer, then use the training paces below for your long runs, marathon-pace workouts and easy days.",
    goals: [9000, 9900, 10800, 11700, 12600, 13500, 14400, 15300, 16200, 17100, 18000, 19800, 21600],
    defaultGoal: 14400,
    training: [
      ["Easy / recovery run", 1.12, 1.27, "Conversational. Builds aerobic base without breaking you down."],
      ["Long run", 1.08, 1.25, "Slower than race pace for most of the run; the backbone of marathon training."],
      ["Marathon pace segments", 1.0, 1.0, "Blocks inside long runs to rehearse goal pace and fueling."],
      ["Tempo / threshold run", 0.93, 0.97, "Comfortably hard, faster than marathon pace, usually 20 to 40 minutes."],
    ],
    faq: [
      [
        "What pace do I need for a 4 hour marathon?",
        "A 4:00:00 marathon is 9:09 per mile, or 5:41 per kilometer.",
      ],
      [
        "How do I train for a marathon?",
        "Most marathon plans run 16 to 20 weeks with four to six runs a week: easy runs, a quality workout such as tempo or marathon-pace running, and a weekly long run that builds to 18 to 22 miles before a three-week taper.",
      ],
      [
        "Should I run even splits in a marathon?",
        "Even or slightly negative splits are the safest strategy. Holding back through the first half and running the second half the same or slightly faster usually beats starting fast and slowing late.",
      ],
    ],
  },
];

const durationWords = (seconds) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return [h ? `${h} hr` : "", m ? `${m} min` : "", s ? `${s} sec` : ""].filter(Boolean).join(" ");
};

const TOKENS_LIGHT = "--bg:#f8fafc;--paper:#ffffff;--tint:#e9f0f7;--ink:#031e4d;--muted:#4b6478;--line:#d9e3eb;--line-ui:#728698;--orange:#f75f20;--on-orange:#031e4d;--focus:#031e4d;";
const TOKENS_DARK = "--bg:#031e4d;--paper:#07275c;--tint:#0d3169;--ink:#eef3f7;--muted:#a5bbcd;--line:#1d4079;--line-ui:#7393bd;--orange:#f75f20;--on-orange:#031e4d;--focus:#ffb48c;";

/** One line look (DPA-9): the planner's tokens, Archivo type, borders and buttons. The pages cannot import the app's CSS. */
const css = () => `
@font-face{font-family:"Archivo Variable";font-style:normal;font-display:swap;font-weight:100 900;font-stretch:62% 125%;src:url(${FONT_URL}) format("woff2-variations");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
:root{--display:"Archivo Variable","Archivo",system-ui,sans-serif;--text:"Archivo Variable","Archivo",system-ui,-apple-system,"Segoe UI",sans-serif;--wide:125%;${TOKENS_LIGHT}color-scheme:light}
html[data-theme=dark]{${TOKENS_DARK}color-scheme:dark}
@media (prefers-color-scheme:dark){html:not([data-theme]){${TOKENS_DARK}color-scheme:dark}}
*{box-sizing:border-box}
body{margin:0;min-width:320px;font:400 1rem/1.5 var(--text);color:var(--ink);background:var(--bg);-webkit-font-smoothing:antialiased}
:focus-visible{outline:3px solid var(--focus);outline-offset:2px;border-radius:4px}
.wrap{max-width:1240px;margin:0 auto;padding:0 20px 56px;min-height:100vh}
main,footer{max-width:760px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 0 8px}
.logo-link{display:inline-flex;align-items:center;min-height:44px;width:180px;max-width:50%;line-height:0}
.logo{display:block;width:100%;aspect-ratio:180/51;background:url(${LOGOS.light}) center/contain no-repeat;-webkit-print-color-adjust:exact;print-color-adjust:exact}
nav.top{display:flex;align-items:center;gap:4px}
nav.top a{display:inline-flex;align-items:center;min-height:44px;padding:0 10px;white-space:nowrap;color:var(--ink);font-weight:600;font-size:.9375rem;text-decoration:underline;text-decoration-color:var(--line-ui);text-underline-offset:.2em}
nav.top a:hover{text-decoration-color:var(--ink)}
.theme-button{display:inline-grid;place-items:center;width:44px;height:44px;border:0;border-radius:10px;background:transparent;color:var(--ink);cursor:pointer}
.theme-button:hover{background:var(--tint)}
.theme-button svg{width:22px;height:22px}
.theme-button .sun{display:none}
@media (max-width:520px){.logo-link{width:132px}nav.top a{display:none}}
main{padding-top:24px}
h1{font:600 clamp(2rem,1.3rem + 2.8vw,3rem)/1.15 var(--display);font-stretch:var(--wide);letter-spacing:-.02em;margin:0 0 14px;overflow-wrap:anywhere}
h2{font:700 1.25rem/1.2 var(--display);font-stretch:112%;letter-spacing:-.01em;margin:40px 0 10px}
p{margin:0 0 14px}
a{color:var(--ink);text-underline-offset:.18em}
.card{margin:16px 0;overflow-x:auto}
section.card{background:var(--paper);border:1.5px solid var(--line-ui);border-radius:12px;padding:18px;overflow:visible}
.fields{display:flex;gap:10px;flex-wrap:wrap;align-items:end}
label{display:block;font-size:.8125rem;font-weight:600;color:var(--muted);margin-bottom:4px}
input{width:88px;min-height:44px;padding:0 10px;border:1.5px solid var(--line-ui);border-radius:10px;background:var(--bg);font:inherit;font-size:1.125rem;font-variant-numeric:tabular-nums;color:var(--ink)}
.result{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:16px}
.result div{background:var(--tint);border-left:4px solid var(--orange);border-radius:4px;padding:12px 14px;color:var(--ink);min-width:0}
.result span{display:block;font-size:.9375rem;font-weight:600;color:var(--muted)}
.result strong{display:block;font:700 1.5625rem/1.1 var(--display);font-stretch:var(--wide);font-variant-numeric:tabular-nums;letter-spacing:-.01em}
table{width:100%;border-collapse:collapse;font-size:1rem;border-top:2px solid var(--ink);font-variant-numeric:tabular-nums}
th,td{padding:9px 6px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line)}
th{font-size:.8125rem;font-weight:600;color:var(--muted)}
td:first-child{font-weight:600}
@media (max-width:520px){table{font-size:.9375rem}th,td{padding:9px 4px}}
.cta{display:inline-flex;align-items:center;justify-content:center;min-height:44px;margin-top:6px;padding:8px 18px;border:1.5px solid var(--orange);border-radius:10px;background:var(--orange);color:var(--on-orange);font-weight:600;font-size:.9375rem;text-decoration:none}
.cta:hover{background:#ff7438}
details{border-bottom:1px solid var(--line);padding:12px 0}
summary{font-weight:600;cursor:pointer;min-height:24px}
details p{margin:8px 0 0}
.links{display:flex;flex-wrap:wrap;gap:10px}
.links a{display:inline-flex;align-items:center;min-height:44px;padding:0 14px;border:1.5px solid var(--line-ui);border-radius:10px;color:var(--ink);font-weight:600;font-size:.9375rem;text-decoration:none}
.links a:hover{background:var(--tint)}
footer{margin-top:40px;padding-top:12px;border-top:1px solid var(--line);font-size:.9375rem;color:var(--muted)}
footer a{display:inline-flex;align-items:center;min-height:44px;padding:0 6px;color:var(--ink)}
html[data-theme=dark] .logo{background-image:url(${LOGOS.dark})}
@media (prefers-color-scheme:dark){html:not([data-theme]) .logo{background-image:url(${LOGOS.dark})}}
html[data-theme=dark] .theme-button .moon{display:none}
html[data-theme=dark] .theme-button .sun{display:block}
`;

function plannerLink(page, seconds) {
  // An empty s= opens the planner with no pacing picked, so the runner picks one (DPA-10).
  const params = new URLSearchParams({ d: page.id, u: "mi", m: "generated", g: "finish", t: String(seconds), s: "" });
  return `${SITE}${BASE}?${params.toString()}`;
}

export function renderPage(page) {
  const url = `${SITE}/${page.slug}/`;
  const miles = page.meters / MILE;
  const km = page.meters / 1000;
  const nm = page.id === "half" || page.id === "marathon" ? page.name.toLowerCase() : page.name;
  const goal = page.defaultGoal;
  const pacePerMile = goal / miles;
  const pacePerKm = goal / km;

  const rows = page.goals
    .map((seconds) => {
      const mile = seconds / miles;
      const kilo = seconds / km;
      return `<tr><td class="num">${fmt(seconds)}</td><td class="num">${fmt(mile)} /mi</td><td class="num">${fmt(kilo)} /km</td></tr>`;
    })
    .join("");

  const trainingRows = page.training
    .map(([name, low, high, note]) => {
      const lo = pacePerMile * low;
      const hi = pacePerMile * high;
      const range = low === high ? fmt(lo) : paceRange(lo, hi);
      return `<tr><td>${esc(name)}</td><td class="num">${range} /mi</td><td>${esc(note)}</td></tr>`;
    })
    .join("");

  const faqHtml = page.faq
    .map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`)
    .join("");

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "WebApplication",
      name: `DPACER ${page.name} pace calculator`,
      ...(isLive() ? { url } : {}),
      applicationCategory: "SportsApplication",
      operatingSystem: "Any",
      description: page.description,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    },
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: page.faq.map(([q, a]) => ({
        "@type": "Question",
        name: q,
        acceptedAnswer: { "@type": "Answer", text: a },
      })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "DPACER", item: `${SITE}${BASE}` },
        { "@type": "ListItem", position: 2, name: `${page.name} pace calculator`, item: `${SITE}${BASE}${page.slug}/` },
      ],
    },
  ]
    .map((data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`)
    .join("\n");

  const otherLinks = PAGES.filter((p) => p.slug !== page.slug)
    .map((p) => `<a href="${BASE}${p.slug}/">${esc(p.name)} pace calculator</a>`)
    .join("");

  const g = {
    h: Math.floor(goal / 3600),
    m: Math.floor((goal % 3600) / 60),
    s: goal % 60,
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(page.title)}</title>
<meta name="description" content="${esc(page.description)}" />
${ownUrlTags(url).canonical}<meta property="og:type" content="website" />
<meta property="og:site_name" content="DPACER" />
<meta property="og:title" content="${esc(page.title)}" />
<meta property="og:description" content="${esc(page.description)}" />
${ownUrlTags(url).og}<meta property="og:image" content="${SITE}/og-image-v2.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="${SITE}/og-image-v2.png" />
<link rel="icon" href="${BASE}favicon.ico" sizes="48x48" />
<link rel="icon" type="image/png" sizes="192x192" href="${BASE}icon-192.png" />
<link rel="apple-touch-icon" href="${BASE}apple-touch-icon.png" />
<script src="${BASE}seo-theme.js"></script>
<link rel="preload" href="${FONT_URL}" as="font" type="font/woff2" crossorigin>
<style>${css()}</style>
${jsonLd}
</head>
<body>
<div class="wrap">
${headerHtml()}
<main>
<h1>${esc(page.h1)}</h1>
<p>${esc(page.intro)}</p>

<section class="card" aria-label="${esc(page.name)} pace calculator" id="calc" data-meters="${page.meters}" data-link="${SITE}${BASE}?d=${page.id}&amp;u=mi&amp;m=generated&amp;g=finish&amp;s=&amp;t=">
<div class="fields">
<div><label for="h">Hours</label><input id="h" type="number" inputmode="numeric" min="0" max="23" value="${g.h}" /></div>
<div><label for="m">Minutes</label><input id="m" type="number" inputmode="numeric" min="0" max="59" value="${g.m}" /></div>
<div><label for="s">Seconds</label><input id="s" type="number" inputmode="numeric" min="0" max="59" value="${g.s}" /></div>
</div>
<div class="result" aria-live="polite">
<div><span>Pace per mile</span><strong id="pmi">${fmt(pacePerMile)}</strong></div>
<div><span>Pace per km</span><strong id="pkm">${fmt(pacePerKm)}</strong></div>
</div>
<p style="margin-top:16px"><a class="cta" id="plan" href="${plannerLink(page, goal)}">Build a mile-by-mile ${esc(nm)} race plan</a></p>
</section>

<h2>${esc(page.name)} pace chart</h2>
<p>Pace needed to run a ${esc(nm)} in each finish time (${miles.toFixed(2)} miles, ${km.toFixed(2)} km).</p>
<div class="card"><table>
<thead><tr><th>Finish time</th><th>Pace per mile</th><th>Pace per km</th></tr></thead>
<tbody>${rows}</tbody>
</table></div>

<h2>${esc(page.name)} training paces for a ${fmt(goal)} goal</h2>
<p>Training paces are set relative to your goal race pace of ${fmt(pacePerMile)} per mile (${durationWords(goal)} finish). Treat them as a guide and adjust for heat, hills and how you feel.</p>
<div class="card"><table>
<thead><tr><th>Run type</th><th>Pace</th><th>Purpose</th></tr></thead>
<tbody>${trainingRows}</tbody>
</table></div>

<h2>${esc(page.name)} race strategy and pacing plan</h2>
<p>${esc(page.strategyTip)}</p>
<div class="card"><table>
<thead><tr><th>Strategy</th><th>How it works</th><th>Best for</th></tr></thead>
<tbody>
<tr><td>Even pace</td><td>Hold one steady effort from start to finish.</td><td>Most runners, and the safest choice on a flat course.</td></tr>
<tr><td>Negative split</td><td>Run the second half faster than the first.</td><td>Experienced runners, and the ${esc(nm)} when you tend to fade.</td></tr>
<tr><td>Positive split</td><td>Start a little faster and ease off later.</td><td>Hot or hilly courses where early time in the bank helps.</td></tr>
<tr><td>Progression</td><td>Increase pace in stages through the race.</td><td>Runners who warm up slowly and finish strong.</td></tr>
</tbody></table></div>
<p>For a ${fmt(goal)} ${esc(nm)}, an even plan is ${fmt(pacePerMile)} per mile. A negative split could be ${fmt(pacePerMile + 5)} per mile for the first half and ${fmt(pacePerMile - 5)} for the second.</p>

<h2>Plan your ${esc(nm)} pacing strategy</h2>
<p>A single average pace is only the start. DPACER builds a mile-by-mile or kilometer-by-kilometer plan from your goal time using any of these strategies, and lets you download or send the plan to your Garmin watch.</p>
<p><a class="cta" href="${SITE}${BASE}">Open the DPACER race planner</a></p>

<h2>Frequently asked questions</h2>
${faqHtml}

${goalLinks(page)}
<h2>More pace calculators</h2>
<div class="links">${otherLinks}</div>
</main>
<footer><a href="${BASE}">DPACER</a> · <a href="${BASE}privacy">Privacy</a> · <a href="${BASE}terms">Terms</a></footer>
</div>
<script src="${BASE}seo-calc.js" defer></script>
</body>
</html>
`;
}

export const calcScript = `(function(){
var c=document.getElementById("calc");if(!c)return;
var meters=+c.dataset.meters,link=c.dataset.link;
var h=document.getElementById("h"),m=document.getElementById("m"),s=document.getElementById("s");
function f(t){t=Math.round(t);var a=Math.floor(t/3600),b=Math.floor(t%3600/60),d=t%60;
return (a?a+":"+(b<10?"0":"")+b:b)+":"+(d<10?"0":"")+d}
function go(){var t=(+h.value||0)*3600+(+m.value||0)*60+(+s.value||0);
if(t<=0)return;
document.getElementById("pmi").textContent=f(t/(meters/1609.344));
document.getElementById("pkm").textContent=f(t/(meters/1000));
document.getElementById("plan").href=link+t}
[h,m,s].forEach(function(e){e.addEventListener("input",go)})})();
`;

// ---- Goal-time pages: one page per popular finish time ------------------------------

/** [distance id, slug, spoken label, goal in seconds] */
const GOAL_LIST = [
  ["marathon", "3-hour-marathon-pace", "3 hour", 10800],
  ["marathon", "3-30-marathon-pace", "3:30", 12600],
  ["marathon", "4-hour-marathon-pace", "4 hour", 14400],
  ["marathon", "4-30-marathon-pace", "4:30", 16200],
  ["marathon", "5-hour-marathon-pace", "5 hour", 18000],
  ["half", "1-30-half-marathon-pace", "1:30", 5400],
  ["half", "1-45-half-marathon-pace", "1:45", 6300],
  ["half", "2-hour-half-marathon-pace", "2 hour", 7200],
  ["10k", "40-minute-10k-pace", "40 minute", 2400],
  ["10k", "45-minute-10k-pace", "45 minute", 2700],
  ["10k", "50-minute-10k-pace", "50 minute", 3000],
  ["10k", "60-minute-10k-pace", "1 hour", 3600],
  ["5k", "20-minute-5k-pace", "20 minute", 1200],
  ["5k", "25-minute-5k-pace", "25 minute", 1500],
  ["5k", "30-minute-5k-pace", "30 minute", 1800],
];

export const GOAL_PAGES = GOAL_LIST.map(([distance, slug, label, seconds]) => {
  const race = PAGES.find((p) => p.id === distance);
  const lowerName = distance === "half" || distance === "marathon" ? race.name.toLowerCase() : race.name;
  return { slug, label, seconds, race, raceName: lowerName, goalName: `${label} ${lowerName}` };
});

function goalLinks(page) {
  const goals = GOAL_PAGES.filter((g) => g.race.id === page.id);
  if (!goals.length) return "";
  const links = goals.map((g) => `<a href="${BASE}${g.slug}/">${esc(g.goalName)} pace</a>`).join("");
  return `<h2>Popular ${esc(page.name)} goal times</h2>\n<div class="links">${links}</div>`;
}

export function renderGoalPage(goal) {
  const { race, seconds, goalName, raceName } = goal;
  const url = `${SITE}/${goal.slug}/`;
  const miles = race.meters / MILE;
  const km = race.meters / 1000;
  const perMile = seconds / miles;
  const perKm = seconds / km;
  const mph = 3600 / perMile;
  const kmh = 3600 / perKm;
  const finish = fmt(seconds);
  const title = `${goalName} pace: ${fmt(perMile)} per mile (${fmt(perKm)} per km) | DPACER`
    .replace(/^./, (c) => c.toUpperCase());
  const description = `To run a ${goalName} (${finish}) you need ${fmt(perMile)} per mile or ${fmt(perKm)} per km. See mile and km splits, training paces and a race strategy.`;
  const h1 = `${goalName} pace`.replace(/^./, (c) => c.toUpperCase());

  const mileRows = [];
  for (let m = 1; m <= Math.floor(miles); m++) {
    mileRows.push(`<tr><td class="num">Mile ${m}</td><td class="num">${fmt(perMile * m)}</td></tr>`);
  }
  mileRows.push(`<tr><td class="num">Finish (${miles.toFixed(2)} mi)</td><td class="num">${finish}</td></tr>`);
  const kmStep = km > 12 ? 5 : 1;
  const kmRows = [];
  for (let k = kmStep; k < km; k += kmStep) {
    kmRows.push(`<tr><td class="num">${k} km</td><td class="num">${fmt(perKm * k)}</td></tr>`);
  }
  kmRows.push(`<tr><td class="num">Finish (${km.toFixed(2)} km)</td><td class="num">${finish}</td></tr>`);

  const trainingRows = race.training
    .map(([name, low, high, note]) => {
      const range = low === high ? fmt(perMile * low) : paceRange(perMile * low, perMile * high);
      return `<tr><td>${esc(name)}</td><td class="num">${range} /mi</td><td>${esc(note)}</td></tr>`;
    })
    .join("");

  const faq = [
    [`What pace do I need for a ${goalName}?`, `A ${goalName} (${finish}) is ${fmt(perMile)} per mile, or ${fmt(perKm)} per kilometer.`],
    [`How fast is ${goalName} pace in mph or km/h?`, `${fmt(perMile)} per mile is ${mph.toFixed(2)} mph, or ${kmh.toFixed(2)} km/h.`],
    [`Should I run even splits for a ${goalName}?`, `Even or slightly negative splits are the safest. Starting at ${fmt(perMile + 5)} per mile and finishing at ${fmt(perMile - 5)} per mile gets you to the same finish time with less risk of fading.`],
  ];
  const faqHtml = faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("");

  const jsonLd = [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "DPACER", item: `${SITE}${BASE}` },
        { "@type": "ListItem", position: 2, name: `${race.name} pace calculator`, item: `${SITE}${BASE}${race.slug}/` },
        { "@type": "ListItem", position: 3, name: `${goalName} pace`, item: `${SITE}${BASE}${goal.slug}/` },
      ],
    },
  ]
    .map((data) => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`)
    .join("\n");

  const siblings = GOAL_PAGES.filter((g) => g.race.id === race.id && g.slug !== goal.slug)
    .map((g) => `<a href="${BASE}${g.slug}/">${esc(g.goalName)} pace</a>`)
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
${ownUrlTags(url).canonical}<meta property="og:type" content="website" />
<meta property="og:site_name" content="DPACER" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
${ownUrlTags(url).og}<meta property="og:image" content="${SITE}/og-image-v2.png" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:image" content="${SITE}/og-image-v2.png" />
<link rel="icon" href="${BASE}favicon.ico" sizes="48x48" />
<link rel="icon" type="image/png" sizes="192x192" href="${BASE}icon-192.png" />
<link rel="apple-touch-icon" href="${BASE}apple-touch-icon.png" />
<script src="${BASE}seo-theme.js"></script>
<link rel="preload" href="${FONT_URL}" as="font" type="font/woff2" crossorigin>
<style>${css()}</style>
${jsonLd}
</head>
<body>
<div class="wrap">
${headerHtml()}
<main>
<h1>${esc(h1)}</h1>
<p>To run a ${esc(raceName)} in ${finish}, hold ${fmt(perMile)} per mile (${fmt(perKm)} per kilometer) from start to finish. That is ${mph.toFixed(2)} mph, or ${kmh.toFixed(2)} km/h.</p>
<section class="card">
<div class="result">
<div><span>Pace per mile</span><strong>${fmt(perMile)}</strong></div>
<div><span>Pace per km</span><strong>${fmt(perKm)}</strong></div>
</div>
<p style="margin-top:16px"><a class="cta" href="${plannerLink(race, seconds)}">Build a mile-by-mile ${esc(goalName)} race plan</a></p>
</section>

<h2>${esc(goalName)} mile splits</h2>
<p>Elapsed time at each mile when you run an even ${fmt(perMile)} per mile.</p>
<div class="card"><table><thead><tr><th>Mile</th><th>Elapsed time</th></tr></thead><tbody>${mileRows.join("")}</tbody></table></div>

<h2>${esc(goalName)} kilometer splits</h2>
<div class="card"><table><thead><tr><th>Distance</th><th>Elapsed time</th></tr></thead><tbody>${kmRows.join("")}</tbody></table></div>

<h2>Training paces for a ${esc(goalName)}</h2>
<p>Paces are set relative to your goal pace of ${fmt(perMile)} per mile. Treat them as a guide and adjust for heat, hills and how you feel.</p>
<div class="card"><table><thead><tr><th>Run type</th><th>Pace</th><th>Purpose</th></tr></thead><tbody>${trainingRows}</tbody></table></div>

<h2>Race strategy</h2>
<p>${esc(race.strategyTip)}</p>
<p>An even plan is ${fmt(perMile)} per mile. A negative split could be ${fmt(perMile + 5)} per mile for the first half and ${fmt(perMile - 5)} for the second. DPACER can build the full plan, with even, negative, positive or progression pacing, and send it to your Garmin watch.</p>
<p><a class="cta" href="${plannerLink(race, seconds)}">Open the DPACER race planner</a></p>

<h2>Frequently asked questions</h2>
${faqHtml}

<h2>More ${esc(race.name)} goal times</h2>
<div class="links"><a href="${BASE}${race.slug}/">${esc(race.name)} pace calculator</a>${siblings}</div>
</main>
<footer><a href="${BASE}">DPACER</a> · <a href="${BASE}privacy">Privacy</a> · <a href="${BASE}terms">Terms</a></footer>
</div>
</body>
</html>
`;
}

export const themeScript = `(function(){var K="dpacer:theme",d=document.documentElement,mq=window.matchMedia("(prefers-color-scheme: dark)");
function stored(){try{var s=localStorage.getItem(K);return s==="light"||s==="dark"?s:null}catch(e){return null}}
function apply(){var t=stored()||(mq.matches?"dark":"light");d.setAttribute("data-theme",t);d.style.colorScheme=t;
var b=document.getElementById("theme");if(b)b.setAttribute("aria-label","Switch to "+(t==="dark"?"light":"dark")+" mode")}
apply();if(mq.addEventListener)mq.addEventListener("change",apply);
document.addEventListener("DOMContentLoaded",function(){var b=document.getElementById("theme");apply();
if(b)b.addEventListener("click",function(){var n=d.getAttribute("data-theme")==="dark"?"light":"dark";try{localStorage.setItem(K,n)}catch(e){}apply()})})})();
`;

export function renderSitemap() {
  const today = new Date().toISOString().slice(0, 10);
  const urls = ["/", ...PAGES.map((p) => `/${p.slug}/`), ...GOAL_PAGES.map((g) => `/${g.slug}/`), "/recap/"];
  const body = urls
    .map((u) => `  <url><loc>${SITE}${u}</loc><lastmod>${today}</lastmod></url>`)
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

export function renderRobots() {
  return `User-agent: *\nAllow: /\nDisallow: /beta/\nDisallow: /api/\n\nSitemap: ${SITE}/sitemap.xml\n`;
}
