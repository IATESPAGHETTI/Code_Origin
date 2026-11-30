import { useEffect, useState } from 'react'
import { URLS } from '../../data/projects.js'

// Which model really answers: the llm-router (port 8400) swaps every requested model name for DeepSeek when it is in
// DeepSeek mode, so the model name in the pipeline ("llama2") says nothing about who answered. This reads the router.
let state = { provider: null, deepseekModel: 'deepseek-chat' }
const listeners = new Set()

async function refresh() {
  try {
    const r = await fetch(`${URLS.llmRouter}/provider`)
    const j = await r.json()
    state = { provider: j.provider, deepseekModel: j.deepseek_model || 'deepseek-chat' }
  } catch {
    state = { ...state, provider: null } // router not running: show the requested model name as is
  }
  listeners.forEach((fn) => fn(state))
}

let timer = null
function start() {
  if (timer || typeof window === 'undefined') return
  refresh()
  timer = setInterval(refresh, 8000)
}

export function useProvider() {
  const [s, setS] = useState(state)
  useEffect(() => {
    start()
    listeners.add(setS)
    setS(state)
    return () => listeners.delete(setS)
  }, [])
  return s
}

/** The name to show for a model that answered: DeepSeek when the router is in DeepSeek mode, else the requested name. */
export function modelLabel(requested) {
  return state.provider === 'deepseek' ? `DeepSeek (API, ${state.deepseekModel})` : requested
}
