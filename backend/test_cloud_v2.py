"""Offline Gateway payload, Dynamo protocol and artifact checks (EXERCISE ONLY)."""
import base64
import copy
import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

import cloud_v2 as cloud
from api_v2 import ROUTES, MAX_BODY
from dynamo_storage import DynamoStoredSession, DynamoUnavailable, SESSION_ID
from test_dynamo_storage import FakeDynamoClient, TABLE, ROOT
from infra import build_v2

CONFIG = {"api_id": "offline-api", "issuer": "https://example.invalid/pool",
          "client_id": "offline-client", "origin": "http://localhost:5173"}
REVIEW = {"incidentId": "I-01", "people": 5, "revision": 1}
EXAMPLES = ROOT / "docs/contract-v2-examples.json"


def event(method, path, body=None):
    route = method + " " + path
    return {
        "version": "2.0", "routeKey": route, "rawPath": path, "rawQueryString": "",
        "headers": {"content-type": "application/json", "origin": CONFIG["origin"]},
        "requestContext": {
            "apiId": CONFIG["api_id"], "stage": "$default", "routeKey": route,
            "http": {"method": method, "path": path},
            "authorizer": {"jwt": {"claims": {
                "iss": CONFIG["issuer"], "client_id": CONFIG["client_id"],
                "sub": "synthetic-coordinator", "token_use": "access",
                "scope": cloud.ACCESS_SCOPE, "cognito:groups": "[coordinators]",
            }}},
        },
        "body": None if body is None else json.dumps(body),
        "isBase64Encoded": False,
    }


def claims(payload):
    return payload["requestContext"]["authorizer"]["jwt"]["claims"]


