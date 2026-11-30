import { Bell, Menu } from "lucide-react";
import { useLocation } from "react-router-dom";
import { motion } from "framer-motion";
import SearchInput from "./SearchInput.jsx";
import { USER } from "../data/projects.js";
import { pressScale } from "../lib/motion.js";
import SystemHealth from "./SystemHealth.jsx";

const TITLES = {
  "/dashboard": "Dashboard",
  "/analytics": "Analytics",
  "/settings": "Settings",
};

function titleFor(pathname) {
  if (pathname.startsWith("/changeguard")) return "ChangeGuard";
  if (pathname.startsWith("/codeorigin")) return "CodeOrigin";
  return TITLES[pathname] ?? "Platform";
}

export default function TopBar({ onMenu }) {
  const location = useLocation();
  return (
    <div className="h-16 shrink-0 flex items-center justify-between px-3 md:px-6 relative z-10" style={{ background: "linear-gradient(to bottom, color-mix(in srgb, var(--bg) 70%, transparent), transparent)", backdropFilter: "blur(10px)" }}>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onMenu} aria-label="Open menu" className="md:hidden -ml-1 flex h-11 w-11 items-center justify-center rounded-xl text-ink hover:bg-black/5"><Menu size={22} /></button>
        <div className="text-sm font-semibold text-ink">{titleFor(location.pathname)}</div>
      </div>
      <div className="flex items-center gap-3">
        <SystemHealth />
        <div className="hidden md:block"><SearchInput value="" onChange={() => {}} placeholder="Search…" className="w-56" /></div>
        <motion.button
          {...pressScale}
          className="w-8 h-8 rounded-full flex items-center justify-center text-gray-500 hover:bg-white/60 hover:text-ink transition-colors relative"
        >
          <Bell size={16} />
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-accent" />
        </motion.button>
        <div className="w-8 h-8 rounded-full bg-accent text-white flex items-center justify-center text-[11px] font-semibold">
          {USER.initials}
        </div>
      </div>
    </div>
  );
}
