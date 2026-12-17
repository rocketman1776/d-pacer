/**
 * Page titles in one place. The built HTML (index.html and the copies vite.config.ts writes for
 * privacy, terms, 403 and 404) and the client-side `document.title` both read from here, so they cannot drift.
 * pageTitles.test.ts checks index.html and recap/index.html still carry their titles.
 */
export const PAGE_TITLES = {
  home: "Race Pace Calculator: 5K to Marathon Split Planner | DPACER",
  privacy: "Privacy Policy | DPACER",
  terms: "Terms of Use | DPACER",
  "403": "Access denied | DPACER",
  "404": "Page not found | DPACER",
  recap: "Garmin Year in Review: Your Runs, Rides and More | DPACER",
} as const;

export type PageTitleKey = keyof typeof PAGE_TITLES;

/** The beta copy keeps the same title with "Beta" marked in the brand. */
export function pageTitle(page: PageTitleKey, beta: boolean) {
  const title = PAGE_TITLES[page];
  return beta ? title.replace(/DPACER$/, "DPACER Beta") : title;
}
