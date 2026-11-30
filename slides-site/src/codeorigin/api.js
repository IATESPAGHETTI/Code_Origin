// Static stand-in for CodeOrigin's gateway client. The decks were written to ask the running stack for the latest evaluation run
// and its health; this site has no backend, so it answers with the recorded results instead (held-out run #8 for the local models,
// run #10 for DeepSeek, stack check from 25 October 2026). The overall-correctness numbers are the ones Grafana showed for those runs.
import { HELDOUT } from '../data/heldoutSnapshot.js'
import { DS } from '../data/deepseekSnapshot.js'

export const TYPE_COLOR = {
  commit: '#0284c7', diff: '#0ea5e9', issue: '#d97706', pr: '#7c3aed', review: '#8b5cf6',
  code: '#059669', doc: '#10b981', release: '#e11d48',
}

const OVERALL = {
  llama2: { no_context: 0.200, code_only: 0.543, code_history: 0.819 },
  'codellama:7b': { no_context: 0.129, code_only: 0.486, code_history: 0.676 },
  'starcoder2:3b': { no_context: 0.138, code_only: 0.286, code_history: 0.243 },
  'deepseek-flash': { no_context: 0.186, code_only: 0.357, code_history: 0.871 },
}

const report = () => {
  const models = Object.keys(OVERALL)
  const totals = {}
  for (const m of models) for (const [mode, v] of Object.entries(OVERALL[m])) totals[`${m}|${mode}`] = { correctness: v }
  const decisions = models.map((m) => {
    const d = m === 'deepseek-flash' ? DS.heldout[m] : HELDOUT.models[m]
    return { model: m, history_diff: d.diff, verdict: d.verdict }
  })
  return { models, totals, decisions }
}

export const api = {
  evalRuns: async () => ({ runs: [{ id: 8, status: 'done', total: HELDOUT.answers + 133 }] }),
  evalRun: async () => ({ run: { id: '8 and 10', total: HELDOUT.answers + 133, config: { split: 'held-out test' } }, report: report() }),
  healthAll: async () => ({ status: 'ok', services: { ingest: true, rag: true, llm: true, orchestrator: true, eval: true } }),
}
