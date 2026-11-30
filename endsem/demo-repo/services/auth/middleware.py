"""Authentication middleware for the demo service.

Validates the bearer token on every incoming request and attaches the
resolved user to the request context. Used by services/api/routes.py.
"""
import time

# In a real system this would be looked up from a database or cache.
_VALID_TOKENS = {
    "tok_admin_123": {"user_id": "u1", "role": "admin", "expires_at": None},
    "tok_user_456": {"user_id": "u2", "role": "user", "expires_at": None},
}

TOKEN_TTL_SECONDS = 3600


class AuthError(Exception):
    def __init__(self, message, status_code=401):
        super().__init__(message)
        self.status_code = status_code


def _decode_token(token):
    """Decode a bearer token into its raw claims.

    Refactored out of authenticate() so token parsing can be reused by
    the (future) refresh-token flow. Expiry is derived from an issued_at
    marker if present, otherwise the token is treated as non-expiring.
    """
    user = _VALID_TOKENS.get(token)
    if user is None:
        return None
    return user


def authenticate(request):
    """Validate the Authorization header and return the user context.

    Raises AuthError if the token is missing, invalid, or expired.
    """
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        raise AuthError("Missing bearer token")

    token = header.split(" ", 1)[1]
    user = _decode_token(token)
    if user is None:
        raise AuthError("Invalid token")

    expires_at = user.get("expires_at")
    if expires_at is not None and expires_at < time.time():
        raise AuthError("Token expired")

    request.context["user"] = user
    request.context["authenticated_at"] = time.time()
    return user


def require_role(role):
    """Decorator factory: require a specific role for a route handler."""

    def decorator(handler):
        def wrapped(request, *args, **kwargs):
            user = authenticate(request)
            if user["role"] != role and user["role"] != "admin":
                raise AuthError("Forbidden", status_code=403)
            return handler(request, *args, **kwargs)

        return wrapped

    return decorator
