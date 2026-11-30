"""The generate-tests reply formatter: no Discord, no network."""
import tests_format as tf

GOOD = "import pytest\n\nROOT = Path(__file__).resolve().parents[1]\n\ndef test_a():\n    assert True\n"
BAD = "def test_b(:\n    pass\n"


def reply(*c):
    return {"pr_id": "1", "candidates": list(c)}


def cand(path, code, compiles=True, covers=None):
    return {"file_path": path, "code": code, "compiles": compiles, "covers": covers or [], "model_used": "deepseek-chat"}


def test_summary_counts_and_flags_non_compiling_files():
    p = tf.pages("1", reply(cand("tests/a.py", GOOD, covers=["ports"]), cand("tests/b.py", BAD, compiles=False)))
    assert p[0][0] == "Generated tests for PR 1"
    s = p[0][1]
    assert "**2** file(s) generated, **1** compile" in s and "✅ `tests/a.py`" in s and "❌ `tests/b.py`" in s
    assert "will not be committed" in s and "covers: ports" in s and "deepseek-chat" in s and "need review" in s


def test_each_file_is_fenced_so_dunder_file_survives():
    p = tf.pages("1", reply(cand("tests/a.py", GOOD)))
    assert len(p) == 2 and p[1][1].count("```") == 2 and "```python\n" in p[1][1] and "__file__" in p[1][1]


def test_stray_fence_in_code_cannot_close_ours():
    p = tf.pages("1", reply(cand("tests/a.py", 'x = """\n```\n"""\n')))
    assert p[1][1].count("```") == 2


def test_long_file_is_cut_to_fit_one_embed():
    p = tf.pages("1", reply(cand("tests/a.py", "x = 1\n" * 5000)))
    assert len(p[1][1]) <= 4096 and "cut" in p[1][1]


def test_empty_or_odd_replies_do_not_crash():
    assert "no test files" in tf.pages("7", {"pr_id": "7", "candidates": []})[0][1]
    assert "no test files" in tf.pages("7", "plain text")[0][1]
    assert "no test files" in tf.pages("7", None)[0][1]


def test_missing_compiles_flag_is_worked_out_from_the_code():
    c = {"file_path": "t.py", "code": BAD}
    assert "**0** compile" in tf.pages("1", {"candidates": [c]})[0][1]
    assert tf.compiles(GOOD) and not tf.compiles(BAD)


def test_long_covers_list_is_shortened():
    s = tf.pages("1", reply(cand("tests/a.py", GOOD, covers=[f"f{i}.py" for i in range(40)])))[0][1]
    assert "f0.py, f1.py, f2.py +37 more" in s and "f39.py" not in s and len(s) < 600
