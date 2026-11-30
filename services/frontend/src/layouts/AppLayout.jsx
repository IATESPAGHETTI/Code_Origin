import { useEffect, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import Sidebar from "../components/Sidebar.jsx";
import TopBar from "../components/TopBar.jsx";
import BackgroundBlobs from "../components/BackgroundBlobs.jsx";
import RepoSwitcher from "../components/RepoSwitcher.jsx";
import { pageVariants, pageTransition } from "../lib/motion.js";

export default function AppLayout() {
  const location = useLocation();
  const reduced = useReducedMotion();
  const variants = pageVariants(reduced);
  const navigate = useNavigate();
  const [version, setVersion] = useState(0); // bumped after a repository switch, so the page below loads the new one
  const switchable = /^\/changeguard\/(dashboard|pull-requests|assistant|tests|ci)/.test(location.pathname);
  const switched = () => {
    if (/^\/changeguard\/pull-requests\/./.test(location.pathname)) navigate("/changeguard/pull-requests"); // that number belongs to the old one
    setVersion((v) => v + 1);
  };
  const [menu, setMenu] = useState(false); // phones only; the sidebar is always visible on wider screens
  useEffect(() => setMenu(false), [location.pathname]);
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && setMenu(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="h-[100dvh] overflow-hidden flex bg-canvas relative isolate">
      <BackgroundBlobs />
      <div className={`fixed inset-y-0 left-0 z-40 h-[100dvh] transition-transform duration-200 max-md:bg-white/95 max-md:shadow-2xl md:static md:z-10 md:h-auto md:visible md:translate-x-0 ${menu ? "translate-x-0" : "invisible -translate-x-full"}`}
        onClick={(e) => e.target.closest("a") && setMenu(false)}>
        <Sidebar />
      </div>
      {menu && <button type="button" aria-label="Close menu" className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={() => setMenu(false)} />}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        <TopBar onMenu={() => setMenu(true)} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 md:p-6 min-h-0">
          {switchable && <RepoSwitcher onSwitched={switched} />}
          <AnimatePresence mode="wait">
            <motion.div
              key={`${location.pathname}:${version}`}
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
