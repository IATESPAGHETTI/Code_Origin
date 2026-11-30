import { Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Sidebar from "../components/Sidebar.jsx";
import BackgroundBlobs from "../components/BackgroundBlobs.jsx";
import { pageVariants, pageTransition } from "../lib/motion.js";

export default function AppLayout() {
  const location = useLocation();
  const reduced = useReducedMotion();
  const variants = pageVariants(reduced);

  return (
    <div className="min-h-screen flex bg-canvas relative">
      <BackgroundBlobs />
      <Sidebar />
      <main className="flex-1 min-w-0 relative z-10 px-10 py-8 max-w-[1920px] mx-auto w-full">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={variants.initial}
            animate={variants.animate}
            exit={variants.exit}
            transition={pageTransition}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>
    </div>
  );
}
