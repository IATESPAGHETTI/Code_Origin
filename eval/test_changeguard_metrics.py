"""Unit tests for the reference checker in changeguard_metrics.py (pure, no model, no network).

Run: python -m pytest eval -q
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
import changeguard_metrics as cm  # noqa: E402


@pytest.fixture(scope="module")
def repo(tmp_path_factory):
    root = tmp_path_factory.mktemp("repo")
    (root / "services" / "auth").mkdir(parents=True)
    (root / "services" / "auth" / "middleware.py").write_text(
        "TOKEN_TTL_SECONDS = 3600\n\ndef authenticate(request):\n    return _decode_token(request)\n\ndef _decode_token(t):\n    return t\n" + "# pad\n" * 40, encoding="utf-8")
    (root / "README.md").write_text("# demo\n", encoding="utf-8")
    return cm.RepoIndex(root)


def bad(text, repo):
    return [(u["kind"], u["ref"]) for u in cm.check_answer(text, repo)["unsupported"]]


def test_real_file_by_full_path_and_by_basename_is_supported(repo):
    assert bad("See services/auth/middleware.py and also middleware.py.", repo) == []


def test_invented_file_is_flagged(repo):
    assert bad("Look in docs/api.md for details.", repo) == [("file", "docs/api.md")]
    assert bad("It lives in authenticate.py.", repo) == [("file", "authenticate.py")]


def test_attribute_access_that_looks_like_a_file_is_not_a_file_claim(repo):
    assert bad("It calls request.json and then response.json.", repo) == []


def test_line_range_inside_the_file_is_accepted_beyond_the_end_is_flagged(repo):
    assert bad("`services/auth/middleware.py`: [3-5]", repo) == []
    flagged = bad("services/auth/middleware.py lines 10-900", repo)
    assert flagged and flagged[0][0] == "lines"


def test_existing_symbol_ok_invented_symbol_flagged(repo):
    assert bad("`authenticate()` calls `_decode_token()` and uses `TOKEN_TTL_SECONDS`.", repo) == []
    assert bad("It then calls `get_invoice()`.", repo) == [("symbol", "get_invoice")]


def test_leading_underscore_difference_is_tolerated(repo):
    assert bad("`decode_token()` parses it.", repo) == []


def test_vocabulary_and_builtins_and_plain_words_are_not_claims(repo):
    assert bad("A `GET` or `POST` with a `JWT`, using `isinstance()` and `pytest`; the `admin` role.", repo) == []


def test_tests_the_model_writes_are_not_claims_about_the_repo(repo):
    assert bad("def `test_authenticate_missing_token()` covers it.", repo) == []


def test_answer_with_no_references_has_zero_refs(repo):
    res = cm.check_answer("It validates the header and returns the user.", repo)
    assert res["refs"] == 0 and res["unsupported"] == []


def test_each_reference_is_counted_once(repo):
    res = cm.check_answer("`get_invoice()` ... `get_invoice()` ... docs/api.md and docs/api.md", repo)
    assert res["refs"] == 2 and len(res["unsupported"]) == 2


def test_memory_parsing_and_percentiles():
    assert cm.parse_mem_gib("3.372GiB / 7.381GiB") == pytest.approx(3.372)
    assert cm.parse_mem_gib("512MiB / 1GiB") == pytest.approx(0.5)
    assert cm.parse_mem_gib("n/a") is None
    assert cm.percentile([1, 2, 3, 4, 100], 0.95) == 100
    assert cm.percentile([], 0.5) == 0.0
