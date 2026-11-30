import { motion, useReducedMotion } from "framer-motion";
import { fadeIn } from "../../lib/motion.js";

export default function PageHeader({ title, subtitle, actions }) {
  const reduced = useReducedMotion();
  const anim = fadeIn(reduced);
  return (
    <motion.div
      initial={anim.initial}
      animate={anim.animate}
      className="flex items-start justify-between mb-6 gap-4"
    >
      <div>
        <h1 className="text-2xl font-semibold text-ink tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted mt-1">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </motion.div>
  );
}
