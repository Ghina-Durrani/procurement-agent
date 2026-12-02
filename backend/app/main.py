"""FastAPI entry point for Module 1 (Requirement Extraction)."""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.audit import router as audit_router
from app.api.v1.auth import router as auth_router
from app.api.v1.requests import router as requests_router
from app.api.v1.reviews import router as reviews_router
from app.config import get_settings
from app.core.errors import install_error_handlers
from app.core.security import install_security


def create_app() -> FastAPI:
    settings = get_settings()
    is_dev = settings.app_env == "development"

    app = FastAPI(
        title="Procurement Agent - Module 1",
        version="0.1.0",
        # Interactive API pages are shown only in development.
        docs_url="/docs" if is_dev else None,
        redoc_url=None,
        openapi_url="/openapi.json" if is_dev else None,
    )

    @app.get("/health")
    def health() -> dict[str, str]:
        # Says nothing about internals; only that the app is running.
        return {"status": "ok"}

    # Origin check for state-changing calls and security headers (D-011).
    install_security(app, settings.cors_origins)
    # Only the listed browser origins may call the API (Q-003). The browser app reaches the
    # API through the Vite proxy (same origin), so credentials are never allowed cross-origin.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Content-Type"],
    )
    install_error_handlers(app)
    app.include_router(auth_router, prefix="/api/v1")
    app.include_router(requests_router, prefix="/api/v1")
    app.include_router(reviews_router, prefix="/api/v1")
    app.include_router(audit_router, prefix="/api/v1")
    return app


app = create_app()