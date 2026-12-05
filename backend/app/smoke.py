"""Smoke test: a quick check that the running app works, for example on the morning of a demo.

Run from backend/ while the database, the API and the Vite dev server are running:

    python -m app.smoke                  # read-only: adds nothing to the database except sign-ins
    python -m app.smoke --with-request   # also submits one request (dev case EV-005)

It goes through the Vite proxy, as the browser does, so it checks the whole chain. The
password comes from DEMO_USER_PASSWORD in .env and is never printed. No wrong-password
attempts are made, so it can never lock an account (D-011).
"""

import argparse
import sys
import time

import httpx

from app.config import get_settings

APP = "http://localhost:5173"
API = f"{APP}/api/v1"
BACKEND_HEALTH = "http://127.0.0.1:8000/health"
EMPLOYEE = "demo.employee@example.test"
MANAGER = "demo.manager@example.test"
SENIOR = "demo.senior.manager@example.test"
# A dev case the fake AI knows; a clear, low-cost request that policy approves.
SAMPLE_REQUEST = (
    "Order 3 boxes of whiteboard markers (Rs 1,800 total) for the training room, "
    "current ones have dried out."
)

results: list[tuple[bool, str]] = []


def check(ok: bool, label: str) -> bool:
    results.append((ok, label))
    print(f"  {'PASS' if ok else 'FAIL'}  {label}")
    return ok


def client() -> httpx.Client:
    # The Origin header is what a browser sends; the API refuses POSTs without it.
    return httpx.Client(base_url=API, headers={"Origin": APP}, timeout=60)


def sign_in(c: httpx.Client, email: str, password: str) -> bool:
    r = c.post("/auth/login", json={"email": email, "password": password})
    return check(r.status_code == 200, f"sign in as {email.split('@')[0]}")


def run(with_request: bool) -> int:
    secret = get_settings().demo_user_password
    if secret is None:
        print("DEMO_USER_PASSWORD is not set in .env")
        return 2
    password = secret.get_secret_value()
    started = time.monotonic()

    print("1. Servers")
    try:
        check(
            httpx.get(BACKEND_HEALTH, timeout=5).status_code == 200, "backend /health"
        )
        page = httpx.get(APP, timeout=5)
        check(
            page.status_code == 200 and 'id="root"' in page.text, "frontend page loads"
        )
    except httpx.HTTPError as exc:
        check(False, f"servers reachable ({type(exc).__name__})")
        return report(started)

    print("2. Security")
    with client() as anon:
        check(anon.get("/me").status_code == 401, "no sign-in -> /me refused (401)")
        r = anon.post("/auth/logout", headers={"Origin": "http://evil.example"})
        check(r.status_code == 403, "POST from a foreign website refused (403)")

    print("3. Employee")
    with client() as emp:
        if sign_in(emp, EMPLOYEE, password):
            cookie = emp.cookies.jar
            check(
                any(k.name.endswith("pa_session") for k in cookie), "session cookie set"
            )
            me = emp.get("/me")
            check(me.status_code == 200 and me.json().get("email") == EMPLOYEE, "/me")
            check(emp.get("/requests/stats").status_code == 200, "dashboard counts")
            check(emp.get("/requests").status_code == 200, "my requests list")
            # By design the queue is filtered by role, so an employee gets an empty list.
            queue = emp.get("/reviews")
            check(
                queue.status_code == 200 and queue.json()["items"] == [],
                "review queue empty",
            )
            check(emp.get("/audit").status_code == 403, "audit log refused (403)")
            if with_request:
                r = emp.post("/requests", json={"message": SAMPLE_REQUEST})
                status = (
                    r.json().get("status") if r.status_code == 201 else r.status_code
                )
                check(status == "APPROVED", f"submit sample request -> {status}")
            check(emp.post("/auth/logout").status_code == 204, "sign out")
            check(emp.get("/me").status_code == 401, "old session no longer works")

    print("4. Reviewers")
    with client() as mgr:
        if sign_in(mgr, MANAGER, password):
            check(mgr.get("/reviews").status_code == 200, "manager review queue")
            mgr.post("/auth/logout")
    with client() as sen:
        if sign_in(sen, SENIOR, password):
            check(sen.get("/audit").status_code == 200, "senior manager audit log")
            sen.post("/auth/logout")

    return report(started)


def report(started: float) -> int:
    failed = [label for ok, label in results if not ok]
    took = time.monotonic() - started
    print(f"\n{len(results) - len(failed)}/{len(results)} passed in {took:.1f}s")
    if failed:
        print("FAILED: " + "; ".join(failed))
        return 1
    print("SMOKE TEST PASSED")
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--with-request", action="store_true", help="also submit one request"
    )
    sys.exit(run(parser.parse_args().with_request))
