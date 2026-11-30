import { NavLink } from "react-router-dom";
import { motion } from "framer-motion";
import {
  LayoutDashboard, BarChart3, FlaskConical, Presentation, GitPullRequest, Settings, Gauge, FolderOpen, Sparkles,
  CheckCircle2, RotateCw, LayoutGrid, GraduationCap, MessageSquareText, Database, Home, Clapperboard, SlidersHorizontal,
} from "lucide-react";
import { USER } from "../data/projects.js";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/evaluation", label: "Evaluation", icon: FlaskConical },
  { to: "/slides", label: "Slides", icon: Presentation },
];

// Every page of the two apps, served here instead of on their own sites.
const SECTIONS = [
  {
    title: "ChangeGuard",
    items: [
      { to: "/changeguard/dashboard", label: "Overview", icon: Gauge },
      { to: "/changeguard/pull-requests", label: "Pull Requests", icon: GitPullRequest },
      { to: "/changeguard/repository", label: "Code Workspace", icon: FolderOpen },
      { to: "/changeguard/assistant", label: "Assistant", icon: Sparkles },
      { to: "/changeguard/tests", label: "Tests", icon: CheckCircle2 },
      { to: "/changeguard/ci", label: "CI", icon: RotateCw },
      { to: "/changeguard/system", label: "System", icon: LayoutGrid },
      { to: "/changeguard/evaluation", label: "Evaluation", icon: BarChart3 },
      { to: "/changeguard/week4", label: "Week 4", icon: GraduationCap },
      { to: "/changeguard/settings", label: "Repository settings", icon: SlidersHorizontal },
    ],
  },
  {
    title: "CodeOrigin",
    items: [
      { to: "/codeorigin", label: "Home", icon: Home, end: true },
      { to: "/codeorigin/ask", label: "Ask why", icon: MessageSquareText },
      { to: "/codeorigin/repos", label: "Repositories", icon: Database },
      { to: "/codeorigin/eval", label: "Evaluation", icon: FlaskConical },
      { to: "/codeorigin/present", label: "Present", icon: Clapperboard },
    ],
  },
];

function NavItem({ to, label, icon: Icon, end }) {
  return (
    <NavLink
      key={to}
      to={to}
      end={end}
      className={({ isActive }) =>
        `relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors duration-200 ${
          isActive ? "text-white" : "text-[color:var(--muted)] hover:text-ink hover:bg-black/[0.04]"
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="sidebar-active-pill"
              className="absolute inset-0 rounded-xl"
              style={{ background: "var(--accent)", boxShadow: "inset 0 1px 0 rgba(255,255,255,.28), 0 6px 16px -8px rgba(0,113,227,.7)" }}
              transition={{ type: "spring", stiffness: 420, damping: 36 }}
            />
          )}
          <span className="relative z-10 flex items-center gap-2.5">
            <Icon size={16} />
            {label}
          </span>
        </>
      )}
    </NavLink>
  );
}

export default function Sidebar() {
  return (
    <aside className="w-60 shrink-0 glass-dark flex flex-col h-full relative z-10">
      <div className="flex items-center gap-2 px-5 h-16 border-b border-black/[0.06] shrink-0">
        <div className="w-7 h-7 rounded-lg flex items-center justify-center text-white font-semibold text-xs" style={{ background: "linear-gradient(135deg,#0a84ff,#5e5ce6)" }}>
          ◆
        </div>
        <span className="font-semibold text-ink tracking-tight text-sm">Platform</span>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV.map((item) => (
          <NavItem key={item.to} {...item} />
        ))}
        {SECTIONS.map((s) => (
          <div key={s.title}>
            <div className="px-3 pb-1 pt-5 text-[11px] font-semibold uppercase tracking-[0.08em] muted">{s.title}</div>
            {s.items.map((item) => (
              <NavItem key={item.to} {...item} />
            ))}
          </div>
        ))}
      </nav>

      <div className="px-3 py-3 border-t border-black/[0.06] space-y-0.5">
        <NavItem to="/settings" label="Settings" icon={Settings} />
        <div className="flex items-center gap-2.5 px-3 py-2.5 mt-1">
          <div className="w-7 h-7 rounded-full bg-accent text-white flex items-center justify-center text-[11px] font-semibold shrink-0">
            {USER.initials}
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-ink truncate">{USER.name}</div>
            <div className="text-[11px] muted truncate">{USER.role}</div>
          </div>
        </div>
      </div>
    </aside>
  );
}
