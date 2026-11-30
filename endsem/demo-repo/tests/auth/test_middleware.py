"""Tests for services.auth.middleware.

NOTE: these tests only cover the happy path and the missing-header case.
They do not cover an invalid/malformed token or an expired token, which
is exactly the gap ChangeGuard's risk analysis should flag on PR #142.
"""
import pytest
from services.auth.middleware import authenticate, AuthError


class FakeRequest:
    def __init__(self, headers):
        self.headers = headers
        self.context = {}


def test_authenticate_valid_token():
    req = FakeRequest({"Authorization": "Bearer tok_admin_123"})
    user = authenticate(req)
    assert user["role"] == "admin"
    assert req.context["user"]["user_id"] == "u1"


def test_authenticate_missing_header():
    req = FakeRequest({})
    with pytest.raises(AuthError):
        authenticate(req)
