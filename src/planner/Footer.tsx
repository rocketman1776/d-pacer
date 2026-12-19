import { isBeta } from "../lib/channel";

/** Page footer: the quick-pace calculator links (not on beta), then Yearly recap, Privacy and Terms. */
export default function Footer() {
  const base = import.meta.env.BASE_URL;
  return (
    <footer className="foot" id="footer">
      {!isBeta && (
        <p className="quick">
          Need a quick pace? Try the <a href="/5k-pace-calculator/">5K</a>, <a href="/10k-pace-calculator/">10K</a>,{" "}
          <a href="/half-marathon-pace-calculator/">half</a> or <a href="/marathon-pace-calculator/">marathon</a>{" "}
          calculators.
        </p>
      )}
      <nav aria-label="Footer">
        <a href={`${base}recap/`}>Yearly recap</a>
        <a href={`${base}privacy/`}>Privacy</a>
        <a href={`${base}terms/`}>Terms</a>
      </nav>
    </footer>
  );
}
