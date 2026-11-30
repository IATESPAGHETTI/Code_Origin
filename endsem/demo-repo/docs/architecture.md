# Demo Service Architecture

This is a small synthetic service used as ChangeGuard's analysis target.

## Modules

- `services/auth/middleware.py` — validates bearer tokens, attaches the
  resolved user to `request.context`, and exposes `require_role` for
  route-level access control.
- `services/api/routes.py` — HTTP route handlers. `get_profile` and
  `list_invoices` call `authenticate()` directly; `delete_account` is
  wrapped with `@require_role("admin")`.
- `tests/auth/test_middleware.py` — unit tests for the auth middleware.

## Known gaps

Authentication currently treats any token not in `_VALID_TOKENS` as
simply "invalid" — there is no distinction between a malformed token,
an expired token, and a revoked token. Callers in `services/api/routes.py`
do not currently handle token expiry at all.
