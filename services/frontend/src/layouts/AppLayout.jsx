import { Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Sidebar from "../components/Sidebar.jsx";
import TopBar from "../components/TopBar.jsx";
import BackgroundBlobs from "../components/BackgroundBlobs.jsx";
import { pageVariants, pageTransition } from "../lib/motion.js";

export default function AppLayout() {
  const location = useLocation();
  const reduced = useReducedMotion();
  const variants = pageVariants(reduced);

  return (
    <div className="h-screen overflow-hidden flex bg-canvas relative isolate">
      <BackgroundBlobs />
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        <TopBar />
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-6 min-h-0">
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
    </div>
  );
}
