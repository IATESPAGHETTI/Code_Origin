import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, GitBranch, ShieldCheck, FileStack, Flame } from "lucide-react";
import { Reveal } from "./motion.jsx";
import { PROJECTS } from "../data/projects.js";

const ICONS = { procureflow: FileStack, codeorigin: GitBranch, changeguard: ShieldCheck, "hot-or-not": Flame };

// no-cors: we only care whether *something* answered, not what it said.
function useReachable(url) {
  const [up, setUp] = useState(null);
  useEffect(() => {
    let alive = true;
    const ping = () => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 4000);
      fetch(url, { mode: "no-cors", signal: ctrl.signal })
        .then(() => alive && setUp(true))
        .catch(() => alive && setUp(false))
        .finally(() => clearTimeout(timer));
    };
    ping();
    const id = setInterval(ping, 20000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [url]);
  return up;
}

function ProjectCard({ project, delay }) {
  const up = useReachable(project.probe);
  const Icon = ICONS[project.id] ?? FileStack;
  const dot = up === null ? "bg-slate-400" : up ? "bg-emerald-500 live-dot" : "bg-rose-400";
  const label = up === null ? "Checking" : up ? "Running" : "Not running";
  const body = (
    <div className="panel lift group h-full !p-5">
      <div className="flex items-start justify-between">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-xl text-white"
          style={{
            background: `linear-gradient(135deg, ${project.accent}, color-mix(in srgb, ${project.accent} 55%, #5e5ce6))`,
            boxShadow: `0 8px 18px -8px ${project.accent}`,
          }}
        >
          <Icon size={18} />
        </div>
        <ArrowUpRight size={16} className="muted transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" />
      </div>
      <h3 className="mt-4 text-base font-semibold">{project.name}</h3>
      <p className="mt-1 text-[0.8125rem] leading-relaxed muted">{project.tagline}</p>
      <div className="mt-4 flex items-center justify-between gap-2">
        <span className="chip !font-sans">{project.stack}</span>
        <span className="flex items-center gap-1.5 text-xs muted" role="status">
          <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
          {label}
        </span>
      </div>
    </div>
  );
  return (
    <Reveal delay={delay}>
      {project.internal ? (
        <Link to={project.href} className="block h-full">{body}</Link>
      ) : (
        <a href={project.href} target="_blank" rel="noopener noreferrer" className="block h-full">{body}</a>
      )}
    </Reveal>
  );
}

export default function ProjectHub() {
  return (
    <section aria-label="Connected projects">
      <div className="mb-3">
        <p className="eyebrow">Workspace</p>
        <h2 className="mt-1 text-xl font-semibold">Everything in one place</h2>
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {PROJECTS.map((p, i) => (
          <ProjectCard key={p.id} project={p} delay={i * 70} />
        ))}
      </div>
    </section>
  );
}
