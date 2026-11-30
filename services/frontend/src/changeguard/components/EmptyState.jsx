import { motion } from "framer-motion";
import { Inbox } from "lucide-react";

export default function EmptyState({ icon: Icon = Inbox, title, hint, action }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25 }}
      className="glass rounded-2xl p-10 text-center flex flex-col items-center"
    >
      <div className="w-10 h-10 rounded-full glass-solidish flex items-center justify-center mb-3">
        <Icon size={18} className="text-muted" />
      </div>
      <div className="text-sm font-medium text-ink">{title}</div>
      {hint && <div className="text-xs text-muted mt-1.5 max-w-xs">{hint}</div>}
      {action && <div className="mt-4">{action}</div>}
    </motion.div>
  );
}
