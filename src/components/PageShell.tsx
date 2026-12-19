import { useEffect, type ReactNode } from "react";
import dpacerLogo from "../assets/dpacer-logo.webp";
import dpacerLogoDark from "../assets/dpacer-logo-dark.webp";
import Footer from "../planner/Footer";
import "../planner/planner.css";
import "../styles/pages.css";
import { pageTitle, type PageTitleKey } from "../lib/pageTitles";
import { isBeta } from "../lib/channel";
import useTheme from "../lib/useTheme";
import ThemeToggle from "./ThemeToggle";

/** The One line chrome (header with logo and theme toggle, footer) around the privacy, terms and error pages. */
export default function PageShell({ page, children }: { page: PageTitleKey; children: ReactNode }) {
  const { isDark, toggle } = useTheme();

  useEffect(() => {
    document.title = pageTitle(page, isBeta);
  }, [page]);

  return (
    <div className="ol page">
      <header className="top">
        <a className="logo" href={import.meta.env.BASE_URL}>
          <img alt="DPACER home" className="logo-img" height={51} src={isDark ? dpacerLogoDark : dpacerLogo} width={180} />
        </a>
        <div className="top-actions">
          <ThemeToggle isDark={isDark} onToggle={toggle} />
        </div>
      </header>
      <main className="page-main" id="main">
        {children}
      </main>
      <Footer />
    </div>
  );
}
