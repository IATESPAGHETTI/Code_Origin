"""Turns GitHub Actions data into a summary a person can read: what passed, what failed, and why."""
import re
from datetime import datetime

BAD = ("failure", "timed_out", "startup_failure")

ANSI = re.compile(r"\x1b\[[0-9;]*m")
STAMP = re.compile(r"^\d{4}-\d\d-\d\dT[\d:.]+Z\s?")
# Lines that usually say why a job failed, most specific first.
SIGNALS = [
    ("test", re.compile(r"^(FAILED |ERROR )\S+")),
    ("python", re.compile(r"^E\s{2,}\S|^(\w+(Error|Exception)): ")),
    ("node", re.compile(r"npm ERR!|error TS\d+|^\s*(SyntaxError|TypeError|ReferenceError)\b|✘ \[ERROR\]|Rollup failed")),
    ("actions", re.compile(r"##\[error\]")),
    ("generic", re.compile(r"(?i)\b(fatal:|error:|failed to|permission denied|no module named|command not found)")),
]
COUNTS = re.compile(r"=+ .*\b(\d+ failed|\d+ errors?)\b.*=+")


def clean(line: str) -> str:
    return STAMP.sub("", ANSI.sub("", line)).rstrip()


def explain_log(text: str, limit: int = 14) -> dict:
    """Pick the lines that explain a failed job. Returns {"headline", "lines", "kind"}; empty lines if none stand out."""
    lines = [clean(x) for x in text.splitlines()]
    found: dict[str, list[str]] = {}
    for line in lines:
        for kind, rx in SIGNALS:
            if rx.search(line):
                item = line.replace("##[error]", "").strip()[:300]
                if item and item not in found.setdefault(kind, []):
                    found[kind].append(item)
                break
    picked = []
    for kind, _ in SIGNALS:
        picked += [x for x in found.get(kind, []) if x not in picked]
    kind = next((k for k, _ in SIGNALS if found.get(k)), None)
    summary = next((line.strip("= ") for line in reversed(lines) if COUNTS.search(line)), None)
    missing = next((m.group(1) for line in lines for m in [re.search(r"No module named '?([\w.]+)'?", line)] if m), None)
    if missing:
        headline = f"A Python module is missing: {missing}"
    elif found.get("test"):
        headline = f"{len(found['test'])} test(s) failed" + (f" ({summary})" if summary else "")
    elif picked:
        headline = picked[0]
    else:
        headline = "No error line stands out in the log; open the job on GitHub"
    return {"headline": headline[:300], "lines": picked[:limit], "kind": kind}


def seconds(start: str | None, end: str | None) -> int | None:
    if not start or not end:
        return None
    f = lambda s: datetime.fromisoformat(s.replace("Z", "+00:00"))  # noqa: E731
    return max(0, int((f(end) - f(start)).total_seconds()))


def run_row(r: dict) -> dict:
    return {"id": r["id"], "workflow": r.get("name") or "workflow", "title": r.get("display_title") or "", "branch": r.get("head_branch"),
            "event": r.get("event"), "status": r.get("status"), "conclusion": r.get("conclusion"), "sha": (r.get("head_sha") or "")[:7],
            "created_at": r.get("created_at"), "duration_s": seconds(r.get("run_started_at"), r.get("updated_at")) if r.get("status") == "completed" else None,
            "url": r.get("html_url"), "number": r.get("run_number"), "actor": (r.get("actor") or {}).get("login")}


def summarise(runs: list[dict]) -> dict:
    rows = [run_row(r) for r in runs]
    bucket = lambda x: ("running" if x["status"] != "completed" else "passed" if x["conclusion"] == "success"  # noqa: E731
                        else "failed" if x["conclusion"] in BAD else "other")
    totals = {"passed": 0, "failed": 0, "running": 0, "other": 0}
    flows: dict[str, dict] = {}
    for row in rows:
        row["outcome"] = bucket(row)
        totals[row["outcome"]] += 1
        w = flows.setdefault(row["workflow"], {"workflow": row["workflow"], "passed": 0, "failed": 0, "running": 0, "other": 0, "latest": row["outcome"]})
        w[row["outcome"]] += 1
    done = totals["passed"] + totals["failed"]
    return {"totals": totals, "pass_rate": round(totals["passed"] / done, 3) if done else None, "workflows": list(flows.values()), "runs": rows}
