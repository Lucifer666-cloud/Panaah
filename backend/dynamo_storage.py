"""EXERCISE ONLY: one-item DynamoDB persistence adapter.

The caller injects a low-level DynamoDB client. This module does not import
boto3, configure credentials, connect to AWS, or expose HTTP endpoints.
"""
import json
import re

from session import ExerciseSession, SessionConflict
from storage import _apply

SESSION_ID = "exercise-v2"  # Never collide with v1's "demo" item.
SCHEMA_VERSION = 1
MAX_PAYLOAD_BYTES = 300 * 1024  # Conservative margin under DynamoDB item limit.
TRANSIENT_CODES = frozenset({
    "ProvisionedThroughputExceededException", "ThrottlingException",
    "RequestLimitExceeded", "InternalServerError", "InternalServerErrorException",
    "ServiceUnavailable", "ReplicatedWriteConflictException",
})
COMMAND_FIELDS = {
    "review": {"people"},
    "approve": {"team", "refuge", "request_id"},
    "closure": {"edge_id", "event_id"},
    "advance": {"plan_id", "status"},
}


class DynamoIntegrityError(ValueError):
    """Missing, incompatible or invalid committed session."""


class DynamoUnavailable(RuntimeError):
    """Temporary failure or uncertain write outcome; refresh before retry."""


class DynamoCapacityError(RuntimeError):
    """Exercise history cannot fit in the intentionally bounded item."""


def _json(value):
    return json.dumps(value, sort_keys=True, ensure_ascii=True, allow_nan=False,
                      separators=(",", ":"))


def _unique_object(pairs):
    value = {}
    for key, item in pairs:
        if key in value:
            raise ValueError("Duplicate committed field")
        value[key] = item
    return value


def _reject_constant(_):
    raise ValueError("Invalid committed number")


def _error_code(exc):
    response = getattr(exc, "response", None)
    if isinstance(response, dict) and isinstance(response.get("Error"), dict):
        return response["Error"].get("Code")
    return None


def _translate(exc):
    # No automatic write retry: an error may occur after commit.
    if _error_code(exc) in TRANSIENT_CODES or isinstance(exc, (TimeoutError, ConnectionError)):
        raise DynamoUnavailable("Exercise storage unavailable; refresh state") from exc
    # The optional AWS SDK is only needed by the future caller; recognize
    # its transport exceptions when present without requiring it locally.
    try:
        from botocore.exceptions import (ConnectTimeoutError, ConnectionClosedError,
                                         EndpointConnectionError, ReadTimeoutError)
    except ImportError:
        transport_errors = ()
    else:
        transport_errors = (ConnectTimeoutError, ConnectionClosedError,
                            EndpointConnectionError, ReadTimeoutError)
    if isinstance(exc, transport_errors):
        raise DynamoUnavailable("Exercise storage unavailable; refresh state") from exc
    raise exc


