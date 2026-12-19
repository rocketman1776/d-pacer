/** Page footer: the quick-pace calculator links (on beta too), then Yearly recap, Privacy and Terms. */
export default function Footer() {
  const base = import.meta.env.BASE_URL;
  return (
    <footer className="foot" id="footer">
      {/* Root-relative on purpose: the race pages are built for the live root only, and beta (/beta/) is
          served from the same host (dpacer.app), so these reach the live pages from either channel. */}
      <p className="quick">
        Need a quick pace? Try the <a href="/5k-pace-calculator/">5K</a>, <a href="/10k-pace-calculator/">10K</a>,{" "}
        <a href="/half-marathon-pace-calculator/">half</a> or <a href="/marathon-pace-calculator/">marathon</a>{" "}
        calculators.
      </p>
      <nav aria-label="Footer">
        <a href={`${base}recap/`}>Yearly recap</a>
        <a href={`${base}privacy/`}>Privacy</a>
        <a href={`${base}terms/`}>Terms</a>
      </nav>
    </footer>
  );
}
