import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAGE_TITLES, pageTitle } from "./pageTitles";

describe("pageTitle", () => {
  it("marks the beta copy", () => {
    expect(pageTitle("privacy", false)).toBe("Privacy Policy | DPACER");
    expect(pageTitle("privacy", true)).toBe("Privacy Policy | DPACER Beta");
    expect(pageTitle("home", true)).toBe("Race Pace Calculator: 5K to Marathon Split Planner | DPACER Beta");
  });

  it("matches the title in index.html", () => {
    const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
    expect(html).toContain(`<title>${PAGE_TITLES.home}</title>`);
  });

  it("matches the title in recap/index.html", () => {
    const html = readFileSync(new URL("../../recap/index.html", import.meta.url), "utf8");
    expect(html).toContain(`<title>${PAGE_TITLES.recap}</title>`);
  });
});