class CloudAdapterTests(unittest.TestCase):
    def setUp(self):
        self.client = FakeDynamoClient()
        self.fixture = cloud.baseline()
        self.factory_calls = 0

    def store(self, initialize=False):
        self.factory_calls += 1
        return DynamoStoredSession(self.client, TABLE, self.fixture, initialize=initialize)

    def seed(self):
        return cloud.initialize_exercise({"action": "initialize-exercise"},
                                         lambda: self.store(True))

    def call(self, payload):
        response = cloud.handle_http(payload, CONFIG, self.store, self.fixture)
        self.assertEqual(response["headers"]["cache-control"], "no-store")
        self.assertFalse(response["isBase64Encoded"])
        return response["statusCode"], json.loads(response["body"])

    def rejected(self, payload, status):
        before = (self.factory_calls, self.client.reads, self.client.writes)
        actual, data = self.call(payload)
        self.assertEqual(actual, status)
        self.assertEqual(data["mode"], "EXERCISE")
        self.assertIn("code", data["error"])
        self.assertEqual((self.factory_calls, self.client.reads, self.client.writes), before)

    def test_all_17_examples(self):
        self.assertEqual(self.seed()["revision"], 1)
        examples = json.loads(EXAMPLES.read_text(encoding="utf-8"))["sequence"]
        self.assertEqual(len(examples), 17)
        for case in examples:
            with self.subTest(case=case["name"]):
                req = case["request"]
                before = self.client.writes
                payload = event(req["method"], req["path"], req.get("body"))
                payload["headers"]["idempotency-key"] = "browser-transport-only"
                self.assertEqual(self.call(payload), (case["expectedStatus"], case["expectedBody"]))
                if req["method"] == "GET" or req["path"] == "/v2/simulate":
                    self.assertEqual(self.client.writes, before)
        self.assertEqual(self.client.writes, 7)
        self.assertEqual(self.store().snapshot()["revision"], 7)

    def test_every_route_requires_gateway_claims(self):
        for path, method in ROUTES.items():
            payload = event(method, path)
            payload["requestContext"].pop("authorizer")
            self.rejected(payload, 401)
        for payload in (None, {}, {"headers": {"authorization": "Bearer fake"}}):
            self.rejected(payload, 401)

    def test_wrong_context_and_token_type(self):
        for field, value in (("apiId", "wrong"), ("stage", "wrong")):
            payload = event("GET", "/v2/state")
            payload["requestContext"][field] = value
            self.rejected(payload, 401)
        for field, value in (("iss", "wrong"), ("client_id", "wrong"),
                             ("sub", ""), ("token_use", "id")):
            payload = event("GET", "/v2/state")
            claims(payload)[field] = value
            self.rejected(payload, 401)

    def test_group_and_scope_exact_match(self):
        for group in (None, "notcoordinators", "[notcoordinators]",
                      ["coordinators", "other"], "[coordinators, other]", "[]"):
            payload = event("GET", "/v2/state")
            claims(payload)["cognito:groups"] = group
            self.rejected(payload, 403)
        payload = event("GET", "/v2/state")
        claims(payload)["scope"] = cloud.ACCESS_SCOPE + ".fake"
        self.rejected(payload, 403)
        self.seed()
        for group in ("coordinators", ["coordinators"], '["coordinators"]', "[coordinators]"):
            payload = event("GET", "/v2/state")
            claims(payload)["cognito:groups"] = group
            self.assertEqual(self.call(payload)[0], 200)

    def test_invalid_body_no_storage_access(self):
        for raw in ("{}", "{", "[]", '{"people":NaN}', "x" * (MAX_BODY + 1),
                    '{"incidentId":"I-01","people":5,"people":6,"revision":1}'):
            payload = event("POST", "/v2/incidents/review", REVIEW)
            payload["body"] = raw
            self.rejected(payload, 400)
        for header, value in (("content-type", "text/plain"), ("content-encoding", "gzip")):
            payload = event("POST", "/v2/incidents/review", REVIEW)
            payload["headers"][header] = value
            self.rejected(payload, 400)
        payload = event("POST", "/v2/incidents/review", REVIEW)
        payload.update(body="not-base64!", isBase64Encoded=True)
        self.rejected(payload, 400)
        payload = event("GET", "/v2/state", REVIEW)
        self.rejected(payload, 400)

    def test_base64_and_non_browser_call(self):
        self.seed()
        payload = event("POST", "/v2/incidents/review", REVIEW)
        payload["headers"].pop("origin")
        payload["body"] = base64.b64encode(payload["body"].encode()).decode()
        payload["isBase64Encoded"] = True
        self.assertEqual(self.call(payload)[0], 200)
        self.assertEqual(self.store().snapshot()["revision"], 2)

    def test_origin_route_and_query_guards(self):
        payload = event("POST", "/v2/incidents/review", REVIEW)
        payload["headers"]["origin"] = "https://unapproved.invalid"
        self.rejected(payload, 403)
        self.rejected(event("GET", "/v2/unknown"), 404)
        self.rejected(event("POST", "/v2/state", {}), 405)
        for key, value in (("rawQueryString", "people=11"), ("routeKey", "$default"),
                           ("queryStringParameters", {"people": "11"})):
            payload = event("GET", "/v2/state")
            payload[key] = value
            self.rejected(payload, 400)

    def test_uninitialized_and_initializer_no_reset(self):
        self.assertEqual(self.call(event("GET", "/v2/state"))[0], 500)
        self.assertEqual(self.client.writes, 0)
        before = self.factory_calls
        self.assertFalse(cloud.initialize_exercise({"action": "reset"}, self.store)["ok"])
        self.assertEqual(self.factory_calls, before)
        self.assertEqual(self.seed()["revision"], 1)
        self.assertEqual(self.call(event("POST", "/v2/incidents/review", REVIEW))[0], 200)
        self.assertEqual(self.seed()["revision"], 2)
        self.assertEqual(self.client.writes, 2)

    def test_conflict_and_unavailable_are_safe(self):
        self.seed()
        payload = event("POST", "/v2/incidents/review", REVIEW)
        self.assertEqual(self.call(payload)[0], 200)
        self.assertEqual(self.call(payload)[0], 409)
        for exc, expected in ((DynamoUnavailable("private details"), 503),
                              (RuntimeError("private details"), 500)):
            with patch.object(self, "store", side_effect=exc):
                status, response = self.call(event("GET", "/v2/state"))
                self.assertEqual(status, expected)
                self.assertNotIn("private details", json.dumps(response))

    def test_real_entrypoint_wiring_without_sdk(self):
        env = {"API_ID": CONFIG["api_id"], "ISSUER": CONFIG["issuer"],
               "CLIENT_ID": CONFIG["client_id"], "ORIGIN": CONFIG["origin"]}
        with patch.dict(os.environ, env), patch.object(cloud, "_open_store",
                side_effect=lambda fixture, initialize=False: self.store(initialize)) as factory:
            self.assertEqual(cloud.initialize_handler({"action": "initialize-exercise"}, None)["revision"], 1)
            self.assertEqual(cloud.handler(event("GET", "/v2/state"), None)["statusCode"], 200)
            before = factory.call_count
            self.assertEqual(cloud.handler({}, None)["statusCode"], 401)
            self.assertEqual(factory.call_count, before)


