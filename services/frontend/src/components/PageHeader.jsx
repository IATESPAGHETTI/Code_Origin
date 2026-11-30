import { motion, useReducedMotion } from "framer-motion";
import { fadeIn } from "../lib/motion.js";

export default function PageHeader({ title, description, actions }) {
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
        {description && <p className="text-sm text-gray-500 mt-1">{description}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </motion.div>
  );
}
