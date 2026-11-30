import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  GitPullRequest,
  FolderOpen,
  Sparkles,
  CheckCircle2,
  RotateCw,
  LayoutGrid,
  BarChart3,
  GraduationCap,
  Settings,
  Github,
  FlaskConical,
} from "lucide-react";
import { api } from "../lib/api.js";

const NAV = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/pull-requests", label: "Pull Requests", icon: GitPullRequest },
  { to: "/repository", label: "Code Workspace", icon: FolderOpen },
  { to: "/assistant", label: "Assistant", icon: Sparkles },
  { to: "/tests", label: "Tests", icon: CheckCircle2 },
  { to: "/ci", label: "CI", icon: RotateCw },
  { to: "/system", label: "System", icon: LayoutGrid },
  { to: "/evaluation", label: "Evaluation", icon: BarChart3 },
  { to: "/week4", label: "Week 4", icon: GraduationCap },
];

function NavItem({ to, label, icon: Icon }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `relative flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors duration-200 ${
          isActive ? "text-ink" : "text-white/60 hover:text-white"
        }`
      }
    >
      {({ isActive }) => (
        <>
          {isActive && (
            <motion.span
              layoutId="sidebar-active-pill"
              className="absolute inset-0 rounded-xl bg-lime"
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

function ActiveRepoIndicator() {
  const [repo, setRepo] = useState(null);

  useEffect(() => {
    let cancelled = false;
    function load() {
      api.repoCurrent().then((r) => {
        if (!cancelled) setRepo(r);
      }).catch(() => {
        if (!cancelled) setRepo(null);
      });
    }
    load();
    // Cheap poll so switching repos in Settings updates this without a
    // full page reload elsewhere in the app.
    const interval = setInterval(load, 10000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  if (!repo) {
    return (
      <div className="px-3 py-2.5 mt-1 text-[11px] text-white/40">
        Checking active repo…
      </div>
    );
  }

  const isDemo = repo.mode === "demo";
  return (
    <div className="px-3 py-2.5 mt-1 flex items-start gap-1.5 text-[11px] text-white/40">
      {isDemo ? <FlaskConical size={12} className="shrink-0 mt-0.5" /> : <Github size={12} className="shrink-0 mt-0.5" />}
      <div className="min-w-0">
        <div className="truncate">
          {isDemo ? "Demo repo" : `${repo.owner}/${repo.repo}`}
        </div>
        <div className="text-white/25">{isDemo ? "bundled sample PR" : `live · ${repo.default_branch}`}</div>
      </div>
    </div>
  );
}

export default function Sidebar() {
  return (
    <aside className="w-60 shrink-0 glass-dark flex flex-col h-screen sticky top-0 relative z-10">
      <div className="flex items-center gap-2 px-5 h-16 border-b border-white/10 shrink-0">
        <div className="w-7 h-7 rounded-md bg-lime flex items-center justify-center text-ink font-semibold text-xs">
          CG
        </div>
        <div>
          <div className="font-semibold text-white tracking-tight text-sm leading-none">ChangeGuard</div>
          <div className="text-[11px] text-white/40 leading-none mt-0.5">AI</div>
        </div>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto">
        {NAV.map((item) => (
          <NavItem key={item.to} {...item} />
        ))}
      </nav>

      <div className="px-3 py-3 border-t border-white/10 space-y-0.5">
        <NavItem to="/settings" label="Settings" icon={Settings} />
        <ActiveRepoIndicator />
      </div>
    </aside>
  );
}
