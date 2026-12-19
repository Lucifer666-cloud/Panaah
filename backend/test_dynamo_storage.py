"""Offline DynamoDB protocol double; no boto3, credentials, sockets, or AWS.

This deliberately checks the adapter's exact get_item / put_item arguments
and models atomic condition evaluation. It is not an AWS emulator.
"""
import copy
import json
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

import dynamo_storage as dynamo
from api_v2 import dispatch
from session import SessionConflict

ROOT = Path(__file__).resolve().parents[1]
TABLE = "offline-exercise-table"


class FakeClientError(Exception):
    def __init__(self, code):
        self.response = {"Error": {"Code": code}}
        super().__init__(code)


class FakeDynamoClient:
    """A lock models DynamoDB's atomic conditional PutItem for one key."""

    def __init__(self):
        self.items = {}
        self.lock = threading.Lock()
        self.reads = 0
        self.attempts = 0
        self.writes = 0
        self.barrier = None
        self.before_write = None
        self.after_write = None

    def get_item(self, *, TableName, Key, ConsistentRead):
        assert TableName == TABLE and ConsistentRead is True
        assert Key == {"id": {"S": dynamo.SESSION_ID}}
        with self.lock:
            self.reads += 1
            item = self.items.get(Key["id"]["S"])
            return {} if item is None else {"Item": copy.deepcopy(item)}

    def put_item(self, *, TableName, Item, ConditionExpression,
                 ExpressionAttributeNames, ExpressionAttributeValues=None):
        assert TableName == TABLE
        assert set(Item) == {"id", "revision", "payload"}
        assert Item["id"] == {"S": dynamo.SESSION_ID}
        # Force contenders to reach compare-and-swap with the same snapshot.
        with self.lock:
            barrier = self.barrier
        if barrier is not None:
            barrier.wait(timeout=5)
        with self.lock:
            self.attempts += 1
            if self.before_write is not None:
                exc, self.before_write = self.before_write, None
                raise exc
            key = Item["id"]["S"]
            previous = self.items.get(key)
            if ConditionExpression == "attribute_not_exists(#id)":
                assert ExpressionAttributeNames == {"#id": "id"}
                assert ExpressionAttributeValues is None
                allowed = previous is None
            else:
                assert ConditionExpression == "#rev = :expected AND #payload = :previous"
                assert ExpressionAttributeNames == {"#rev": "revision", "#payload": "payload"}
                assert set(ExpressionAttributeValues) == {":expected", ":previous"}
                allowed = (previous is not None
                           and previous["revision"] == ExpressionAttributeValues[":expected"]
                           and previous["payload"] == ExpressionAttributeValues[":previous"])
                assert int(Item["revision"]["N"]) == int(ExpressionAttributeValues[":expected"]["N"]) + 1
            if not allowed:
                raise FakeClientError("ConditionalCheckFailedException")
            self.items[key] = copy.deepcopy(Item)
            self.writes += 1
            if self.after_write is not None:
                exc, self.after_write = self.after_write, None
                raise exc
            return {"ResponseMetadata": {"HTTPStatusCode": 200}}


