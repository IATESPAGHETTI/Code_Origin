import { Bell } from "lucide-react";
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

export default function TopBar() {
  const location = useLocation();
  return (
    <div className="h-16 shrink-0 flex items-center justify-between px-6 relative z-10" style={{ background: "linear-gradient(to bottom, color-mix(in srgb, var(--bg) 70%, transparent), transparent)", backdropFilter: "blur(10px)" }}>
      <div className="text-sm font-semibold text-ink">{titleFor(location.pathname)}</div>
      <div className="flex items-center gap-3">
        <SystemHealth />
        <SearchInput value="" onChange={() => {}} placeholder="Search…" className="w-56" />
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
