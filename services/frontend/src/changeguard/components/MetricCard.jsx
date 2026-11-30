import { motion } from "framer-motion";
import { hoverLift } from "../../lib/motion.js";

export default function MetricCard({ label, value, hint, icon: Icon, accent = false }) {
  return (
    <motion.div
      {...hoverLift}
      className={`glass rounded-2xl p-4 ${accent ? "glass-lime" : ""}`}
    >
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[11px] uppercase tracking-wide text-muted">{label}</span>
        {Icon && <Icon size={15} className="text-muted" />}
      </div>
      <div className="text-2xl font-semibold text-ink">{value}</div>
      {hint && <div className="text-xs text-muted mt-1">{hint}</div>}
    </motion.div>
  );
}
