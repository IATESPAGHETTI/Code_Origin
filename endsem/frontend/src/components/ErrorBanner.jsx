import { motion } from "framer-motion";

export default function ErrorBanner({ error }) {
  if (!error) return null;
  return (
    <motion.div
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass rounded-2xl border-critical/30 bg-critical/10 p-3 text-sm text-critical mb-4"
    >
      {error.message || String(error)}
    </motion.div>
  );
}