class DynamoStoredSession:
    """Same public storage operations as StoredSession; one synthetic incident.

    initialize=True is an explicit, create-if-absent operation. Normal
    construction and reads fail closed if the committed item is missing.
    """

    def __init__(self, client, table_name, baseline, *, initialize=False):
        if not isinstance(table_name, str) or not table_name.strip():
            raise ValueError("Expected a DynamoDB table name")
        if (not isinstance(baseline, dict) or baseline.get("mode") != "EXERCISE"
                or type(baseline.get("revision")) is not int
                or baseline["revision"] < 1 or baseline.get("incident", {}).get("id") != "I-01"):
            raise ValueError("Expected a versioned synthetic I-01 fixture")
        self.client = client
        self.table_name = table_name
        self._fixture = _json(baseline)
        self._key = {"id": {"S": SESSION_ID}}
        item = self._get()
        if item is None:
            if not initialize:
                raise DynamoIntegrityError("Exercise item missing; explicit initialization required")
            initial = self._item(baseline["revision"], {
                "schema_version": SCHEMA_VERSION, "fixture": json.loads(self._fixture),
                "commands": [],
            })
            # Concurrent initializers cannot replace an existing item.
            self._conditional_put(initial, ConditionExpression="attribute_not_exists(#id)",
                                  ExpressionAttributeNames={"#id": "id"})
            item = self._get()
        self._restore(item)

    def _get(self):
        try:
            response = self.client.get_item(TableName=self.table_name, Key=self._key,
                                            ConsistentRead=True)
        except Exception as exc:
            _translate(exc)
        if not isinstance(response, dict):
            raise DynamoIntegrityError("Invalid storage response")
        return response.get("Item")

    def _conditional_put(self, item, **condition):
        try:
            self.client.put_item(TableName=self.table_name, Item=item, **condition)
        except Exception as exc:
            if _error_code(exc) == "ConditionalCheckFailedException":
                return False
            _translate(exc)
        return True

    def _item(self, revision, record):
        encoded = _json(record)
        if len(encoded.encode("utf-8")) > MAX_PAYLOAD_BYTES:
            raise DynamoCapacityError("Exercise history exceeds bounded item size")
        return {"id": {"S": SESSION_ID}, "revision": {"N": str(revision)},
                "payload": {"S": encoded}}

    def _restore(self, item):
        """Rebuild deterministic state and replay receipts from one snapshot."""
        try:
            if (type(item) is not dict or set(item) != {"id", "revision", "payload"}
                    or item["id"] != self._key["id"]):
                raise ValueError("Invalid item structure")
            if (set(item["revision"]) != {"N"} or set(item["payload"]) != {"S"}
                    or not isinstance(item["revision"]["N"], str)
                    or not re.fullmatch(r"[1-9][0-9]{0,37}", item["revision"]["N"])):
                raise ValueError("Invalid revision attribute")
            head = int(item["revision"]["N"])
            encoded = item["payload"]["S"]
            if not isinstance(encoded, str) or len(encoded.encode("utf-8")) > MAX_PAYLOAD_BYTES:
                raise ValueError("Invalid payload")
            record = json.loads(encoded, object_pairs_hook=_unique_object,
                                parse_constant=_reject_constant)
            if (type(record) is not dict or set(record) != {"schema_version", "fixture", "commands"}
                    or type(record["schema_version"]) is not int
                    or record["schema_version"] != SCHEMA_VERSION
                    or _json(record["fixture"]) != self._fixture
                    or type(record["commands"]) is not list):
                raise ValueError("Incompatible fixture or schema")
            base = json.loads(self._fixture)
            session = ExerciseSession(base)
            current = base["revision"]
            for entry in record["commands"]:
                if (type(entry) is not dict or set(entry) != {"revision", "kind", "args"}
                        or type(entry["revision"]) is not int or entry["revision"] != current + 1
                        or type(entry["kind"]) is not str or entry["kind"] not in COMMAND_FIELDS
                        or type(entry["args"]) is not dict
                        or set(entry["args"]) != COMMAND_FIELDS[entry["kind"]]):
                    raise ValueError("Invalid committed command")
                receipt = _apply(session, entry["kind"], entry["args"], current)
                if receipt["revision"] != entry["revision"]:
                    raise ValueError("Invalid replay revision")
                current += 1
            if head != current:
                raise ValueError("Incomplete exercise history")
            return session, head, record, encoded
        except (ValueError, TypeError, KeyError, AttributeError, StopIteration, RecursionError) as exc:
            # SessionConflict is a ValueError: a replay conflict indicates
            # corrupt committed history, not a conflict with a new request.
            raise DynamoIntegrityError("Invalid committed exercise history") from exc

    def snapshot(self):
        return self._restore(self._get())[0].snapshot()

    def proposals(self):
        return self._restore(self._get())[0].proposals()

    def simulate(self, edits):
        return self._restore(self._get())[0].simulate(edits)

    def _write(self, kind, args, revision):
        session, head, record, encoded = self._restore(self._get())
        receipt = _apply(session, kind, args, revision)
        if receipt["revision"] <= head:
            return receipt  # Exact historical retry; no additional write.
        record["commands"].append({"revision": receipt["revision"], "kind": kind, "args": args})
        next_item = self._item(receipt["revision"], record)
        if self._conditional_put(
            next_item, ConditionExpression="#rev = :expected AND #payload = :previous",
            ExpressionAttributeNames={"#rev": "revision", "#payload": "payload"},
            ExpressionAttributeValues={":expected": {"N": str(head)},
                                       ":previous": {"S": encoded}},
        ):
            return receipt
        # Another writer won. Do not retry the new mutation at a newer revision.
        # A same-ID, same-payload concurrent retry can return the winning
        # historical receipt, even if later revisions have already committed.
        latest, latest_head, _, _ = self._restore(self._get())
        replay = _apply(latest, kind, args, revision)
        if replay["revision"] <= latest_head:
            return replay
        raise SessionConflict("Exercise changed; refresh before trying again")

    def review(self, people, revision):
        return self._write("review", {"people": people}, revision)

    def approve(self, team, refuge, revision, request_id):
        return self._write("approve", {"team": team, "refuge": refuge,
                                      "request_id": request_id}, revision)

    def close_edge(self, edge_id, revision, event_id):
        return self._write("closure", {"edge_id": edge_id, "event_id": event_id}, revision)

    def advance(self, plan_id, status, revision):
        return self._write("advance", {"plan_id": plan_id, "status": status}, revision)
