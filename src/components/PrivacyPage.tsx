import PageShell from "./PageShell";

export function isPrivacyPath(pathname = window.location.pathname) {
  return pathname.replace(/\/+$/, "").endsWith("/privacy");
}

export default function PrivacyPage() {
  const home = import.meta.env.BASE_URL;

  return (
    <PageShell page="privacy">
      <article className="doc">
        <h1>Privacy</h1>
        <p className="updated">Last updated December 18, 2026</p>

        <h2>What we keep</h2>
        <p>
          Signing in creates an account with your name, email, and profile photo. Google sends those if you use Google. X sends your name and photo, and your email if you allow it. With email sign-in, we keep what you enter.
        </p>
        <p>
          That account is stored so we can sign you in and show the runs you save. A saved run includes a name, distance, pace, finish time, and strategy.
        </p>
        <p>
          The plan you are working on stays in this browser, so it is still here when you come back. If you share a link, anyone with that link can open the plan.
        </p>

        <h2>Visits</h2>
        <p>
          We count visits with Cloudflare Web Analytics and Google Analytics. A visit includes the page, where it came
          from, the browser and device, and the country. It does not include your name, email, or saved runs.
        </p>

        <h2>What we do not do</h2>
        <p>We do not sell your information or use it for ads.</p>

        <p>
          Questions about this page can go to <a href="mailto:support@dpacer.app">support@dpacer.app</a>.
        </p>
        <p>
          <a href={home}>Back to d-pacer</a>
        </p>
      </article>
    </PageShell>
  );
}