class DynamoStorageTests(unittest.TestCase):
    def setUp(self):
        self.baseline = json.loads((ROOT / "frontend/public/scenario.json").read_text())
        self.roads = {f"{a}-{b}" for a, b, _ in self.baseline["edges"]}
        self.client = FakeDynamoClient()

    def store(self, *, initialize=False):
        return dynamo.DynamoStoredSession(self.client, TABLE, self.baseline, initialize=initialize)

    def initialize(self):
        return self.store(initialize=True)

    def record(self):
        return copy.deepcopy(self.client.items[dynamo.SESSION_ID])

    def race(self, first, second):
        self.client.barrier = threading.Barrier(2)
        try:
            with ThreadPoolExecutor(max_workers=2) as workers:
                results = [workers.submit(job) for job in (first, second)]
                return [job.result(timeout=10) for job in results]
        finally:
            self.client.barrier = None

    def test_explicit_initialization_does_not_touch_v1(self):
        old = {"id": {"S": "demo"}, "payload": {"S": "v1-fixed-fixture"}}
        self.client.items["demo"] = copy.deepcopy(old)
        with self.assertRaises(dynamo.DynamoIntegrityError):
            self.store()
        self.assertEqual(self.client.writes, 0)
        self.initialize()
        self.initialize()
        self.assertEqual(self.client.writes, 1)
        self.assertEqual(self.client.items["demo"], old)
        self.assertEqual(self.store().snapshot()["revision"], 1)
        self.assertEqual(set(self.client.items), {"demo", dynamo.SESSION_ID})

    def test_competing_initializers_one_write(self):
        results = self.race(self.initialize, self.initialize)
        self.assertEqual(self.client.writes, 1)
        self.assertEqual(self.client.attempts, 2)
        self.assertEqual(results[0].snapshot(), results[1].snapshot())

    def test_all_17_contract_examples_through_dispatch(self):
        self.initialize()
        fixture = json.loads((ROOT / "docs/contract-v2-examples.json").read_text())
        self.assertEqual(len(fixture["sequence"]), 17)
        for entry in fixture["sequence"]:
            with self.subTest(example=entry["name"]):
                # Independent adapter instances share the item, not memory.
                request = entry["request"]
                before = self.client.writes
                status, body = dispatch(self.store(), request["path"], request.get("body"),
                                        self.roads)
                self.assertEqual(status, entry["expectedStatus"])
                self.assertEqual(body, entry["expectedBody"])
                if request["method"] == "GET" or request["path"] == "/v2/simulate":
                    self.assertEqual(self.client.writes, before)
        self.assertEqual(self.client.writes, 7)  # seed + six new mutations
        self.assertEqual(self.client.attempts, 7)
        final = self.store().snapshot()
        self.assertEqual(final["revision"], 7)
        self.assertEqual(len(final["audit"]), 6)
        self.assertEqual(final["plan"]["status"], "COMPLETED")

    def test_competing_approvals_at_same_revision(self):
        self.initialize().review(5, 1)
        first, second = self.store(), self.store()

        def attempt(store, team):
            try:
                return store.approve(team, "Hotel B", 2, "req-" + team)
            except SessionConflict:
                return "CONFLICT"

        results = self.race(lambda: attempt(first, "Alpha"), lambda: attempt(second, "Bravo"))
        self.assertEqual(sum(result == "CONFLICT" for result in results), 1)
        self.assertEqual(self.client.writes, 3)
        self.assertEqual(self.client.attempts, 4)
        state = first.snapshot()
        self.assertEqual(state["revision"], 3)
        self.assertEqual(sum(t["assignment"] is not None for t in state["teams"]), 1)
        hotel = next(r for r in state["refuges"] if r["id"] == "Hotel B")
        self.assertEqual((hotel["free"], hotel["held"]), (3, 5))

    def test_concurrent_identical_approval_returns_same_receipt(self):
        self.initialize().review(5, 1)
        first, second = self.store(), self.store()
        results = self.race(lambda: first.approve("Alpha", "Hotel B", 2, "a"),
                            lambda: second.approve("Alpha", "Hotel B", 2, "a"))
        self.assertEqual(results[0], results[1])
        self.assertEqual(self.client.writes, 3)
        self.assertEqual(self.client.attempts, 4)
        self.assertEqual(first.snapshot()["revision"], 3)

    def test_retries_conflicts_and_failed_replacement(self):
        store = self.initialize()
        store.review(5, 1)
        original = store.approve("Alpha", "Hotel B", 2, "a")
        closure = store.close_edge("K-I", 3, "e")
        before = self.record()
        attempts = self.client.attempts
        self.assertEqual(self.store().approve("Alpha", "Hotel B", 2, "a"), original)
        self.assertEqual(self.store().close_edge("K-I", 3, "e"), closure)
        for attempt in (lambda: store.approve("Bravo", "Hotel B", 2, "a"),
                        lambda: store.close_edge("J-I", 3, "e"),
                        lambda: store.approve("Alpha", "Temporary J", 4, "replacement"),
                        lambda: store.approve("Alpha", "Hall C", 3, "stale")):
            with self.assertRaises(SessionConflict):
                attempt()
        self.assertEqual(self.record(), before)
        self.assertEqual(self.client.attempts, attempts)

    def test_temporary_failure_before_write_maps_to_503(self):
        store = self.initialize()
        before = self.record()
        self.client.before_write = FakeClientError("ProvisionedThroughputExceededException")
        status, response = dispatch(store, "/v2/incidents/review",
                                    {"incidentId": "I-01", "people": 5, "revision": 1},
                                    self.roads)
        self.assertEqual(status, 503)
        self.assertEqual(response["error"]["code"], "UNAVAILABLE")
        self.assertEqual(self.record(), before)
        self.assertEqual(self.client.writes, 1)

    def test_uncertain_approval_commit_recovered_by_exact_retry(self):
        store = self.initialize()
        store.review(5, 1)
        body = {"incidentId": "I-01", "team": "Alpha", "refuge": "Hotel B",
                "revision": 2, "requestId": "a"}
        self.client.after_write = TimeoutError("injected lost response")
        status, response = dispatch(store, "/v2/plans/approve", body, self.roads)
        self.assertEqual(status, 503)
        self.assertEqual(response["error"]["code"], "UNAVAILABLE")
        state = self.store().snapshot()
        self.assertEqual(state["revision"], 3)
        attempts = self.client.attempts
        status, receipt = dispatch(self.store(), "/v2/plans/approve", body, self.roads)
        self.assertEqual(status, 200)
        self.assertEqual(receipt["plan"], state["plan"])
        self.assertEqual(receipt["revision"], 3)
        self.assertEqual(self.client.attempts, attempts)
        self.assertEqual(self.client.writes, 3)

    def test_unexpected_service_error_is_not_conflict(self):
        store = self.initialize()
        before = self.record()
        self.client.before_write = FakeClientError("AccessDeniedException")
        status, body = dispatch(store, "/v2/incidents/review",
                                {"incidentId": "I-01", "people": 5, "revision": 1},
                                self.roads)
        self.assertEqual(status, 500)
        self.assertEqual(body["error"]["code"], "INTERNAL_ERROR")
        self.assertNotIn("AccessDenied", json.dumps(body))
        self.assertEqual(self.record(), before)

    def test_changed_fixture_and_deleted_item_fail_closed(self):
        store = self.initialize()
        changed = {**self.baseline, "closed": []}
        with self.assertRaises(dynamo.DynamoIntegrityError):
            dynamo.DynamoStoredSession(self.client, TABLE, changed, initialize=True)
        self.assertEqual(self.client.writes, 1)
        del self.client.items[dynamo.SESSION_ID]
        with self.assertRaises(dynamo.DynamoIntegrityError):
            store.snapshot()
        with self.assertRaises(dynamo.DynamoIntegrityError):
            self.store()
        self.assertEqual(self.client.writes, 1)

    def test_corrupt_replay_maps_to_500_not_409(self):
        store = self.initialize()
        store.review(5, 1)
        item = self.client.items[dynamo.SESSION_ID]
        record = json.loads(item["payload"]["S"])
        record["commands"].append({"revision": 3, "kind": "review", "args": {"people": 5}})
        item["revision"]["N"] = "3"
        item["payload"]["S"] = json.dumps(record)
        before = self.record()
        status, body = dispatch(store, "/v2/state", None, self.roads)
        self.assertEqual(status, 500)
        self.assertEqual(body["error"]["code"], "INTERNAL_ERROR")
        self.assertEqual(self.record(), before)

    def test_revision_gap_fails_closed(self):
        store = self.initialize()
        self.client.items[dynamo.SESSION_ID]["revision"]["N"] = "9"
        with self.assertRaises(dynamo.DynamoIntegrityError):
            store.snapshot()
        self.assertEqual(self.client.writes, 1)

    def test_payload_limit_rejects_before_put(self):
        store = self.initialize()
        before = self.record()
        limit = len(before["payload"]["S"].encode("utf-8"))
        with patch.object(dynamo, "MAX_PAYLOAD_BYTES", limit):
            with self.assertRaises(dynamo.DynamoCapacityError):
                store.review(5, 1)
        self.assertEqual(self.record(), before)
        self.assertEqual(self.client.attempts, 1)


if __name__ == "__main__":
    unittest.main()
