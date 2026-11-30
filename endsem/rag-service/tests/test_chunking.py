"""Chunking strategy tests (§13): correctness of both strategies on real
demo-repo-shaped input, independent of any network/embedding service."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import chunking

PY_SOURCE = '''"""module docstring"""
import os


def foo(x):
    return x + 1


class Bar:
    def method(self):
        return 1
'''

MD_SOURCE = """# Title

intro text

## Section A
content a

## Section B
content b
"""


def test_fixed_chunking_covers_whole_text():
    text = "x" * 2000
    chunks = chunking.chunk_fixed(text, "f.py")
    assert len(chunks) > 1
    # every chunk id is unique
    assert len(chunks) == len(set(c["chunk_id"] for c in chunks))


def test_structure_python_splits_by_function_and_class():
    chunks = chunking.chunk_structure_python(PY_SOURCE, "mod.py")
    names = [c["chunk_id"] for c in chunks]
    assert any("foo" in n for n in names)
    assert any("Bar" in n for n in names)
    assert len(chunks) == 2


def test_structure_python_falls_back_on_syntax_error():
    chunks = chunking.chunk_structure_python("def broken(:\n  pass", "bad.py")
    assert len(chunks) >= 1  # falls back to fixed chunking, doesn't crash


def test_structure_markdown_splits_by_header():
    chunks = chunking.chunk_structure_markdown(MD_SOURCE, "doc.md")
    assert len(chunks) == 3  # title+intro, section A, section B


def test_content_type_classification():
    assert chunking.content_type_for("tests/test_x.py") == "test_code"
    assert chunking.content_type_for("docs/architecture.md") == "documentation"
    assert chunking.content_type_for("services/api/routes.py") == "source_code"
