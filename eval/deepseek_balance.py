"""Prints the DeepSeek account balance (never the key). Used to measure what an evaluation run really cost."""
import json
import sys
import urllib.request
from pathlib import Path

env = dict(l.split("=", 1) for l in Path(__file__).resolve().parent.parent.joinpath("llm-router", ".env").read_text(encoding="utf-8").splitlines() if "=" in l and not l.startswith("#"))
req = urllib.request.Request("https://api.deepseek.com/user/balance", headers={"Authorization": "Bearer " + env["DEEPSEEK_API_KEY"].strip()})
d = json.load(urllib.request.urlopen(req, timeout=30))
b = d["balance_infos"][0]
print(json.dumps({"currency": b["currency"], "total_balance": b["total_balance"], "available": d.get("is_available")}))
