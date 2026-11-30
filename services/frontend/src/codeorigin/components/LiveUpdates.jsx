import { useEffect, useRef, useState } from 'react'
import { URLS } from '../../data/projects.js'
import CommitGraph from '../../components/CommitGraph.jsx'

// Live panel for the Ask page: latest commits + open PRs of the selected repo (GitHub, via the bridge)
// and the platform activity feed (PR reports, approvals, merges). Talks to the bridge directly (port 8300).
const BASE = URLS.bridge
const MAX = 20
const REFRESH_MS = 30000

const DESCRIBE = {
  report_started: (e) => `Analysis started for PR #${e.pr_id}`,
  report: (e) => `Report ready for PR #${e.pr_id}${e.data?.risk ? ` (risk ${e.data.risk})` : ''}`,
  tests: (e) => `Tests requested for PR #${e.pr_id}`,
  ci: (e) => `CI run requested for PR #${e.pr_id}`,
  decision: (e) => `${e.actor} ${e.data?.decision === 'approved' ? 'approved' : 'requested changes on'} PR #${e.pr_id}`,
}
const describe = (e) => (DESCRIBE[e.kind] ? DESCRIBE[e.kind](e) : e.kind)

function ago(t, now) {
  const ts = typeof t === 'string' ? Date.parse(t) / 1000 : t
  const s = Math.max(0, Math.round(now / 1000 - ts))
  if (s < 10) return 'just now'
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

function Col({ title, count, children }) {
  return (
    <div className="min-w-0">
      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide muted">{title}{count != null ? ` (${count})` : ''}</h4>
      <ul className="space-y-2 text-sm">{children}</ul>
    </div>
  )
}

export default function LiveUpdates({ repo }) {
  const [events, setEvents] = useState([])
  const [open, setOpen] = useState(true)
  const [unseen, setUnseen] = useState(0)
  const [conn, setConn] = useState('connecting')
  const [now, setNow] = useState(Date.now())
  const [gh, setGh] = useState(null)
  const [ghErr, setGhErr] = useState('')
  const openRef = useRef(true)

  useEffect(() => { openRef.current = open; if (open) setUnseen(0) }, [open])
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 20000); return () => clearInterval(id) }, [])

  // GitHub activity for the selected repo, refreshed every 30s
  useEffect(() => {
    if (!repo) { setGh(null); return undefined }
    let alive = true
    const load = () => fetch(`${BASE}/repo/activity?repo=${encodeURIComponent(repo)}`)
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.status); return r.json() })
      .then((d) => { if (alive) { setGh(d); setGhErr('') } })
      .catch((e) => { if (alive) setGhErr(String(e.message || e)) })
    setGh(null); setGhErr(''); load()
    const id = setInterval(load, REFRESH_MS)
    return () => { alive = false; clearInterval(id) }
  }, [repo])

  // platform events: history first, then the live stream
  useEffect(() => {
    let es = null
    let closed = false
    fetch(`${BASE}/events?limit=${MAX}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((rows) => { if (!closed) setEvents(rows); return rows[0]?.id ?? 0 })
      .catch(() => { if (!closed) setConn('down'); return 0 })
      .then((last) => {
        if (closed) return
        es = new EventSource(`${BASE}/events/stream?after=${last}`)
        es.onopen = () => setConn('live')
        es.onerror = () => setConn('down')
        es.onmessage = (m) => {
          const ev = JSON.parse(m.data)
          setEvents((cur) => (cur.some((x) => x.id === ev.id) ? cur : [ev, ...cur].slice(0, MAX)))
          if (!openRef.current) setUnseen((n) => n + 1)
        }
      })
    return () => { closed = true; es?.close() }
  }, [])

  const latest = events[0]
  const color = conn === 'live' ? 'bg-emerald-500' : conn === 'down' ? 'bg-rose-500' : 'bg-slate-400'
  return (
    <section className="panel !p-4" aria-label="Live updates">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className={`h-2 w-2 shrink-0 rounded-full ${color} ${conn === 'live' ? 'live-dot' : ''}`} />
          <span className="text-xs font-semibold uppercase tracking-wide muted">Live updates</span>
          {repo && <span className="chip">{repo.replace('__', '/')}</span>}
          {unseen > 0 && <span className="chip pop" role="status">{unseen} new</span>}
          {!open && (
            <span className="truncate text-sm" aria-live="polite">
              {latest ? `${describe(latest)} · ${ago(latest.ts, now)}` : gh?.commits?.[0] ? `Latest commit: ${gh.commits[0].message}` : 'No activity yet'}
            </span>
          )}
        </div>
        <button type="button" className="btn-ghost shrink-0" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? 'Hide' : 'Show'}</button>
      </div>
      {open && (
        <div className="mt-3 grid gap-5 border-t pt-3 md:grid-cols-3" style={{ borderColor: 'var(--line)' }}>
          <Col title="Latest commits" count={gh?.commits?.length}>
            {!repo && <li className="muted">Select a repository.</li>}
            {repo && !gh && !ghErr && <li className="muted">Loading...</li>}
            {ghErr && <li className="text-rose-600">{ghErr}</li>}
            {gh?.commits?.map((c) => (
              <li key={c.sha}>
                <a href={c.url} target="_blank" rel="noreferrer" className="block truncate font-medium hover:underline" title={c.message}>{c.message}</a>
                <span className="text-xs muted"><code>{c.sha}</code> · {c.author} · {ago(c.date, now)}</span>
              </li>
            ))}
          </Col>
          <Col title="Open pull requests" count={gh?.pulls?.length}>
            {gh && gh.pulls.length === 0 && <li className="muted">No open PRs.</li>}
            {gh?.pulls?.map((p) => (
              <li key={p.number}>
                <a href={p.url} target="_blank" rel="noreferrer" className="block truncate font-medium hover:underline" title={p.title}>#{p.number} {p.title}</a>
                <span className="text-xs muted">{p.author}{p.draft ? ' · draft' : ''} · updated {ago(p.updated, now)}</span>
              </li>
            ))}
          </Col>
          <Col title="Activity" count={events.length}>
            {conn === 'down' && events.length === 0 && <li className="text-rose-600">Live feed unavailable</li>}
            {conn !== 'down' && events.length === 0 && <li className="muted">No activity yet. Run /analyze in Discord.</li>}
            <div className="max-h-56 space-y-2 overflow-auto">
              {events.map((e) => (
                <li key={e.id} className="flex items-baseline justify-between gap-3">
                  <span>{describe(e)}</span>
                  <span className="shrink-0 text-xs muted">{ago(e.ts, now)}</span>
                </li>
              ))}
            </div>
          </Col>
        </div>
      )}
      {open && repo && !repo.startsWith('local__') && (
        <div className="mt-4 border-t pt-3" style={{ borderColor: 'var(--line)' }}>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide muted">Git history graph</div>
          <CommitGraph repo={repo.replace('__', '/')} limit={30} height={300} compact />
        </div>
      )}
    </section>
  )
}
