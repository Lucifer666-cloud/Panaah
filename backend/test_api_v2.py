"""Real loopback HTTP tests; EXERCISE ONLY, no AWS."""
import http.client
import json
import secrets
import sqlite3
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from local_v2 import DEFAULT_ORIGIN, LocalExerciseServer, read_baseline
from storage import StoredSession


class V2HTTPTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.db = Path(directory.name) / "exercise.sqlite3"
        self.baseline = read_baseline()
        self.start_server()
        self.addCleanup(self.stop_server)

    def start_server(self):
        self.store = StoredSession(self.db, self.baseline)
        self.token = secrets.token_urlsafe(32)
        self.server = LocalExerciseServer(self.store, self.baseline, self.token, port=0)
        self.thread = threading.Thread(target=self.server.serve_forever,
                                       kwargs={"poll_interval": 0.01}, daemon=True)
        self.thread.start()

    def stop_server(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)
        

    def call(self, method, path, body=None, *, auth=True, headers=None, raw=None):
        all_headers = {}
        if auth:
            all_headers["Authorization"] = "Bearer " + self.token
        data = raw
        if body is not None:
            data = json.dumps(body).encode("utf-8")
        if data is not None:
            all_headers["Content-Type"] = "application/json"
        all_headers.update(headers or {})
        client = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=12)
        try:
            client.request(method, path, body=data, headers=all_headers)
            response = client.getresponse()
            payload = response.read()
            return response.status, dict(response.getheaders()), json.loads(payload) if payload else None
        finally:
            client.close()

    def assert_error(self, response, status, code):
        actual, headers, body = response
        self.assertEqual(actual, status)
        self.assertEqual(headers["Cache-Control"], "no-store")
        self.assertEqual(body["mode"], "EXERCISE")
        self.assertEqual(body["error"]["code"], code)
        self.assertEqual(set(body["error"]), {"code", "message"})
        self.assertNotIn(self.token, json.dumps(body))

    def review(self):
        result = self.call("POST", "/v2/incidents/review",
                           {"incidentId": "I-01", "people": 5, "revision": 1})
        self.assertEqual(result[0], 200)

    def approval(self, rev=2, request="a", refuge="Hotel B", team="Alpha"):
        return self.call("POST", "/v2/plans/approve",
                         {"incidentId": "I-01", "team": team, "refuge": refuge,
                          "revision": rev, "requestId": request})

    def close(self, rev=3, event="e", edge="K-I"):
        return self.call("POST", "/v2/events",
                         {"eventId": event, "edgeId": edge, "status": "CLOSED", "revision": rev})

    def state(self):
        status, _, body = self.call("GET", "/v2/state")
        self.assertEqual(status, 200)
        return body

    def test_all_17_contract_examples_and_restart(self):
        root = Path(__file__).resolve().parents[1]
        fixture = json.loads((root / "docs/contract-v2-examples.json").read_text(encoding="utf-8"))
        self.assertEqual(len(fixture["sequence"]), 17)
        for example in fixture["sequence"]:
            with self.subTest(example=example["name"]):
                request = example["request"]
                status, headers, body = self.call(request["method"], request["path"],
                                                  request.get("body"))
                self.assertEqual(status, example["expectedStatus"])
                self.assertEqual(body, example["expectedBody"])
                self.assertEqual(headers["Cache-Control"], "no-store")
        final = self.state()
        self.assertEqual(final["revision"], 7)
        self.assertEqual(len(final["audit"]), 6)
        self.assertEqual(final["plan"]["status"], "COMPLETED")
        old_token = self.token
        self.stop_server()
        self.start_server()
        self.assert_error(self.call("GET", "/v2/state", auth=False,
                                    headers={"Authorization": "Bearer " + old_token}),
                          401, "UNAUTHORIZED")
        self.assertEqual(self.state(), final)

    def test_auth_on_all_routes_and_no_writes(self):
        before = self.state()
        paths = {
            "/v2/state": "GET", "/v2/proposals": "GET",
            "/v2/incidents/review": "POST", "/v2/plans/approve": "POST",
            "/v2/events": "POST", "/v2/simulate": "POST", "/v2/plans/status": "POST",
        }
        for path, method in paths.items():
            with self.subTest(path=path):
                self.assert_error(self.call(method, path, auth=False), 401, "UNAUTHORIZED")
        self.assert_error(self.call("POST", "/v2/incidents/review",
                                    {"incidentId": "I-01", "people": 5, "revision": 1},
                                    auth=False), 401, "UNAUTHORIZED")
        for value in ("Bearer wrong", "Basic wrong", "Bearer", "Bearer  " + self.token):
            self.assert_error(self.call("GET", "/v2/state", auth=False,
                                        headers={"Authorization": value}), 401, "UNAUTHORIZED")
        self.assertEqual(self.state(), before)

    def test_duplicate_auth_and_length_headers(self):
        before = self.state()

        def framed(method, path, headers, body=b""):
            client = http.client.HTTPConnection("127.0.0.1", self.server.server_port, timeout=12)
            try:
                client.putrequest(method, path)
                for name, value in headers:
                    client.putheader(name, value)
                client.endheaders(body)
                response = client.getresponse()
                return response.status, dict(response.getheaders()), json.loads(response.read())
            finally:
                client.close()

        auth = ("Authorization", "Bearer " + self.token)
        self.assert_error(framed("GET", "/v2/state", [auth, auth]), 401, "UNAUTHORIZED")
        raw = b'{"incidentId":"I-01","people":5,"revision":1}'
        length = ("Content-Length", str(len(raw)))
        response = framed("POST", "/v2/incidents/review",
                          [auth, length, length, ("Content-Type", "application/json")], raw)
        self.assert_error(response, 400, "INVALID_INPUT")
        self.assertEqual(self.state(), before)

    def test_cors_preflight_and_origins(self):
        before = self.state()
        headers = {"Origin": DEFAULT_ORIGIN, "Access-Control-Request-Method": "POST",
                   "Access-Control-Request-Headers": "authorization, content-type"}
        status, response_headers, body = self.call("OPTIONS", "/v2/incidents/review",
                                                    auth=False, headers=headers)
        self.assertEqual((status, body), (204, None))
        self.assertEqual(response_headers["Access-Control-Allow-Origin"], DEFAULT_ORIGIN)
        self.assertEqual(response_headers["Access-Control-Allow-Headers"],
                         "Authorization, Content-Type, Idempotency-Key")
        self.assertEqual(response_headers["Vary"], "Origin")
        for origin in ("https://evil.invalid", "null", "http://localhost:5174"):
            blocked = {**headers, "Origin": origin}
            response = self.call("OPTIONS", "/v2/incidents/review", auth=False, headers=blocked)
            self.assert_error(response, 403, "FORBIDDEN")
            self.assertNotIn("Access-Control-Allow-Origin", response[1])
            response = self.call("POST", "/v2/incidents/review",
                                 {"incidentId": "I-01", "people": 5, "revision": 1},
                                 headers={"Origin": origin})
            self.assert_error(response, 403, "FORBIDDEN")
            self.assertNotIn("Access-Control-Allow-Origin", response[1])
        self.assert_error(self.call("OPTIONS", "/v2/incidents/review", auth=False,
                                    headers={**headers, "Access-Control-Request-Headers": "X-Evil"}),
                          403, "FORBIDDEN")
        self.assert_error(self.call("OPTIONS", "/v2/incidents/review", auth=False,
                                    headers={**headers, "Access-Control-Request-Method": "GET"}),
                          405, "METHOD_NOT_ALLOWED")
        self.assert_error(self.call("GET", "/v2/state", headers={"Host": "example.invalid"}),
                          403, "FORBIDDEN")
        self.assertEqual(self.state(), before)
        response = self.call("GET", "/v2/state", headers={"Origin": DEFAULT_ORIGIN})
        self.assertEqual(response[1]["Access-Control-Allow-Origin"], DEFAULT_ORIGIN)
        response = self.call("GET", "/v2/state", auth=False, headers={"Origin": DEFAULT_ORIGIN})
        self.assert_error(response, 401, "UNAUTHORIZED")
        self.assertEqual(response[1]["Access-Control-Allow-Origin"], DEFAULT_ORIGIN)

    def test_browser_preflight_and_contract_with_optional_idempotency_header(self):
        # Reproduce Mission Control's browser transport, including mixed casing.
        root = Path(__file__).resolve().parents[1]
        examples = json.loads((root / "docs/contract-v2-examples.json").read_text(
            encoding="utf-8"))["sequence"]
        for i, example in enumerate(examples):
            req = example["request"]
            method, path = req["method"], req["path"]
            with self.subTest(example=example["name"]):
                before = self.state()
                requested_headers = ("authorization,content-type,idempotency-key" if i % 2
                                     else "Authorization, Content-Type, IdEmPoTeNcY-KeY")
                status, headers, body = self.call("OPTIONS", path, auth=False, headers={
                    "Origin": DEFAULT_ORIGIN, "Access-Control-Request-Method": method,
                    "Access-Control-Request-Headers": requested_headers})
                self.assertEqual((status, body), (204, None))
                self.assertEqual(headers["Access-Control-Allow-Origin"], DEFAULT_ORIGIN)
                self.assertEqual({h.strip().lower() for h in
                                  headers["Access-Control-Allow-Headers"].split(",")},
                                 {"authorization", "content-type", "idempotency-key"})
                self.assertEqual(self.state(), before)
                # Different transport keys even for the historical approval retry.
                status, headers, body = self.call(method, path, req.get("body"), headers={
                    "Origin": DEFAULT_ORIGIN, "Idempotency-Key": f"browser-example-{i}"})
                self.assertEqual(status, example["expectedStatus"])
                self.assertEqual(body, example["expectedBody"])
                self.assertEqual(headers["Access-Control-Allow-Origin"], DEFAULT_ORIGIN)
        self.assertEqual(self.state()["revision"], 7)
        self.assertEqual(len(self.state()["audit"]), 6)

    def test_compatibility_header_never_bypasses_auth_revision_or_body_keys(self):
        headers = {"Origin": DEFAULT_ORIGIN, "Idempotency-Key": "browser-key"}
        review = {"incidentId": "I-01", "people": 5, "revision": 1}
        before = self.state()
        self.assert_error(self.call("POST", "/v2/incidents/review", review,
                                    auth=False, headers=headers), 401, "UNAUTHORIZED")
        self.assertEqual(self.state(), before)
        self.assertEqual(self.call("POST", "/v2/incidents/review", review,
                                   headers=headers)[0], 200)
        self.assert_error(self.call("POST", "/v2/incidents/review", review,
                                    headers=headers), 409, "CONFLICT")
        state = self.state()
        self.assert_error(self.call("POST", "/v2/plans/approve",
                                    {"incidentId": "I-01", "team": "Alpha", "refuge": "Hotel B",
                                     "revision": 2}, headers=headers), 400, "INVALID_INPUT")
        self.assert_error(self.call("POST", "/v2/events",
                                    {"edgeId": "K-I", "status": "CLOSED",
                                     "revision": 2}, headers=headers), 400, "INVALID_INPUT")
        self.assertEqual(self.state(), state)

    def test_not_found_wrong_method_and_query(self):
        self.assert_error(self.call("GET", "/state"), 404, "NOT_FOUND")
        response = self.call("POST", "/v2/state", {})
        self.assert_error(response, 405, "METHOD_NOT_ALLOWED")
        self.assertEqual(response[1]["Allow"], "GET, OPTIONS")
        self.assert_error(self.call("DELETE", "/v2/state"), 405, "METHOD_NOT_ALLOWED")
        self.assert_error(self.call("CUSTOM", "/v2/state"), 405, "METHOD_NOT_ALLOWED")
        self.assert_error(self.call("GET", "/v2/state?revision=1"), 400, "INVALID_INPUT")
        self.assert_error(self.call("GET", "/v2/state", raw=b"{}"), 400, "INVALID_INPUT")

    def test_invalid_bodies_do_not_mutate(self):
        initial = self.state()
        valid = {"incidentId": "I-01", "people": 5, "revision": 1}
        for body in ({}, {**valid, "extra": True}, {**valid, "incidentId": "I-02"},
                     {**valid, "people": True}, {**valid, "people": 0},
                     {**valid, "people": 101}, {**valid, "revision": True},
                     {**valid, "revision": 1.0}, {**valid, "revision": 0},
                     {**valid, "revision": -1}):
            with self.subTest(body=body):
                self.assert_error(self.call("POST", "/v2/incidents/review", body), 400, "INVALID_INPUT")
        for raw in (b"", b"null", b"[]", b"not json", b"\xff", b" " * 2049,
                    b'{"incidentId":"I-01","people":5,"people":6,"revision":1}',
                    b'{"incidentId":"I-01","people":NaN,"revision":1}'):
            with self.subTest(raw_size=len(raw)):
                self.assert_error(self.call("POST", "/v2/incidents/review", raw=raw),
                                  400, "INVALID_INPUT")
        for headers in ({"Content-Type": "text/plain"},
                        {"Content-Type": "application/json; charset=latin1"},
                        {"Content-Encoding": "gzip"},
                        {"Transfer-Encoding": "chunked"}):
            self.assert_error(self.call("POST", "/v2/incidents/review", valid, headers=headers),
                              400, "INVALID_INPUT")
        self.assertEqual(self.state(), initial)

    def test_events_edits_and_status_schema(self):
        self.review()
        before = self.state()
        for edges in (["I-K"], ["Z-Z"], "K-I", [1], [None]):
            self.assert_error(self.call("POST", "/v2/simulate", {"revision": 2, "edits": {"close": edges}}),
                              400, "INVALID_INPUT")
        for edits in ([], {"openJ": 1}, {"removeTeam": "Charlie"}, {"people": False}, {"bad": 1}):
            self.assert_error(self.call("POST", "/v2/simulate", {"revision": 2, "edits": edits}),
                              400, "INVALID_INPUT")
        self.assert_error(self.call("POST", "/v2/events",
                                    {"eventId": "e", "edgeId": "K-I", "status": "OPEN", "revision": 2}),
                          400, "INVALID_INPUT")
        self.assert_error(self.close(rev=2, edge="I-K"), 400, "INVALID_INPUT")
        self.assert_error(self.call("POST", "/v2/plans/status",
                                    {"planId": "p", "status": "COMPLETED", "revision": 2}),
                          400, "INVALID_INPUT")
        for invalid in ("", "  ", "x" * 101, "\ud800"):
            self.assert_error(self.approval(request=invalid), 400, "INVALID_INPUT")
        self.assertEqual(self.state(), before)

    def test_conflicts_idempotency_and_simulation_isolation(self):
        self.assert_error(self.call("GET", "/v2/proposals"), 409, "CONFLICT")
        self.review()
        self.assert_error(self.approval(rev=1), 409, "CONFLICT")
        self.assert_error(self.approval(refuge="Temporary J"), 409, "CONFLICT")
        first = self.approval()
        self.assertEqual(first[0], 200)
        closure = self.close()
        self.assertEqual(closure[0], 200)
        before = self.state()
        self.assertEqual(self.approval()[2], first[2])
        self.assertEqual(self.close()[2], closure[2])
        self.assert_error(self.approval(team="Bravo"), 409, "CONFLICT")
        self.assert_error(self.close(edge="J-I"), 409, "CONFLICT")
        self.assert_error(self.call("POST", "/v2/simulate", {"revision": 3, "edits": {}}),
                          409, "CONFLICT")
        for edits, expected in (({"close": ["J-I"]}, None), ({"openJ": True}, 22)):
            status, _, data = self.call("POST", "/v2/simulate", {"revision": 4, "edits": edits})
            self.assertEqual(status, 200)
            self.assertEqual(data["mode"], "SIMULATION")
            self.assertEqual(data["plans"][0]["minutes"] if data["plans"] else None, expected)
        self.assert_error(self.approval(rev=4, request="replacement", refuge="Temporary J"),
                          409, "CONFLICT")
        self.assertEqual(self.state(), before)

    def test_concurrent_approval_one_winner(self):
        self.review()
        barrier = threading.Barrier(2)

        def worker(team):
            barrier.wait(timeout=5)
            return self.approval(request="req-" + team, team=team)

        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(worker, ("Alpha", "Bravo")))
        self.assertCountEqual([r[0] for r in responses], [200, 409])
        state = self.state()
        self.assertEqual(state["revision"], 3)
        hotel = next(item for item in state["refuges"] if item["id"] == "Hotel B")
        self.assertEqual((hotel["free"], hotel["held"]), (3, 5))
        self.assertEqual(sum(team["assignment"] is not None for team in state["teams"]), 1)

    def test_busy_storage_returns_503_without_mutation(self):
        before = self.state()
        connection = sqlite3.connect(self.db)
        try:
            connection.execute("BEGIN EXCLUSIVE")
            response = self.call("POST", "/v2/incidents/review",
                                 {"incidentId": "I-01", "people": 5, "revision": 1})
            self.assert_error(response, 503, "UNAVAILABLE")
        finally:
            connection.rollback()
            connection.close()
        self.assertEqual(self.state(), before)

    def test_corrupt_history_returns_generic_500(self):
        self.review()
        with closing(sqlite3.connect(self.db)) as db, db:
            # Add a fake second review at R3: replay must fail closed, even
            # though an ordinary second review would be a client conflict.
            db.execute("INSERT INTO commands VALUES (3, 'review', '{\"people\":5}')")
            db.execute("UPDATE exercise SET revision=3 WHERE id=1")
        response = self.call("GET", "/v2/state")
        self.assert_error(response, 500, "INTERNAL_ERROR")
        message = response[2]["error"]["message"]
        self.assertNotIn("review", message)
        self.assertNotIn(str(self.db), message)

    def test_server_only_binds_loopback(self):
        self.assertEqual(self.server.server_address[0], "127.0.0.1")
        with self.assertRaises(ValueError):
            LocalExerciseServer(self.store, self.baseline, self.token, port=0,
                                origin="https://example.invalid")


if __name__ == "__main__":
    unittest.main()
