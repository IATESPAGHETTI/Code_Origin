import EmptyState from "./EmptyState.jsx";

// The exact context assembled by the orchestrator and sent to llm-service —
// not regenerated in the frontend (spec section 10-11: this must be the
// real backend-stored prompt, distinct from what was merely retrieved).
export default function LLMContextView({ llmContext, llmOutput }) {
  if (!llmContext) {
    return <EmptyState title="No LLM context yet" hint="Run Analyze to see exactly what was sent to llm-service." />;
  }

  return (
    <div className="space-y-5">
      <div className="card p-4">
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-muted">Task</div>
            <div className="text-sm font-medium text-ink mt-0.5">{llmContext.task}</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-muted">Model</div>
            <div className="text-sm font-medium text-ink mt-0.5">{llmContext.model}</div>
          </div>
          {llmOutput?.elapsed_seconds != null && (
            <div>
              <div className="text-[11px] uppercase tracking-wide text-muted">Latency</div>
              <div className="text-sm font-medium text-ink mt-0.5">{llmOutput.elapsed_seconds}s</div>
            </div>
          )}
        </div>
      </div>

      <div className="card p-4">
        <div className="text-sm font-medium text-ink mb-2">Prompt metadata</div>
        <pre className="mono text-xs whitespace-pre-wrap overflow-x-auto text-ink/80">
          {JSON.stringify(llmContext.prompt_metadata, null, 2)}
        </pre>
      </div>

      <div className="card p-4">
        <div className="text-sm font-medium text-ink mb-2">Exact context sent to the model</div>
        <p className="text-xs text-muted mb-2">
          This is the literal input string llm-service received — structured analysis plus the
          retrieved chunk text assembled above, verbatim.
        </p>
        <pre className="mono text-xs whitespace-pre-wrap overflow-x-auto text-ink/90 bg-surface2 rounded-lg p-3 max-h-[420px] overflow-y-auto">
          {llmContext.context}
        </pre>
      </div>

      {llmOutput && (
        <div className="card p-4">
          <div className="text-sm font-medium text-ink mb-2">Model output</div>
          <div className="text-sm whitespace-pre-wrap leading-relaxed">{llmOutput.output}</div>
        </div>
      )}
    </div>
  );
}
