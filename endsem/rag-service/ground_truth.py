"""Small ground-truth question set for the retrieval/chunking
evaluation experiments (spec sections 13-14). Kept tiny and specific to
demo-repo so precision@k is meaningful and checkable by hand.
"""

GROUND_TRUTH = [
    {
        "question": "Where is authentication middleware applied?",
        "expected_files": ["services/auth/middleware.py", "services/api/routes.py"],
    },
    {
        "question": "Which route requires the admin role?",
        "expected_files": ["services/api/routes.py"],
    },
    {
        "question": "What is the token expiry TTL?",
        "expected_files": ["services/auth/middleware.py"],
    },
    {
        "question": "Which tests cover the authenticate function?",
        "expected_files": ["tests/auth/test_middleware.py"],
    },
    {
        "question": "What known gaps exist in the auth module?",
        "expected_files": ["docs/architecture.md"],
    },
]
