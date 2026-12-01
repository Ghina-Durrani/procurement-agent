"""Browser-facing protections added to every response or state-changing request (D-011).

1. Origin check (CSRF defence, OWASP "verifying origin with standard headers"): a POST, PUT,
   PATCH or DELETE must come from this site itself or from an origin in CORS_ORIGINS.
   Browsers send `Origin` with every such request, and a page on another site cannot fake it.
   It backs up the SameSite=Strict session cookie. A request without Origin or Referer is
   refused too, so a missing header never counts as permission.
2. Security headers: no MIME sniffing, no framing (clickjacking), no referrer leaks.
"""
from collections.abc import Awaitable, Callable
from urllib.parse import urlsplit

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

from app.core.errors import error_body

SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
ORIGIN_REFUSED = "This request did not come from an allowed page."

_SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
}


def _origin_of(url: str) -> str | None:
    parts = urlsplit(url)
    if not parts.scheme or not parts.netloc:
        return None
    return f"{parts.scheme}://{parts.netloc}".lower()


def _request_origin(request: Request) -> str | None:
    origin = request.headers.get("origin")
    if origin and origin != "null":
        return origin.rstrip("/").lower()
    referer = request.headers.get("referer")
    return _origin_of(referer) if referer else None


def origin_allowed(request: Request, allowed: frozenset[str]) -> bool:
    origin = _request_origin(request)
    if origin is None:
        return False
    host = request.headers.get("host", "").lower()
    # Same origin: the page and the API share scheme and host (Vite proxy, /docs).
    return origin in allowed or origin == f"{request.url.scheme}://{host}"


def install_security(app: FastAPI, allowed_origins: list[str]) -> None:
    allowed = frozenset(o.rstrip("/").lower() for o in allowed_origins)

    @app.middleware("http")
    async def _protect(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        if request.method not in SAFE_METHODS and not origin_allowed(request, allowed):
            response: Response = JSONResponse(
                status_code=403, content=error_body("FORBIDDEN", ORIGIN_REFUSED)
            )
        else:
            response = await call_next(request)
        for name, value in _SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        return response
