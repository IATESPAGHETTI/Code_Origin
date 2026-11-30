import { useState } from "react";
import { Link } from "react-router-dom";
import { GitBranch, ChevronDown, FolderOpen } from "lucide-react";
import CommitGraph from "./CommitGraph.jsx";

/** The live commit graph in a card that can be folded away. With no `repo` it follows the active repository. */
export default function RepoGraphCard({ repo, title = "Repository graph", startOpen = true, height = 320, className = "" }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <section className={`panel !p-4 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex items-center gap-2 text-left text-sm font-semibold">
          <GitBranch size={15} style={{ color: "var(--accent)" }} /> {title}
          <ChevronDown size={15} className={`muted transition ${open ? "rotate-180" : ""}`} />
        </button>
        <Link to={`/changeguard/repository?tab=graph${repo ? `&repo=${encodeURIComponent(repo)}` : ""}`} className="flex items-center gap-1 text-xs muted hover:text-ink"><FolderOpen size={13} /> Open in Workspace</Link>
      </div>
      {open && <div className="mt-3"><CommitGraph repo={repo} height={height} compact /></div>}
    </section>
  );
}
