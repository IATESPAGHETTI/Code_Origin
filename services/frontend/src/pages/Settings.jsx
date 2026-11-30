import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ExternalLink, Trash2, Plus, Github } from "lucide-react";
import ModelToggle from "../components/ModelToggle.jsx";

export default function Settings() {
  return (
    <div className="mx-auto max-w-[900px]">
      <h1 className="gradient-text text-4xl font-semibold tracking-tight mb-1">Settings</h1>
      <p className="text-sm muted mb-6">Which AI model answers, and bookmarks for the repositories you test and reference.</p>
      <div className="panel !p-6 mb-6">
        <SectionTitle>AI model</SectionTitle>
        <ModelToggle />
      </div>
      <div className="panel !p-6">
        <ProjectLinksSection />
      </div>
    </div>
  );
}

function SectionTitle({ children }) {
  return <h2 className="text-sm font-semibold text-ink mb-4">{children}</h2>;
}

const LINKS_STORAGE_KEY = "platform.projectLinks";

function loadStoredLinks() {
  try {
    const raw = localStorage.getItem(LINKS_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function isLikelyGithubUrl(value) {
  try {
    const url = new URL(value);
    return /(^|\.)github\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

function ProjectLinksSection() {
  const [links, setLinks] = useState(loadStoredLinks);
  const [label, setLabel] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    try {
      localStorage.setItem(LINKS_STORAGE_KEY, JSON.stringify(links));
    } catch {
      // localStorage unavailable (private browsing, etc.) — links just won't persist
    }
  }, [links]);

  function addLink(e) {
    e.preventDefault();
    const trimmedUrl = url.trim();
    if (!trimmedUrl) {
      setError("Paste a repo URL first.");
      return;
    }
    if (!isLikelyGithubUrl(trimmedUrl)) {
      setError("That doesn't look like a github.com URL.");
      return;
    }
    setLinks((ls) => [
      { id: crypto.randomUUID(), label: label.trim() || trimmedUrl.replace(/^https?:\/\/(www\.)?github\.com\//i, ""), url: trimmedUrl },
      ...ls,
    ]);
    setLabel("");
    setUrl("");
    setError("");
  }

  function removeLink(id) {
    setLinks((ls) => ls.filter((l) => l.id !== id));
  }

  return (
    <div>
      <SectionTitle>Project Links</SectionTitle>
      <p className="text-sm text-gray-500 -mt-2 mb-4">
        Bookmark GitHub repos you're using to test or reference for this end-sem project. Stored locally in
        this browser.
      </p>

      <form onSubmit={addLink} className="flex flex-col sm:flex-row gap-2 mb-2">
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Label (optional)"
          className="glass-solidish rounded-xl px-3 py-2 text-sm text-ink placeholder:text-gray-400 outline-none sm:w-40"
        />
        <input
          value={url}
          onChange={(e) => {
            setUrl(e.target.value);
            if (error) setError("");
          }}
          placeholder="https://github.com/owner/repo"
          className="glass-solidish rounded-xl px-3 py-2 text-sm text-ink placeholder:text-gray-400 outline-none flex-1"
        />
        <motion.button
          type="submit"
          whileHover={{ scale: 1.03 }}
          whileTap={{ scale: 0.97 }}
          className="flex items-center justify-center gap-1.5 text-sm font-medium bg-ink text-white px-4 py-2 rounded-xl hover:bg-ink/85 transition-colors shrink-0"
        >
          <Plus size={15} />
          Add
        </motion.button>
      </form>
      {error && <p className="text-xs text-red-600 mb-3">{error}</p>}

      <div className="mt-4">
        {links.length === 0 ? (
          <p className="text-sm text-gray-400 py-6 text-center">No links added yet.</p>
        ) : (
          <ul className="space-y-1">
            <AnimatePresence initial={false}>
              {links.map((l) => (
                <motion.li
                  key={l.id}
                  layout
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, x: -8 }}
                  transition={{ duration: 0.2 }}
                  className="flex items-center justify-between gap-3 py-2.5 border-b border-gray-100 last:border-0"
                >
                  <a
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 min-w-0 text-sm text-ink hover:text-ink/70 transition-colors"
                  >
                    <Github size={15} className="shrink-0 text-gray-400" />
                    <span className="truncate font-medium">{l.label}</span>
                    <ExternalLink size={12} className="shrink-0 text-gray-400" />
                  </a>
                  <button
                    onClick={() => removeLink(l.id)}
                    className="shrink-0 text-gray-400 hover:text-red-600 transition-colors p-1"
                    aria-label={`Remove ${l.label}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}
      </div>
    </div>
  );
}
