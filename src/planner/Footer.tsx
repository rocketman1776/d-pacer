/** Page footer: the quick-pace calculator links (beta links its own copies), then Yearly recap, Privacy and Terms. */
export default function Footer() {
  const base = import.meta.env.BASE_URL;
  return (
    <footer className="foot" id="footer">
      {/* Under the base URL: live links its race pages, beta its own noindexed copies at /beta/…. */}
      <p className="quick">
        Need a quick pace? Try the <a href={`${base}5k-pace-calculator/`}>5K</a>, <a href={`${base}10k-pace-calculator/`}>10K</a>,{" "}
        <a href={`${base}half-marathon-pace-calculator/`}>half</a> or <a href={`${base}marathon-pace-calculator/`}>marathon</a>{" "}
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
