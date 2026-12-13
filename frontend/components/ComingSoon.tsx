export default function ComingSoon({ title }: { title: string }) {
  return (
    <div>
      <div className="breadcrumb">Route 53 &gt; {title}</div>
      <div className="panel empty">
        <h1>{title}</h1>
        <p>Coming soon</p>
        <span className="muted">This section of the console is not available yet.</span>
      </div>
    </div>
  );
}
