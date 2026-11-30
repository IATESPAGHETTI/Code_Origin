"""Two chunking strategies compared by /evaluate/chunking and the
/evaluation frontend page, per spec section 13.

Strategy A (fixed): fixed-size character windows with overlap. Cheap,
language-agnostic, but can split a function in half.

Strategy B (structure): AST-aware for Python (function/class boundaries)
and header-aware for Markdown docs. More expensive to compute, keeps
semantically whole units together.
"""
import ast
import os

FIXED_CHUNK_SIZE = 800
FIXED_CHUNK_OVERLAP = 150


def chunk_fixed(text: str, path: str):
    chunks = []
    start = 0
    n = len(text)
    idx = 0
    while start < n:
        end = min(start + FIXED_CHUNK_SIZE, n)
        chunks.append({
            "chunk_id": f"{path}::fixed::{idx}",
            "text": text[start:end],
            "path": path,
            "line_range": None,
            "strategy": "fixed",
        })
        idx += 1
        if end == n:
            break
        start = end - FIXED_CHUNK_OVERLAP
    return chunks


def chunk_structure_python(text: str, path: str):
    """Split a Python source file into function/class-level chunks using
    the stdlib ast module. Falls back to fixed chunking on a parse error
    (e.g. the file is intentionally invalid mid-refactor)."""
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return chunk_fixed(text, path)

    lines = text.splitlines()
    chunks = []
    top_level_nodes = [
        n for n in tree.body
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef))
    ]
    if not top_level_nodes:
        return chunk_fixed(text, path)

    for node in top_level_nodes:
        start_line = node.lineno
        end_line = getattr(node, "end_lineno", start_line)
        snippet = "\n".join(lines[start_line - 1:end_line])
        chunks.append({
            "chunk_id": f"{path}::{node.name}::{start_line}-{end_line}",
            "text": snippet,
            "path": path,
            "line_range": f"{start_line}-{end_line}",
            "strategy": "structure",
        })
    return chunks


def chunk_structure_markdown(text: str, path: str):
    """Split markdown by top-level (##) headers, keeping each section whole."""
    lines = text.splitlines()
    sections = []
    current = []
    current_start = 1
    for i, line in enumerate(lines, start=1):
        if line.startswith("#") and current:
            sections.append((current_start, i - 1, "\n".join(current)))
            current = []
            current_start = i
        current.append(line)
    if current:
        sections.append((current_start, len(lines), "\n".join(current)))

    chunks = []
    for idx, (s, e, body) in enumerate(sections):
        if not body.strip():
            continue
        chunks.append({
            "chunk_id": f"{path}::section::{idx}::{s}-{e}",
            "text": body,
            "path": path,
            "line_range": f"{s}-{e}",
            "strategy": "structure",
        })
    return chunks or chunk_fixed(text, path)


def chunk_file(path: str, text: str, strategy: str):
    if strategy == "fixed":
        return chunk_fixed(text, path)
    if path.endswith(".py"):
        return chunk_structure_python(text, path)
    if path.endswith(".md"):
        return chunk_structure_markdown(text, path)
    return chunk_fixed(text, path)


def content_type_for(path: str) -> str:
    if "test" in path.lower():
        return "test_code"
    if path.endswith(".md") or "docs/" in path:
        return "documentation"
    if path.endswith(".py"):
        return "source_code"
    return "other"


def walk_repo(repo_path: str):
    for root, dirs, files in os.walk(repo_path):
        dirs[:] = [d for d in dirs if d != ".git"]
        for fname in files:
            if not (fname.endswith(".py") or fname.endswith(".md")):
                continue
            full = os.path.join(root, fname)
            rel = os.path.relpath(full, repo_path).replace("\\", "/")
            try:
                with open(full, "r", encoding="utf-8") as f:
                    text = f.read()
            except OSError:
                continue
            yield rel, text
