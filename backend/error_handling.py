"""Central error handling: users see clear messages, never stack traces or internal details.

* Unexpected exceptions  -> 500 with a friendly message and an error id; full traceback is logged.
* HTTPException 5xx      -> friendly message for that status; the original detail is logged.
* HTTPException 4xx      -> the message is kept when it is written for users (validation, "not
                            found", permissions). Messages that leak internals (exception text,
                            AI provider errors, file paths, database errors) are replaced.
* Request validation     -> "Please check <field>: <reason>" instead of Pydantic's raw list.
Outside production the original detail is also returned as `debug` to help development.
"""
import logging
import re
import uuid

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("talentverify.errors")

STATUS_MESSAGES = {
    400: "This request could not be processed. Please check your input and try again.",
    401: "Please sign in to continue.",
    403: "You don't have permission to do this.",
    404: "We couldn't find what you were looking for.",
    405: "This action isn't supported.",
    408: "The request took too long. Please try again.",
    409: "This conflicts with existing data. Please refresh and try again.",
    413: "The file is too large.",
    415: "This file type isn't supported.",
    422: "Some details are missing or invalid. Please check and try again.",
    429: "Too many attempts. Please wait a moment and try again.",
    500: "Something went wrong on our side. Please try again in a moment.",
    502: "A service we depend on didn't respond correctly. Please try again in a moment.",
    503: "The service is temporarily unavailable. Please try again in a moment.",
    504: "The request timed out. Please try again in a moment.",
}

# Context-specific wording for errors raised while talking to AI / external services
CONTEXT_MESSAGES = (
    ("cv", "We couldn't read all the details from your CV right now. Please try again, or add your details manually on your profile."),
    ("skill", "We couldn't analyse the skills right now. Please try again in a moment."),
    ("github", "We couldn't reach GitHub right now. Please try again in a moment."),
    ("linkedin", "We couldn't reach LinkedIn right now. Please try again in a moment."),
    ("email", "We couldn't send the email right now. Please try again in a moment."),
)

_TECHNICAL = re.compile(
    r"traceback|exception|errno|\b\w+error\b|nonetype|object has no attribute|invalid literal|"
    r"keyerror|indexerror|typeerror|valueerror|attributeerror|pymongo|mongodb|bson|serverselection|"
    r"gemini|openai|api[ _-]?key|quota|location is not supported|resource_exhausted|"
    r"permission_denied|unauthenticated|ssl|certificate|urlopen|connection (?:refused|reset|aborted)|"
    r"timed out|http \d{3}|status code|json|decode|utf-?8|\.py\b|/opt/|[a-z]:\\\\|site-packages|"
    r"<[a-z]+[ >]|\{['\"]|\bnull\b|undefined",
    re.IGNORECASE,
)


def looks_technical(message: str) -> bool:
    return bool(_TECHNICAL.search(message or ""))


def _context_message(text: str):
    lowered = (text or "").casefold()
    for key, message in CONTEXT_MESSAGES:
        if key in lowered:
            return message
    return None


def friendly_detail(status: int, detail) -> str:
    """The message a user should see for this status and original detail."""
    text = detail if isinstance(detail, str) else ""
    if status >= 500:
        return _context_message(text) or STATUS_MESSAGES.get(status, STATUS_MESSAGES[500])
    if not text.strip():
        return STATUS_MESSAGES.get(status, STATUS_MESSAGES[400])
    if looks_technical(text):
        return _context_message(text) or STATUS_MESSAGES.get(status, STATUS_MESSAGES[400])
    return text.strip()


def _field_name(location) -> str:
    parts = [str(p) for p in location if p not in ("body", "query", "path", "data") and not isinstance(p, int)]
    name = parts[-1] if parts else "a field"
    return re.sub(r"(?<!^)(?=[A-Z])", " ", name).replace("_", " ").strip().lower()


def install_error_handlers(app: FastAPI, is_production: bool) -> None:
    def respond(status: int, message: str, original=None, error_id=None, headers=None):
        body = {"detail": message}
        if error_id:
            body["error_id"] = error_id
        if not is_production and original is not None and original != message:
            body["debug"] = original
        return JSONResponse(status_code=status, content=body, headers=headers)

    @app.exception_handler(StarletteHTTPException)
    async def http_error(request: Request, exc: StarletteHTTPException):
        message = friendly_detail(exc.status_code, exc.detail)
        error_id = None
        if exc.status_code >= 500 or message != exc.detail:
            error_id = uuid.uuid4().hex[:10]
            logger.warning("HTTP %s on %s %s [%s]: %s", exc.status_code, request.method, request.url.path, error_id, exc.detail)
        return respond(exc.status_code, message, exc.detail, error_id, getattr(exc, "headers", None))

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, exc: RequestValidationError):
        problems = []
        for item in exc.errors()[:3]:
            field = _field_name(item.get("loc") or [])
            reason = "is required" if item.get("type") == "missing" else "is not valid"
            problems.append(f"{field} {reason}")
        message = ("Please check: " + "; ".join(problems) + ".") if problems else STATUS_MESSAGES[422]
        return respond(422, message[:1].upper() + message[1:], str(exc.errors())[:500])

    @app.exception_handler(Exception)
    async def unexpected_error(request: Request, exc: Exception):
        error_id = uuid.uuid4().hex[:10]
        logger.exception("Unhandled error on %s %s [%s]", request.method, request.url.path, error_id)
        return respond(500, STATUS_MESSAGES[500] + f" (Reference: {error_id})", f"{type(exc).__name__}: {exc}", error_id)
