"""Turns ChangeGuard's generate-tests reply into Discord-sized pieces. No Discord imports, so it is unit-tested alone.

The reply looks like {"pr_id": "1", "candidates": [{"file_path", "code", "compiles", "covers", "model_used"}, ...]}.
Each file becomes one page: a header line with a compiles tick, then the code in a fenced block (fences stop Discord
from reading __file__ as bold and eating the underscores).
"""
import ast

FENCE_BUDGET = 3500  # an embed description holds 4096 characters; leave room for the header and fences


def compiles(code: str) -> bool:
    try:
        ast.parse(code)
        return True
    except (SyntaxError, ValueError):
        return False


def _fenced(code: str, budget: int) -> str:
    code = (code or "").replace("```", "`​``")  # a stray fence inside the code would close ours early
    if len(code) > budget:
        code = code[: budget - 40].rstrip() + "\n# ... cut: full file goes to the GitHub PR"
    return f"```python\n{code}\n```"


def candidates(reply) -> list[dict]:
    if isinstance(reply, dict):
        found = reply.get("candidates") or reply.get("tests") or reply.get("generated_tests") or []
        return [c for c in found if isinstance(c, dict)]
    return []


def pages(pr_id: str, reply) -> list[tuple[str, str]]:
    """[(title, description), ...]: a summary page first, then one page per generated file."""
    cands = candidates(reply)
    if not cands:
        return [(f"Generated tests for PR {pr_id}", "ChangeGuard returned no test files for this PR.")]
    ok = [c for c in cands if c.get("compiles", compiles(c.get("code", "")))]
    summary = [f"**{len(cands)}** file(s) generated, **{len(ok)}** compile. These are **candidates that need review**: nothing was run or merged."]
    for c in cands:
        good = c in ok
        cv = c.get("covers") or []
        covers = (", ".join(cv[:3]) + (f" +{len(cv) - 3} more" if len(cv) > 3 else "")) if cv else "not stated"
        summary.append(f"{'✅' if good else '❌'} `{c.get('file_path', '?')}`: {'compiles' if good else 'does NOT compile, so it will not be committed to GitHub'} · covers: {covers}")
    model = next((c.get("model_used") for c in cands if c.get("model_used")), None)
    if model:
        summary.append(f"Written by `{model}`.")
    out = [(f"Generated tests for PR {pr_id}", "\n".join(summary)[:4000])]
    for c in cands:
        head = f"{'✅' if c in ok else '❌'} `{c.get('file_path', '?')}`\n"
        out.append((c.get("file_path", "test file")[:250], head + _fenced(c.get("code", ""), FENCE_BUDGET - len(head))))
    return out
