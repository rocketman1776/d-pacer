import PageShell from "./PageShell";

export default function ErrorSplitPage({
  code,
  title,
  detail,
  result,
}: {
  code: string;
  title: string;
  detail: string;
  result: string;
}) {
  const home = import.meta.env.BASE_URL;

  return (
    <PageShell page={code === "403" ? "403" : "404"}>
      <article className="doc missed-page">
        <p className="missed-code">{code}</p>
        <h1>{title}</h1>
        <p>{detail}</p>

        <div aria-hidden="true" className="missed-card">
          <div className="missed-head">
            <span>Mile</span>
            <span>Target pace</span>
            <span>Elapsed</span>
          </div>
          <div className="missed-row dropped">
            <strong>{code}</strong>
            <span>— — —</span>
            <span>{result}</span>
          </div>
        </div>

        <p>
          <a className="btn btn-fill missed-home" href={home}>
            Back to the planner
          </a>
        </p>
      </article>
    </PageShell>
  );
}
