"""Contract v2 request validation and dispatch. EXERCISE ONLY.

No sockets, cloud services or credentials in this module. HTTP access is
gated separately by local_v2.py, before calling dispatch().
"""
import json
import sqlite3

from dynamo_storage import DynamoUnavailable
from session import SessionConflict

ROUTES = {
    "/v2/state": "GET",
    "/v2/incidents/review": "POST",
    "/v2/proposals": "GET",
    "/v2/plans/approve": "POST",
    "/v2/events": "POST",
    "/v2/simulate": "POST",
    "/v2/plans/status": "POST",
}
FIELDS = {
    "/v2/incidents/review": {"incidentId", "people", "revision"},
    "/v2/plans/approve": {"incidentId", "team", "refuge", "revision", "requestId"},
    "/v2/events": {"eventId", "edgeId", "status", "revision"},
    "/v2/simulate": {"revision", "edits"},
    "/v2/plans/status": {"planId", "status", "revision"},
}
# Browser transport allowlist, shared by loopback and API Gateway.
# Idempotency-Key is accepted for UI compatibility only; requestId/eventId
# in the validated JSON body remain the only persisted replay identifiers.
CORS_HEADERS = ("Authorization", "Content-Type", "Idempotency-Key")
MAX_BODY = 2048
ERRORS = {
    400: ("INVALID_INPUT", "Check request against exercise contract v2."),
    401: ("UNAUTHORIZED", "A valid local operator token is required."),
    403: ("FORBIDDEN", "This origin or host is not permitted."),
    404: ("NOT_FOUND", "Unknown exercise endpoint."),
    405: ("METHOD_NOT_ALLOWED", "Use the method defined for this endpoint."),
    409: ("CONFLICT", "Refresh current exercise state and review the action."),
    500: ("INTERNAL_ERROR", "Exercise storage or server integrity failure."),
    503: ("UNAVAILABLE", "Exercise storage temporarily unavailable."),
}


class InvalidInput(ValueError):
    """Only request validation raises this; storage failures are not 400s."""


def error(status):
    code, message = ERRORS[status]
    return {"mode": "EXERCISE", "error": {"code": code, "message": message}}


def _object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise InvalidInput("Duplicate JSON key")
        result[key] = value
    return result


def _constant(_):
    raise InvalidInput("Nonfinite JSON number")


def decode_json(raw):
    if not isinstance(raw, bytes) or not 0 < len(raw) <= MAX_BODY:
        raise InvalidInput("Invalid body size")
    try:
        value = json.loads(raw.decode("utf-8"), object_pairs_hook=_object,
                           parse_constant=_constant)
    except (ValueError, RecursionError) as exc:
        raise InvalidInput("Invalid JSON") from exc
    if type(value) is not dict:
        raise InvalidInput("Expected JSON object")
    return value


def _identifier(value):
    if type(value) is not str or not value.strip() or len(value) > 100:
        raise InvalidInput("Invalid identifier")
    try:
        value.encode("utf-8")
    except UnicodeError as exc:
        raise InvalidInput("Invalid Unicode identifier") from exc


def _people(value):
    if type(value) is not int or not 1 <= value <= 100:
        raise InvalidInput("Invalid people")


def _edits(edits, road_ids):
    if type(edits) is not dict or set(edits) - {"close", "people", "removeTeam", "openJ"}:
        raise InvalidInput("Invalid simulation fields")
    if "close" in edits:
        closed = edits["close"]
        if type(closed) is not list or any(
            type(edge) is not str or edge not in road_ids for edge in closed
        ):
            raise InvalidInput("Invalid road ID")
    if "people" in edits:
        _people(edits["people"])
    if "removeTeam" in edits and edits["removeTeam"] not in (None, "Alpha", "Bravo"):
        raise InvalidInput("Invalid team")
    if "openJ" in edits and type(edits["openJ"]) is not bool:
        raise InvalidInput("Invalid openJ flag")


def validate(path, body, road_ids):
    if type(body) is not dict or set(body) != FIELDS[path]:
        raise InvalidInput("Required fields must match contract")
    if type(body["revision"]) is not int or body["revision"] <= 0:
        raise InvalidInput("Invalid revision")
    if "incidentId" in body and body["incidentId"] != "I-01":
        raise InvalidInput("Unknown incident")
    if path == "/v2/incidents/review":
        _people(body["people"])
    elif path == "/v2/plans/approve":
        for field in ("team", "refuge", "requestId"):
            _identifier(body[field])
    elif path == "/v2/events":
        _identifier(body["edgeId"])
        _identifier(body["eventId"])
        if body["edgeId"] not in road_ids or body["status"] != "CLOSED":
            raise InvalidInput("Unsupported road event")
    elif path == "/v2/simulate":
        _edits(body["edits"], road_ids)
    elif path == "/v2/plans/status":
        _identifier(body["planId"])
        if body["status"] not in ("CONTACTED", "ARRIVED"):
            raise InvalidInput("Invalid plan status")


def dispatch(store, path, body, road_ids):
    """Return (status, JSON object) after HTTP auth and method validation."""
    try:
        if path == "/v2/state":
            result = store.snapshot()
        elif path == "/v2/proposals":
            result = {**store.proposals(), "mode": "EXERCISE"}
        else:
            validate(path, body, road_ids)
            rev = body["revision"]
            if path == "/v2/incidents/review":
                result = store.review(body["people"], rev)
            elif path == "/v2/plans/approve":
                result = store.approve(body["team"], body["refuge"], rev, body["requestId"])
            elif path == "/v2/events":
                result = store.close_edge(body["edgeId"], rev, body["eventId"])
            elif path == "/v2/simulate":
                result = store.simulate(body["edits"])
                # The planner reads a consistent snapshot in StoredSession.
                # Compare the result's revision, not a second, racing read.
                if result["revision"] != rev:
                    raise SessionConflict("Stale simulation")
            elif path == "/v2/plans/status":
                result = store.advance(body["planId"], body["status"], rev)
            else:
                raise RuntimeError("Unmapped route")
        return 200, result
    except InvalidInput:
        return 400, error(400)
    except SessionConflict:
        return 409, error(409)
    except DynamoUnavailable:
        return 503, error(503)
    except sqlite3.Error as exc:
        # Compare the base code, including extended SQLite error codes.
        code = getattr(exc, "sqlite_errorcode", 0) or 0
        transient = {
            sqlite3.SQLITE_BUSY, sqlite3.SQLITE_LOCKED, sqlite3.SQLITE_CANTOPEN,
            sqlite3.SQLITE_IOERR, sqlite3.SQLITE_READONLY, sqlite3.SQLITE_FULL,
        }
        status = 503 if (code & 0xff) in transient else 500
        return status, error(status)
    except Exception:
        # No raw exceptions, paths, SQL or user-controlled values in responses.
        return 500, error(500)
