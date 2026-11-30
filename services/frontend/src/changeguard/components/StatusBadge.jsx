const RISK_STYLES = {
  LOW: "bg-low/15 text-low border-low/30",
  MEDIUM: "bg-medium/15 text-medium border-medium/30",
  HIGH: "bg-high/15 text-high border-high/30",
  CRITICAL: "bg-critical/15 text-critical border-critical/30",
};

const GENERIC_STYLES = {
  success: "bg-low/15 text-low border-low/30",
  passed: "bg-low/15 text-low border-low/30",
  failed: "bg-critical/15 text-critical border-critical/30",
  pending: "bg-muted/15 text-muted border-muted/30",
  running: "bg-ink/10 text-ink border-ink/20",
};

export default function StatusBadge({ value, kind = "risk" }) {
  const styles = kind === "risk" ? RISK_STYLES : GENERIC_STYLES;
  const cls = styles[value] || "bg-muted/15 text-muted border-muted/30";
  return (
    <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-xs font-medium ${cls}`}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" />
      {value}
    </span>
  );
}
