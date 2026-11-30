import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ChevronRight, ChevronDown, Folder, FolderOpen, FileCode2, FileText, Search, Plus, GitBranch, ExternalLink, Copy, Check, PanelLeftClose, PanelLeftOpen, MessageSquareText, Sparkles, X, Loader2 } from "lucide-react";
import CommitGraph from "../components/CommitGraph.jsx";
import { URLS } from "../data/projects.js";
import { since } from "../hooks/usePoll.js";

// Code Workspace: pick a repository and branch, browse folders, read any file, see its history and the commit graph.
// Files come from the insights service (real git), so every branch of every watched repository opens correctly.
async function getJson(url, init) {
  let r;
  try { r = await fetch(url, init); } catch { throw new Error(url.startsWith(URLS.insights) ? "The insights service is not reachable (port 8500)." : "That service is not reachable."); }
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(typeof body.detail === "string" ? body.detail : `Request failed (${r.status})`);
  return body;
}
const enc = encodeURIComponent;
const same = (a, b) => (a || "").toLowerCase() === (b || "").toLowerCase();
const narrow = () => window.matchMedia("(max-width: 767px)").matches;

function buildTree(files) {
  const root = { dirs: new Map(), files: [], count: 0 };
  for (const f of files) {
    const parts = f.split("/");
    let node = root;
    node.count += 1;
    for (let i = 0; i < parts.length - 1; i += 1) {
      const key = parts.slice(0, i + 1).join("/");
      if (!node.dirs.has(parts[i])) node.dirs.set(parts[i], { path: key, dirs: new Map(), files: [], count: 0 });
      node = node.dirs.get(parts[i]);
      node.count += 1;
    }
    node.files.push({ name: parts[parts.length - 1], path: f });
  }
  return root;
}
const isDoc = (n) => /\.(md|txt|rst)$/i.test(n);

function Row({ depth, active, onClick, children, title }) {
  return (
    <button type="button" onClick={onClick} title={title} className={`flex w-full items-center gap-1.5 rounded-lg py-1.5 pr-2 text-left text-sm transition ${active ? "font-semibold text-white" : "hover:bg-black/[0.05]"}`}
      style={{ paddingLeft: 8 + depth * 14, background: active ? "var(--accent)" : undefined }}>
      {children}
    </button>
  );
}

function TreeLevel({ node, depth, open, toggle, current, pick }) {
  return (
    <>
      {[...node.dirs.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([name, d]) => {
        const isOpen = open.has(d.path);
        return (
          <div key={d.path}>
            <Row depth={depth} onClick={() => toggle(d.path)} title={d.path}>
              {isOpen ? <ChevronDown size={13} className="shrink-0 muted" /> : <ChevronRight size={13} className="shrink-0 muted" />}
              {isOpen ? <FolderOpen size={15} className="shrink-0" style={{ color: "var(--accent)" }} /> : <Folder size={15} className="shrink-0" style={{ color: "var(--accent)" }} />}
              <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
              <span className="text-[0.6875rem] muted">{d.count}</span>
            </Row>
            {isOpen && <TreeLevel node={d} depth={depth + 1} open={open} toggle={toggle} current={current} pick={pick} />}
          </div>
        );
      })}
      {node.files.sort((a, b) => a.name.localeCompare(b.name)).map((f) => (
        <Row key={f.path} depth={depth} active={current === f.path} onClick={() => pick(f.path)} title={f.path}>
          <span className="w-[13px] shrink-0" />
          {isDoc(f.name) ? <FileText size={15} className="shrink-0 opacity-60" /> : <FileCode2 size={15} className="shrink-0 opacity-60" />}
          <span className="min-w-0 flex-1 truncate">{f.name}</span>
        </Row>
      ))}
    </>
  );
}

