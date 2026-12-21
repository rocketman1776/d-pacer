import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

async function renderFooter(beta: boolean) {
  vi.resetModules();
  vi.stubEnv("BASE_URL", beta ? "/beta/" : "/");
  vi.doMock("../lib/channel", () => ({ isBeta: beta, storageKey: (name: string) => name }));
  const { default: Footer } = await import("./Footer");
  return renderToStaticMarkup(<Footer />);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.doUnmock("../lib/channel");
  vi.resetModules();
});

describe("Footer", () => {
  it("links the recap, privacy and terms pages under the base URL", async () => {
    const html = await renderFooter(false);
    expect(html).toMatch(/^<footer class="foot" id="footer">/);
    const base = "/";
    expect(html).toContain(
      `<nav aria-label="Footer"><a href="${base}recap/">Yearly recap</a><a href="${base}privacy/">Privacy</a><a href="${base}terms/">Terms</a></nav>`,
    );
  });

  it("shows the quick-pace calculators in production", async () => {
    const html = await renderFooter(false);
    expect(html).toContain('<p class="quick">');
    for (const href of ["/5k-pace-calculator/", "/10k-pace-calculator/", "/half-marathon-pace-calculator/", "/marathon-pace-calculator/"]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html.replace(/<[^>]+>/g, "")).toContain("Need a quick pace? Try the 5K, 10K, half or marathon calculators.");
  });

  it("links beta's own race page copies on beta", async () => {
    const html = await renderFooter(true);
    expect(html).toContain('<p class="quick">');
    for (const slug of ["5k-pace-calculator", "10k-pace-calculator", "half-marathon-pace-calculator", "marathon-pace-calculator"]) {
      expect(html).toContain(`href="/beta/${slug}/"`);
      expect(html).not.toContain(`href="/${slug}/"`);
    }
    expect(html).toContain('<a href="/beta/recap/">Yearly recap</a>');
  });
});
