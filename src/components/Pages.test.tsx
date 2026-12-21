import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("../lib/useTheme", () => ({ default: () => ({ isDark: false, toggle: () => {} }) }));

import ForbiddenPage from "./ForbiddenPage";
import NotFoundPage from "./NotFoundPage";
import PrivacyPage from "./PrivacyPage";
import TermsPage from "./TermsPage";

const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("privacy, terms and error pages", () => {
  it("wrap the content in the One line header and footer", () => {
    for (const Page of [PrivacyPage, TermsPage, NotFoundPage, ForbiddenPage]) {
      const html = renderToStaticMarkup(<Page />);
      expect(html).toContain('<div class="ol page">');
      expect(html).toContain('<header class="top">');
      expect(html).toContain('id="theme-toggle"');
      expect(html).toContain('<footer class="foot" id="footer">');
      expect(html).toContain('<p class="quick">');
    }
  });

  it("keep their text", () => {
    expect(text(renderToStaticMarkup(<PrivacyPage />))).toContain("Last updated December 18, 2026 What we keep Signing in creates an account");
    expect(text(renderToStaticMarkup(<TermsPage />))).toContain("Last updated October 11, 2026 Using d-pacer");
    expect(renderToStaticMarkup(<NotFoundPage />)).toContain("Please return to the starting line.");
  });
});