/** Bold and italic markers are dropped and `code` is styled. Underscores stay: they are part of names like evidence_id. */
function inline(s) {
  return s.split(/(`[^`]+`)/).map((part, i) => (part.length > 2 && part.startsWith("`") && part.endsWith("`")
    ? <code key={i} className="mono rounded bg-black/[0.06] px-1 text-[0.85em]">{part.slice(1, -1)}</code>
    : part.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/(^|[^\w*])\*([^*\s][^*]*)\*(?=[^\w*]|$)/g, "$1$2")));
}

/** Enough Markdown to make a README readable: headings, lists, code blocks and paragraphs. Never renders HTML. */
function Markdown({ text }) {
  const blocks = [];
  let code = null, list = null;
  const clean = (s) => s.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\[([^\]]+)\](?:\([^)]*\)|\[[^\]]*\])/g, "$1");
  const flush = () => { if (list) { blocks.push({ t: "ul", v: list }); list = null; } };
  for (const line of (text || "").split("\n")) {
    if (line.startsWith("```")) { if (code) { blocks.push({ t: "code", v: code.join("\n") }); code = null; } else { flush(); code = []; } continue; }
    if (code) { code.push(line); continue; }
    const h = line.match(/^(#{1,4})\s+(.*)/), li = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)/);
    if (h) { flush(); blocks.push({ t: "h", n: h[1].length, v: clean(h[2]) }); } else if (li) { (list ??= []).push(clean(li[1])); }
    else if (line.trim() && !line.startsWith("<") && !/^\s*(\[[^\]]+\]:\s|\.\. |[-=]{4,}\s*$)/.test(line)) { flush(); const last = blocks[blocks.length - 1]; if (last?.t === "p" && !last.done) last.v += ` ${clean(line)}`; else blocks.push({ t: "p", v: clean(line) }); }
    else { flush(); const last = blocks[blocks.length - 1]; if (last) last.done = true; }
  }
  flush();
  if (code) blocks.push({ t: "code", v: code.join("\n") });
  return (
    <div className="space-y-3 text-sm leading-relaxed">
      {blocks.map((b, i) => {
        if (b.t === "h") return <div key={i} className={b.n === 1 ? "text-2xl font-semibold" : b.n === 2 ? "pt-2 text-lg font-semibold" : "pt-1 font-semibold"}>{inline(b.v)}</div>;
        if (b.t === "ul") return <ul key={i} className="list-disc space-y-1 pl-5">{b.v.map((x, j) => <li key={j}>{inline(x)}</li>)}</ul>;
        if (b.t === "code") return <pre key={i} className="mono overflow-auto rounded-xl bg-black/[0.05] p-3 text-xs">{b.v}</pre>;
        return <p key={i}>{inline(b.v)}</p>;
      })}
    </div>
  );
}

function Commits({ rows, repo }) {
  return (
    <ul className="divide-y">
      {rows.map((c) => (
        <li key={c.sha} className="flex items-center gap-3 py-2" style={{ borderColor: "var(--line)" }}>
          <div className="min-w-0 flex-1">
            <a href={`https://github.com/${repo}/commit/${c.sha}`} target="_blank" rel="noopener noreferrer" className="block truncate text-sm font-medium hover:underline" title={c.message}>{c.message}</a>
            <div className="text-xs muted">{c.author} · {since(c.date)}</div>
          </div>
          <code className="chip">{c.short}</code>
        </li>
      ))}
    </ul>
  );
}

const SUGGESTIONS = ["What does this file do?", "What could go wrong here?", "How would you test this file?", "Explain it like I am new to the project"];

/** The "Ask from workspace" tab: whichever file is picked on the left is the one being asked about. Each file keeps its own conversation. */
function AskPanel({ repo, branch, path, thread, ask, openCode }) {
  const [q, setQ] = useState("");
  const endRef = useRef(null);
  useEffect(() => setQ(""), [repo, branch, path]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: "nearest" }); }, [thread.length, thread[thread.length - 1]?.answer, path]);
  if (!path) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-2xl" style={{ background: "var(--accent-soft)", color: "var(--accent)" }}><MessageSquareText size={22} /></span>
        <div className="text-lg font-semibold">Pick a file on the left to ask about it</div>
        <p className="max-w-sm text-sm muted">The file you click is selected here. You can switch files at any time; each one keeps its own questions and answers.</p>
      </div>
    );
  }
  const busy = thread.some((m) => m.busy);
  const send = (text) => { const question = text.trim(); if (!question || busy) return; setQ(""); ask(question); };
  const why = `/codeorigin/ask?repo=${enc(repo.replace("/", "__").toLowerCase())}&q=${enc(`Why was ${path} changed?`)}`;
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl p-3" style={{ background: "var(--accent-soft)" }}>
        <FileCode2 size={16} className="shrink-0" style={{ color: "var(--accent)" }} />
        <div className="min-w-0 flex-1">
          <div className="text-[0.6875rem] font-semibold uppercase tracking-[0.08em] muted">Selected file · {branch}</div>
          <div className="truncate text-sm font-semibold" title={path}>{path}</div>
        </div>
        <button type="button" className="btn-ghost !px-3 !py-1.5 !text-xs" onClick={openCode}><FileText size={13} /> View code</button>
        <Link to={why} className="btn-ghost !px-3 !py-1.5 !text-xs" title="Searches commits, pull requests and issues"><GitBranch size={13} /> Why was it changed?</Link>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-auto" aria-live="polite">
        {thread.length === 0 && <p className="pt-6 text-center text-sm muted">Type a question below, or tap one of the suggestions.</p>}
        {thread.map((m) => (
          <div key={m.id} className="space-y-2">
            <div className="ml-auto w-fit max-w-[85%] rounded-2xl px-3 py-2 text-sm text-white" style={{ background: "var(--accent)" }}>{m.question}</div>
            {m.busy && <div className="skeleton h-16 w-3/4" />}
            {m.answer && (
              <div className="max-w-[95%] rounded-2xl bg-white/85 p-3">
                <Markdown text={m.answer} />
                <p className="mt-2 text-[0.6875rem] muted">Answered by {m.model} from this file only{m.truncated ? " (first part of a long file)" : ""}. Check it against the code.</p>
              </div>
            )}
            {m.error && <p className="text-xs" style={{ color: "var(--bad)" }}>{m.error}</p>}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <div>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => <button key={s} type="button" className="chip-q" disabled={busy} onClick={() => send(s)}>{s}</button>)}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(q); }} className="flex gap-2">
          <input autoFocus className="input !py-2.5" value={q} maxLength={500} onChange={(e) => setQ(e.target.value)} placeholder={`Ask about ${path.split("/").pop()}`} aria-label="Question about the selected file" />
          <button className="btn-primary shrink-0" disabled={busy || !q.trim()}><Sparkles size={14} /> {busy ? "Asking..." : "Ask"}</button>
        </form>
      </div>
    </div>
  );
}

