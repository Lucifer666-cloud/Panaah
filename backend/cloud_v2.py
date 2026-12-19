"""EXERCISE ONLY — API Gateway HTTP API v2 integration.

Gateway verifies JWT signatures, issuer, audience, lifetime and scope.
This handler trusts only the Gateway-injected claims, checks token type
and coordinator membership, and never decodes an unverified bearer token.
Public direct Lambda invocation must remain disabled.
"""
import base64
import binascii
import json
import os
from pathlib import Path

from api_v2 import MAX_BODY, ROUTES, InvalidInput, decode_json, dispatch, error, validate
from dynamo_storage import DynamoStoredSession, DynamoUnavailable

COORDINATOR_GROUP = "coordinators"
ACCESS_SCOPE = "aws.cognito.signin.user.admin"


def baseline():
    packaged = Path(__file__).with_name("scenario.json")
    source = packaged if packaged.is_file() else Path(__file__).resolve().parents[1] / "frontend/public/scenario.json"
    return json.loads(source.read_text(encoding="utf-8"))


def _response(status, data):
    headers = {"content-type": "application/json", "cache-control": "no-store",
               "x-content-type-options": "nosniff"}
    if status == 401:
        headers["www-authenticate"] = "Bearer"
    return {"statusCode": status, "headers": headers,
            "body": json.dumps(data, ensure_ascii=True, allow_nan=False),
            "isBase64Encoded": False}


def _failure(status):
    data = error(status)
    if status == 401:
        data["error"]["message"] = "A valid coordinator access token is required."
    elif status == 403:
        data["error"]["message"] = "Coordinator access or origin is not permitted."
    return _response(status, data)


def _coordinator_only(value):
    # This demo has exactly one group. Accept the exact single-group forms
    # (JWT array or Gateway's string form); fail closed for any other value.
    # No substring matching and no roles taken from request JSON/headers.
    return value == [COORDINATOR_GROUP] or (
        isinstance(value, str) and value in (
            COORDINATOR_GROUP, "[coordinators]", '["coordinators"]'
        )
    )


def _authorize(context, config):
    jwt = context.get("authorizer", {})
    if not isinstance(jwt, dict):
        return 401
    jwt = jwt.get("jwt", {})
    if not isinstance(jwt, dict):
        return 401
    claims = jwt.get("claims")
    if not isinstance(claims, dict):
        return 401
    sub = claims.get("sub")
    if (claims.get("token_use") != "access"
            or claims.get("iss") != config["issuer"]
            or claims.get("client_id") != config["client_id"]
            or not isinstance(sub, str) or not sub.strip()):
        return 401
    scope = claims.get("scope", "")
    if not isinstance(scope, str) or ACCESS_SCOPE not in scope.split():
        return 403
    return 200 if _coordinator_only(claims.get("cognito:groups")) else 403


def _headers(event):
    values = event.get("headers") or {}
    if not isinstance(values, dict):
        raise InvalidInput("Invalid headers")
    result = {}
    for name, value in values.items():
        if not isinstance(name, str) or not isinstance(value, str) or name.lower() in result:
            raise InvalidInput("Invalid headers")
        result[name.lower()] = value
    return result


def _body(event, method, headers):
    data = event.get("body")
    encoded = event.get("isBase64Encoded", False)
    if type(encoded) is not bool:
        raise InvalidInput("Invalid encoding flag")
    if method == "GET":
        if data not in (None, "") or encoded:
            raise InvalidInput("GET has no request body")
        return None
    content_type = headers.get("content-type", "").lower()
    parts = [part.strip() for part in content_type.split(";")]
    if parts not in (["application/json"], ["application/json", "charset=utf-8"]):
        raise InvalidInput("Expected UTF-8 JSON")
    if headers.get("content-encoding", "identity").lower() != "identity":
        raise InvalidInput("Unsupported content encoding")
    if not isinstance(data, str):
        raise InvalidInput("Expected request body")
    try:
        if encoded:
            if len(data) > 4 * ((MAX_BODY + 2) // 3):
                raise InvalidInput("Body too large")
            raw = base64.b64decode(data, validate=True)
        else:
            if len(data) > MAX_BODY:
                raise InvalidInput("Body too large")
            raw = data.encode("utf-8")
    except (UnicodeError, binascii.Error) as exc:
        raise InvalidInput("Invalid request encoding") from exc
    return decode_json(raw)


def handle_http(event, config, store_factory, fixture):
    """Pure request adapter; tests inject a local factory and synthetic context."""
    try:
        if not isinstance(event, dict) or event.get("version") != "2.0":
            return _failure(401)
        context = event.get("requestContext")
        if (not isinstance(context, dict) or context.get("apiId") != config["api_id"]
                or context.get("stage") != "$default"):
            return _failure(401)
        auth = _authorize(context, config)
        if auth != 200:
            return _failure(auth)
        http = context.get("http")
        path = event.get("rawPath")
        if not isinstance(http, dict) or not isinstance(path, str) or not isinstance(http.get("method"), str):
            return _failure(400)
        method = http["method"]
        if path not in ROUTES:
            return _failure(404)
        if method != ROUTES[path]:
            return _failure(405)
        route = method + " " + path
        if (event.get("routeKey") != route or context.get("routeKey") != route
                or http.get("path") != path or event.get("rawQueryString", "")
                or event.get("queryStringParameters")):
            return _failure(400)
        headers = _headers(event)
        if "origin" in headers and headers["origin"] != config["origin"]:
            return _failure(403)
        body = _body(event, method, headers)
        road_ids = frozenset(f"{a}-{b}" for a, b, _ in fixture["edges"])
        if method == "POST":
            validate(path, body, road_ids)
        # No database reads or writes before auth, route and body validation.
        store = store_factory()
        status, data = dispatch(store, path, body, road_ids)
        return _response(status, data)
    except InvalidInput:
        return _failure(400)
    except DynamoUnavailable:
        return _failure(503)
    except Exception:
        return _failure(500)


def _open_store(fixture, initialize=False):
    # Runtime-provided SDK; no boto3 import or credential lookup in offline tests.
    import boto3
    from botocore.config import Config

    client = boto3.client("dynamodb", config=Config(
        connect_timeout=2, read_timeout=3, retries={"total_max_attempts": 1, "mode": "standard"}
    ))
    return DynamoStoredSession(client, os.environ["TABLE"], fixture, initialize=initialize)


def handler(event, context):
    try:
        config = {"api_id": os.environ["API_ID"], "issuer": os.environ["ISSUER"],
                  "client_id": os.environ["CLIENT_ID"], "origin": os.environ["ORIGIN"]}
        fixture = baseline()
        return handle_http(event, config, lambda: _open_store(fixture), fixture)
    except Exception:
        return _failure(500)


def initialize_exercise(event, store_factory):
    """Only a separate IAM-invoked function may run conditional seeding."""
    if event != {"action": "initialize-exercise"}:
        return {"ok": False, **error(400)}
    try:
        snapshot = store_factory().snapshot()
        return {"ok": True, "mode": "EXERCISE", "revision": snapshot["revision"]}
    except DynamoUnavailable:
        return {"ok": False, **error(503)}
    except Exception:
        return {"ok": False, **error(500)}


def initialize_handler(event, context):
    # Never registered as an API route or a Lambda function URL.
    return initialize_exercise(event, lambda: _open_store(baseline(), initialize=True))
