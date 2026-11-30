# What Kiran actually wants — plain explanation

## The mistake everyone made

Every group (including this one, until now) ran the models and reported one
number: "Model A scored 85% overall." Kiran is explicitly saying **that
number is not the point.** The point is: **different models are good at
different kinds of software-engineering tasks**, and the assignment exists to
prove that with real evidence, not a single blended score.

## The actual ask

Take the **same set of questions/tasks**, run them through **every model**,
but instead of one accuracy number, split the questions into **7 categories**
and compare models **within each category separately**:

| Category | What it's really testing | Example from our dataset |
|---|---|---|
| Explanation | Can the model describe what code *does*? | "What does `authenticate()` do?" |
| Code Retrieval | Can it find the *right file/location* for a concept? | "Which file handles authentication?" |
| Dependency Understanding | Does it track *what imports/calls what*? | "Which files import `middleware.py`?" |
| Bug Analysis | Can it spot a real defect from context? | "What could cause an expired token to be silently accepted?" |
| Code Generation | Can it *write working code*, not just describe it? | "Write a pytest test for X" |
| Refactoring | Can it suggest a *concrete improvement*, grounded in the code? | "Suggest a fix so TTL is enforced" |
| RAG based Question | Can it answer from *retrieved documentation*, not source code? | "What does the architecture doc say about known gaps?" |

For each category, you pick the metric that actually makes sense for that
task — you don't use the same yardstick everywhere:

| Category | Right metric(s) |
|---|---|
| Explanation | Correctness, Relevance |
| Code Retrieval | Retrieval precision@k, Correctness |
| Dependency Understanding | Correctness, Hallucination rate (easy to invent a fake dependency) |
| Bug Analysis | Correctness, Relevance (did it find the *real* bug, not a plausible-sounding fake one?) |
| Code Generation | **Test-pass rate** (does the generated test actually run and pass?), latency |
| Refactoring | Correctness/quality of the suggestion (needs human judgment) |
| RAG based Question | Retrieval quality + hallucination rate (did it stick to what the doc actually says?) |

Then the deliverable is a set of answers like:

> "For Explanation, codellama:7b wins on correctness with zero fabricated
> citations, while llama2 makes up specific line numbers. For Code
> Retrieval, codellama:7b is again strongest (0.92 vs 0.83 vs 0.25). For
> Code Generation, we'd expect starcoder2:3b's speed advantage to matter
> more since test-pass is binary and less sensitive to prose quality —
> untested so far."

**Not**: "codellama:7b = 78% average, llama2 = 71% average, starcoder2:3b = 54% average."

## Why this matters for grading

A single overall number hides the actually useful engineering insight: *which
model you'd pick depends on the task.* You might use a fast, less
articulate model for retrieval-heavy autocomplete, and a slower, more
careful model for bug analysis or refactoring suggestions. That
task-dependent recommendation **is** the deliverable — the category
breakdown is what makes the comparison mean something instead of being
"vibes with a percentage attached."

## Where this project stands against that ask

See [`CATEGORY_COMPARISON.md`](CATEGORY_COMPARISON.md) in this same folder —
it already has category names that map onto Kiran's 7 (plus one extra), a
real per-model comparison for the 2 categories that have complete data, and
an honest list of the 5 categories still needing the same treatment.