export default function Workspace() {
  const [params, setParams] = useSearchParams();
  const legacy = useParams().file;
  const [repos, setRepos] = useState({ active: null, repos: [] });
  const repo = params.get("repo") || repos.active || repos.repos[0] || "";
  const ref = params.get("ref") || "";
  const path = params.get("path") || (legacy ? decodeURIComponent(legacy) : "");
  const tab = params.get("tab") || (path ? "code" : "overview");
  const set = (changes) => setParams((p) => {
    const n = new URLSearchParams(p);
    for (const [k, v] of Object.entries(changes)) { if (v) n.set(k, v); else n.delete(k); }
    return n;
  });

  const [ov, setOv] = useState({ data: null, error: null, loading: true });
  const [file, setFile] = useState({ data: null, error: null, loading: false });
  const [readme, setReadme] = useState(null);
  const [filter, setFilter] = useState("");
  const [open, setOpen] = useState(new Set());
  const [showTree, setShowTree] = useState(() => !(narrow() && new URLSearchParams(window.location.search).get("path")));
  const [copied, setCopied] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [job, setJob] = useState(null);
  const searchRef = useRef(null);
  const [threads, setThreads] = useState({});
  const nextId = useRef(0);

  const loadRepos = () => getJson(`${URLS.insights}/repos`).then(setRepos).catch((e) => setOv({ data: null, error: e.message, loading: false }));
  useEffect(() => { loadRepos(); const id = setInterval(loadRepos, 20000); return () => clearInterval(id); }, []);

  useEffect(() => {
    if (!repo) return undefined;
    let alive = true;
    setOv((s) => ({ data: s.data && same(s.data.repo, repo) && (!ref || s.data.ref === ref) ? s.data : null, error: null, loading: true }));
    getJson(`${URLS.insights}/repo/overview?repo=${enc(repo)}${ref ? `&ref=${enc(ref)}` : ""}`)
      .then((d) => alive && setOv({ data: d, error: null, loading: false }))
      .catch((e) => alive && setOv({ data: null, error: e.message, loading: false }));
    return () => { alive = false; };
  }, [repo, ref]);

  const data = ov.data;
  useEffect(() => { // open the folders leading to the selected file
    if (!path) return;
    const parts = path.split("/");
    setOpen((cur) => new Set([...cur, ...parts.slice(0, -1).map((_, i) => parts.slice(0, i + 1).join("/"))]));
  }, [path]);

  useEffect(() => {
    if (!path || !repo) { setFile({ data: null, error: null, loading: false }); return undefined; }
    let alive = true;
    setFile({ data: null, error: null, loading: true });
    getJson(`${URLS.insights}/repo/file?repo=${enc(repo)}&path=${enc(path)}${ref ? `&ref=${enc(ref)}` : ""}`)
      .then((d) => alive && setFile({ data: d, error: null, loading: false }))
      .catch((e) => alive && setFile({ data: null, error: e.message, loading: false }));
    return () => { alive = false; };
  }, [repo, ref, path]);

  useEffect(() => {
    setReadme(null);
    if (!data?.readme) return undefined;
    let alive = true;
    getJson(`${URLS.insights}/repo/file?repo=${enc(data.repo)}&ref=${enc(data.ref)}&path=${enc(data.readme)}`).then((d) => alive && setReadme(d.content)).catch(() => {});
    return () => { alive = false; };
  }, [data?.repo, data?.ref, data?.readme]);

  useEffect(() => { // "/" jumps to the file search
    const onKey = (e) => { if (e.key === "/" && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); setShowTree(true); searchRef.current?.focus(); } };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const tree = useMemo(() => buildTree(data?.files ?? []), [data]);
  const matches = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? (data?.files ?? []).filter((f) => f.toLowerCase().includes(q)).slice(0, 200) : null;
  }, [filter, data]);
  const toggle = (p) => setOpen((cur) => { const n = new Set(cur); if (n.has(p)) n.delete(p); else n.add(p); return n; });
  const pick = (p) => { if (narrow()) setShowTree(false); set({ path: p, tab: tab === "ask" ? "ask" : "code", repo, ref }); };
  const askRepo = data?.repo ?? repo;
  const askBranch = data?.ref ?? ref;
  const threadKey = [askRepo.toLowerCase(), askBranch, path].join("\n");
  const ask = async (question) => {
    const key = threadKey, id = (nextId.current += 1);
    const update = (changes) => setThreads((all) => ({ ...all, [key]: all[key].map((m) => (m.id === id ? { ...m, ...changes } : m)) }));
    setThreads((all) => ({ ...all, [key]: [...(all[key] ?? []), { id, question, busy: true }] }));
    try {
      const r = await getJson(`${URLS.insights}/repo/ask`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo: askRepo, ref: askBranch, path, question }) });
      update({ busy: false, answer: r.answer || "The model returned an empty answer. Try asking again.", model: r.model, truncated: r.truncated });
    } catch (err) { update({ busy: false, error: err.message }); }
  };
  const isActive = same(repo, repos.active);
  const listed = repos.repos.find((r) => same(r, repo)); // the list's spelling, even if the address differs in capitals
  const lines = file.data?.content != null ? file.data.content.replace(/\n$/, "").split("\n") : [];

  const switchTo = async (name) => {
    setJob({ name, step: "Cloning for pull-request analysis and indexing the history. This can take a minute or two.", busy: true });
    try {
      const r = await getJson(`${URLS.bridge}/repo/select`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ repo: name, actor: "website" }) });
      if (r.errors?.length >= 2) throw new Error(r.errors.join("; "));
      const problems = (r.errors ?? []).filter((x) => !/already running/i.test(x)); // already indexing is not a problem
      await loadRepos();
      set({ repo: r.repo, ref: "", path: "", tab: "" });
      setJob({ name: r.repo, busy: false, step: problems.length ? `Added, with a problem: ${problems.join("; ")}` : "Ready. Pull requests, questions and this workspace now use it. History indexing finishes in the background." });
      setAdding(false); setDraft("");
    } catch (e) { setJob({ name, busy: false, error: e.message }); }
  };
  const submitRepo = (e) => {
    e.preventDefault();
    const m = draft.trim().match(/^(?:https?:\/\/github\.com\/)?([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/);
    if (!m) { setJob({ busy: false, error: "Paste a GitHub link, or owner/name (for example pallets/click)." }); return; }
    switchTo(m[1]);
  };
  const crumbs = path ? path.split("/") : [];

  return (
    <div className="flex h-[calc(100dvh-88px)] min-h-[480px] flex-col gap-3 md:h-[calc(100vh-112px)] md:min-h-[560px]">
      {/* ---------------- toolbar */}
      <div className="panel !rounded-2xl !p-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="mr-1 text-base font-semibold">Code Workspace</h1>
          <label className="flex items-center gap-1.5 text-xs muted">Repository
            <select className="input !w-auto !max-w-[17rem] !py-1.5" value={listed ?? repo} onChange={(e) => set({ repo: e.target.value, ref: "", path: "", tab: tab === "ask" ? "ask" : "" })}>
              {repos.repos.map((r) => <option key={r} value={r}>{r}{same(r, repos.active) ? "  (active)" : ""}</option>)}
              {repo && !repos.repos.some((r) => same(r, repo)) && <option value={repo}>{repo}</option>}
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-xs muted"><GitBranch size={13} /> Branch
            <select className="input !w-auto !max-w-[13rem] !py-1.5" value={data?.ref ?? ref} onChange={(e) => set({ ref: e.target.value, path: "", tab: tab === "ask" ? "ask" : "" })}>
              {(data?.branches ?? []).map((b) => <option key={b} value={b}>{b}</option>)}
            </select>
          </label>
          {!isActive && repo && <button type="button" className="btn-ghost !py-1.5 !text-xs" disabled={job?.busy} onClick={() => switchTo(listed ?? repo)}>Set as active</button>}
          <div className="ml-auto flex gap-2">
            <button type="button" className="btn-primary !py-1.5 !text-xs" onClick={() => { setAdding((a) => !a); setJob(null); }}>{adding ? <X size={13} /> : <Plus size={13} />} {adding ? "Close" : "Add repository"}</button>
          </div>
        </div>
        {adding && (
          <form onSubmit={submitRepo} className="mt-3 flex flex-wrap gap-2">
            <input autoFocus className="input !w-auto min-w-[18rem] flex-1 !py-2" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="https://github.com/owner/name" aria-label="GitHub repository to add" />
            <button className="btn-primary" disabled={job?.busy || !draft.trim()}>{job?.busy ? "Working..." : "Add and use it"}</button>
          </form>
        )}
        {job && <p className="mt-2 flex items-center gap-2 text-xs" role="status" style={{ color: job.error ? "var(--bad)" : undefined }}>{job.busy && <Loader2 size={13} className="animate-spin" />}<span>{job.error || <><b>{job.name}</b>: {job.step}</>}</span></p>}
      </div>

      {ov.error && <div className="panel !rounded-2xl !p-4 text-sm" style={{ color: "var(--bad)" }}>{ov.error}</div>}

      <div className="flex min-h-0 flex-1 gap-3">
        {/* ---------------- file tree */}
        {showTree && (
          <aside className="panel !rounded-2xl flex w-full shrink-0 flex-col !p-2.5 md:w-72" aria-label="Files">
            <button type="button" className="btn-primary mb-2 justify-center md:hidden" onClick={() => setShowTree(false)}>{path ? "Back to the file" : "Show overview, graph and ask"}</button>
            <div className="relative mb-2">
              <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 muted" />
              <input ref={searchRef} className="input !py-2 !pl-9" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a file ( / )" aria-label="Find a file" />
            </div>
            <div className="min-h-0 flex-1 overflow-auto">
              {ov.loading && !data && [0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="skeleton mb-1.5 h-6" />)}
              {data && !matches && <TreeLevel node={tree} depth={0} open={open} toggle={toggle} current={path} pick={pick} />}
              {matches && matches.map((f) => (
                <Row key={f} depth={0} active={path === f} onClick={() => pick(f)} title={f}>
                  <FileCode2 size={15} className="shrink-0 opacity-60" />
                  <span className="min-w-0 flex-1"><span className="block truncate">{f.split("/").pop()}</span><span className={`block truncate text-[0.6875rem] ${path === f ? "opacity-80" : "muted"}`}>{f}</span></span>
                </Row>
              ))}
              {matches && matches.length === 0 && <p className="p-2 text-xs muted">No file name contains "{filter}".</p>}
            </div>
            {data && <p className="pt-1.5 text-[0.6875rem] muted">{data.files.length} files on {data.ref}</p>}
          </aside>
        )}

        {/* ---------------- main pane */}
        <section className={`panel !rounded-2xl min-w-0 flex-1 flex-col !p-0 ${showTree ? "hidden md:flex" : "flex"}`}>
          <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2" style={{ borderColor: "var(--line)" }}>
            <button type="button" className="flex items-center rounded-lg p-1.5 muted hover:bg-black/5" onClick={() => setShowTree((s) => !s)} aria-label={showTree ? "Hide files (focus)" : "Show files"} title={showTree ? "Focus: hide the file list" : "Show the file list"}>
              {showTree ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}<span className="ml-1 text-sm font-medium md:hidden">Files</span>
            </button>
            <div className="flex min-w-0 max-w-full gap-1 overflow-x-auto" role="tablist">
              {[["overview", "Overview"], ["code", "Code"], ["graph", "Commit graph"], ["ask", "Ask from workspace"]].map(([k, name]) => (
                <button key={k} type="button" role="tab" aria-selected={tab === k} disabled={k === "code" && !path} onClick={() => set({ tab: k, repo, ref })}
                  className="shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-sm font-medium transition disabled:opacity-40" style={tab === k ? { background: "var(--accent)", color: "#fff" } : undefined}>{name}</button>
              ))}
            </div>
            {tab === "code" && file.data && (
              <div className="ml-auto flex gap-1.5">
                <button type="button" className="btn-primary !px-3 !py-1.5 !text-xs" onClick={() => set({ tab: "ask", repo, ref })}><Sparkles size={13} /> Ask this file</button>
                {file.data.content != null && <button type="button" className="btn-ghost !px-2.5 !py-1.5 !text-xs" aria-label="Copy the file" title="Copy the file" onClick={() => navigator.clipboard?.writeText(file.data.content).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); })}>{copied ? <Check size={14} /> : <Copy size={14} />}</button>}
                <a className="btn-ghost !px-2.5 !py-1.5 !text-xs" href={file.data.url} target="_blank" rel="noopener noreferrer" aria-label="Open on GitHub" title="Open on GitHub"><ExternalLink size={14} /></a>
              </div>
            )}
          </div>

          <div className="min-h-0 flex-1 overflow-auto p-4">
            {tab === "overview" && !data && !ov.error && <div className="skeleton h-48" />}
            {tab === "overview" && data && (
              <div className="space-y-5">
                <div>
                  <div className="text-xl font-semibold">{data.repo}</div>
                  <p className="text-sm muted">Pick a file on the left to read it, or press <code className="chip">/</code> to search by name.</p>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  {[["Files", data.files.length], ["Branches", data.branches.length], ["Top folders", tree.dirs.size]].map(([k, v]) => (
                    <div key={k} className="rounded-2xl bg-black/[0.04] p-3"><div className="text-2xl font-semibold tabular-nums">{v}</div><div className="text-xs muted">{k}</div></div>
                  ))}
                </div>
                {data.languages.length > 0 && (
                  <div>
                    <div className="flex h-2.5 overflow-hidden rounded-full">{data.languages.map((l, i) => <span key={l.name} title={`${l.name}: ${l.files} files`} style={{ width: `${l.share * 100}%`, background: ["#0071e3", "#5e5ce6", "#14b8a6", "#ff9f0a", "#ff375f", "#8e8e93"][i] }} />)}</div>
                    <div className="mt-1.5 flex flex-wrap gap-3 text-xs muted">{data.languages.map((l, i) => <span key={l.name} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: ["#0071e3", "#5e5ce6", "#14b8a6", "#ff9f0a", "#ff375f", "#8e8e93"][i] }} />{l.name} {Math.round(l.share * 100)}%</span>)}</div>
                  </div>
                )}
                <div className="grid grid-cols-1 gap-5 xl:grid-cols-5">
                  <div className="min-w-0 xl:col-span-3">
                    <div className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] muted">{data.readme || "README"}</div>
                    {readme ? <div className="rounded-2xl bg-white/70 p-4"><Markdown text={readme} /></div> : <p className="text-sm muted">{data.readme ? "Loading..." : "This branch has no README."}</p>}
                  </div>
                  <div className="min-w-0 xl:col-span-2">
                    <div className="mb-1 flex items-center justify-between"><span className="text-xs font-semibold uppercase tracking-[0.08em] muted">Recent commits</span><button type="button" className="text-xs" style={{ color: "var(--accent)" }} onClick={() => set({ tab: "graph", repo, ref })}>See the graph</button></div>
                    <Commits rows={data.recent} repo={data.repo} />
                  </div>
                </div>
              </div>
            )}
            {tab === "code" && !path && <p className="text-sm muted">Pick a file on the left.</p>}
            {tab === "code" && path && (
              <nav className="mb-3 flex flex-wrap items-center gap-1 text-sm" aria-label="Path">
                {crumbs.map((c, i) => (
                  <span key={`${c}-${i}`} className="flex shrink-0 items-center gap-1">
                    {i > 0 && <ChevronRight size={12} className="muted" />}
                    {i < crumbs.length - 1
                      ? <button type="button" className="muted hover:text-ink" onClick={() => { setShowTree(true); setFilter(""); toggle(crumbs.slice(0, i + 1).join("/")); }}>{c}</button>
                      : <b>{c}</b>}
                  </span>
                ))}
              </nav>
            )}
            {tab === "code" && file.loading && <div className="space-y-2">{[0, 1, 2, 3, 4, 5, 6].map((i) => <div key={i} className="skeleton h-4" style={{ width: `${90 - i * 8}%` }} />)}</div>}
            {tab === "code" && file.error && (
              <div className="text-sm"><p style={{ color: "var(--bad)" }}>{file.error}</p><p className="mt-1 muted">It may exist only on another branch: try the branch menu above.</p></div>
            )}
            {tab === "code" && file.data && (
              <div className="space-y-4">
                {file.data.content == null ? <p className="text-sm muted">{file.data.reason}</p> : (
                  <div className="overflow-auto rounded-2xl bg-white/80 py-2">
                    <table className="mono w-full border-collapse text-xs leading-5"><tbody>
                      {lines.slice(0, 3000).map((l, i) => (
                        <tr key={i} className="hover:bg-black/[0.035]"><td className="w-12 select-none pr-3 text-right align-top muted">{i + 1}</td><td className="whitespace-pre pr-4">{l || " "}</td></tr>
                      ))}
                    </tbody></table>
                    {lines.length > 3000 && <p className="px-4 pt-2 text-xs muted">Showing the first 3,000 of {lines.length} lines.</p>}
                  </div>
                )}
                {file.data.history?.length > 0 && (
                  <div><div className="text-xs font-semibold uppercase tracking-[0.08em] muted">Last changes to this file</div><Commits rows={file.data.history} repo={data?.repo ?? repo} /></div>
                )}
              </div>
            )}
            {tab === "graph" && repo && <CommitGraph repo={repo} limit={80} height={2000} />}
            {tab === "ask" && <AskPanel repo={askRepo} branch={askBranch} path={path} thread={threads[threadKey] ?? []} ask={ask} openCode={() => set({ tab: "code", repo, ref })} />}
          </div>
        </section>
      </div>
    </div>
  );
}