class CloudBuildTests(unittest.TestCase):
    def test_repeatable_archive_and_isolated_import(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            first = build_v2.build(root / "a")
            second = build_v2.build(root / "b")
            self.assertEqual(first, second)
            archive = root / "a/panaah-v2.zip"
            self.assertEqual(hashlib.sha256(archive.read_bytes()).hexdigest(), first["sha256"])
            self.assertIn(first["sha256"], first["artifactKey"])
            with ZipFile(archive) as z:
                self.assertEqual(set(z.namelist()), set(build_v2.MODULES) | {"scenario.json"})
                z.extractall(root / "unpacked")
            env = dict(os.environ)
            env.pop("PYTHONPATH", None)
            subprocess.run([sys.executable, "-c", "import cloud_v2; assert cloud_v2.baseline()['incident']['id'] == 'I-01'"],
                           cwd=root / "unpacked", env=env, check=True, timeout=20)

    def test_closed_routes_and_least_privilege(self):
        stack = build_v2.template("0" * 64)
        resources = stack["Resources"]
        routes = [r["Properties"] for r in resources.values() if r["Type"] == "AWS::ApiGatewayV2::Route"]
        self.assertEqual({r["RouteKey"] for r in routes}, {method + " " + path for path, method in ROUTES.items()})
        for route in routes:
            self.assertEqual(route["AuthorizationType"], "JWT")
            self.assertEqual(route["AuthorizerId"], {"Ref": "Authorizer"})
            self.assertEqual(route["AuthorizationScopes"], [cloud.ACCESS_SCOPE])
        permissions = [r["Properties"] for r in resources.values() if r["Type"] == "AWS::Lambda::Permission"]
        self.assertEqual(len(permissions), len(ROUTES))
        self.assertEqual({r["SourceArn"]["Fn::Sub"].split("/$default/")[1] for r in permissions},
                         {method + path for path, method in ROUTES.items()})
        for permission in permissions:
            self.assertEqual(permission["FunctionName"], {"Ref": "ApiFunction"})
            self.assertEqual(permission["Principal"], "apigateway.amazonaws.com")
        self.assertNotIn("AWS::Lambda::Url", {r["Type"] for r in resources.values()})
        for name in ("ApiRole", "InitRole"):
            statements = resources[name]["Properties"]["Policies"][0]["PolicyDocument"]["Statement"]
            self.assertEqual(statements[0]["Action"], ["dynamodb:GetItem", "dynamodb:PutItem"])
            self.assertEqual(statements[0]["Resource"], {"Fn::GetAtt": ["ExerciseState", "Arn"]})
            self.assertEqual(statements[0]["Condition"]["ForAllValues:StringEquals"],
                             {"dynamodb:LeadingKeys": [SESSION_ID]})
            self.assertEqual(statements[1]["Action"], ["logs:CreateLogStream", "logs:PutLogEvents"])
        pool = resources["Pool"]["Properties"]
        self.assertEqual(pool["UserPoolTier"], "LITE")
        self.assertTrue(pool["AdminCreateUserConfig"]["AllowAdminCreateUserOnly"])
        self.assertFalse(resources["Client"]["Properties"]["GenerateSecret"])
        self.assertEqual(resources["Api"]["Properties"]["CorsConfiguration"]["AllowOrigins"], [{"Ref": "Origin"}])
        self.assertEqual(resources["Api"]["Properties"]["CorsConfiguration"]["AllowHeaders"],
                         ["authorization", "content-type", "idempotency-key"])
        self.assertEqual(resources["ExerciseState"]["Properties"]["BillingMode"], "PAY_PER_REQUEST")


if __name__ == "__main__":
    unittest.main()
