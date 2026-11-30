import importlib
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).parent))


@pytest.fixture()
def bridge(monkeypatch, tmp_path):
    monkeypatch.setenv("BRIDGE_DB", str(tmp_path / "b.db"))
    monkeypatch.chdir(Path(__file__).parent)
    sys.modules.pop("main", None)
    return importlib.import_module("main")


@pytest.mark.parametrize("status,posts", [("ready", 0), ("ingesting", 0), ("failed", 1), (None, 1)])
def test_a_repository_is_only_indexed_when_it_needs_it(bridge, monkeypatch, status, posts):
    sent = []

    def fake(service, method, url, **kw):
        if method == "GET":
            return {"repos": [{"id": "me__thing", "status": status}] if status else []}
        sent.append(kw["json"])
        return {"job_id": 1}

    monkeypatch.setattr(bridge, "call", fake)
    out = bridge.codeorigin_select("Me/Thing", "me__thing")
    assert len(sent) == posts and bool(out.get("reused")) == (posts == 0)
