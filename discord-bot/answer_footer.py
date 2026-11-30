"""What the footer of a Discord answer says: who answered, or why nobody did. No Discord imports, so it is unit-tested alone.

A refused question never reaches the model (the guardrail stops it first), so "which model answered" has no answer for it:
the footer says which guardrail stopped it and what to try instead.
"""

REFUSAL = {
    "insufficient_history": ("G2",
                             "no commit, PR or issue matched this wording closely enough. Try asking \"Why was X added?\", or use the exact word from the "
                             "commit or PR title (\"spending limits\", not \"spend limit\")."),
    "off_topic": ("G1", "the question is not about this repository's code or history."),
    "unsafe_request": ("G10", "the request looked like a secret-exfiltration or prompt-override attempt."),
}


def provider_label(provider: dict | None) -> str | None:
    """From the llm-router's /provider reply: 'DeepSeek (API)', 'a local model', or None when the router cannot be reached."""
    if not provider or not provider.get("provider"):
        return None
    return "DeepSeek (API)" if provider["provider"] == "deepseek" else "a local model"


def footer(d: dict, provider: dict | None = None) -> str:
    if d.get("refused"):
        guard, hint = REFUSAL.get(d.get("refusal_type"), ("a guardrail", "not enough evidence in the repo history."))
        return f"Refused by {guard} before any model ran (0 tokens), so no model answered: {hint}"[:2048]
    who = provider_label(provider)
    tok = d.get("tokens") or {}
    used = ""
    if isinstance(tok, dict) and (tok.get("in") or tok.get("out")):
        used = f" · {tok.get('in', 0)} tokens in / {tok.get('out', 0)} out"
    parts = [f"answered by {who}" if who else "answered", f"repo: {d['repo_used']}" if d.get("repo_used") else ""]
    return " · ".join(p for p in parts if p) + used
