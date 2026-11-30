export default function SourceCitation({ file, lineRange, score }) {
  return (
    <div className="flex items-center justify-between px-3 py-2 rounded-lg glass-solidish text-xs">
      <span className="mono text-ink">
        {file}
        {lineRange ? <span className="text-muted">:{lineRange}</span> : null}
      </span>
      {typeof score === "number" && (
        <span className="text-muted">{(score * 100).toFixed(0)}% match</span>
      )}
    </div>
  );
}
