"""Offline tests only; injected Bedrock protocol doubles, no AWS credentials/calls."""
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

import sarathi
from api_v2 import InvalidInput
from infra import build_sarathi


class FakeBedrock:
    def __init__(self, response=None, failure=None):
        self.response = response
        self.failure = failure
        self.calls = []

    def converse(self, **kwargs):
        self.calls.append(copy.deepcopy(kwargs))
        if self.failure:
            raise self.failure
        return copy.deepcopy(self.response)


def request(name, args, identifier="tool-1"):
    return {"toolUse": {"toolUseId": identifier, "name": name, "input": args}}


def response(*blocks, stop="tool_use"):
    return {"stopReason": stop, "output": {"message": {"role": "assistant", "content": list(blocks)}}}


class SarathiTests(unittest.TestCase):
    def test_six_planning_cases(self):
        expected = {
            "initial-plan": (2, 5, 31, "Hotel B", "Alpha"),
            "replacement": (4, 5, 35, "Hall C", "Alpha"),
            "both-roads": (4, 0, None, None, None),
            "temporary-j": (4, 5, 22, "Temporary J", "Alpha"),
            "remove-alpha": (2, 5, 37, "Hotel B", "Bravo"),
            "eleven-people": (2, 0, None, None, None),
        }
        for case, (revision, coverage, minutes, refuge, team) in expected.items():
            with self.subTest(case=case):
                result = sarathi.offline(case)
                self.assertTrue(result["ok"])
                self.assertEqual(result["source"], "DETERMINISTIC_OFFLINE")
                self.assertEqual(result["revision"], revision)
                evidence = result["evidence"]
                self.assertEqual(evidence["covered"], coverage)
                if minutes is None:
                    self.assertEqual(evidence["plans"], [])
                    self.assertIn("time N/A", result["answer"])
                else:
                    top = evidence["plans"][0]
                    self.assertEqual((top["minutes"], top["refuge"], top["team"]), (minutes, refuge, team))

    def test_read_tools_and_historical_plan(self):
        result = sarathi.offline("current-plan")
        prior = result["evidence"]["priorPlan"]
        self.assertEqual(prior["status"], "NEEDS_REVIEW")
        self.assertEqual(prior["invalidated_edges"], ["K-I"])
        self.assertIn("historical estimate was 31", result["answer"])
        self.assertIn("35 simulated minutes", result["answer"])
        self.assertEqual(sarathi.offline("incident")["evidence"]["people"], 5)
        self.assertEqual(sarathi.offline("network")["evidence"]["closed"], ["J-S", "K-I"])
        hotel = next(site for site in sarathi.offline("resources")["evidence"]["refuges"]
                     if site["id"] == "Hotel B")
        self.assertEqual((hotel["free"], hotel["held"]), (3, 5))

    def test_independent_scenarios_preserve_state_and_return_copies(self):
        session = sarathi._scripted_session(4)
        before = session.snapshot()
        result = sarathi.execute_tool(session, "simulate", {"edits": {"close": ["J-I"]}})
        self.assertEqual(result["covered"], 0)
        result = sarathi.execute_tool(session, "simulate", {"edits": {"openJ": True}})
        self.assertEqual(result["plans"][0]["minutes"], 22)
        result["closed"].clear()
        resources = sarathi.execute_tool(session, "get_resources", {})
        resources["teams"].clear()
        self.assertEqual(session.snapshot(), before)
        self.assertEqual(sarathi.execute_tool(session, "get_proposals", {})["plans"][0]["minutes"], 35)

    def test_write_tools_never_allowed(self):
        session = sarathi._scripted_session(4)
        before = session.snapshot()
        for name in ("approve", "review", "close_edge", "advance", "dispatch", "__getattribute__"):
            with self.assertRaises(InvalidInput):
                sarathi.execute_tool(session, name, {})
        self.assertEqual(before, session.snapshot())

    def test_bad_edits_and_read_arguments(self):
        session = sarathi._scripted_session(4)
        before = session.snapshot()
        for args in ({"edits": {"close": ["I-K"]}}, {"edits": {"people": 0}},
                     {"edits": {"openJ": 1}}, {"edits": {"approve": True}}, {"extra": {}},
                     {"edits": {"people": True}}, {"edits": {"removeTeam": "Unknown"}}):
            with self.subTest(args=args), self.assertRaises(InvalidInput):
                sarathi.execute_tool(session, "simulate", args)
        with self.assertRaises(InvalidInput):
            sarathi.execute_tool(session, "get_resources", {"secret": "unexpected"})
        self.assertEqual(before, session.snapshot())

    def test_all_ten_expected_model_tool_requests(self):
        # This is protocol verification, NOT measured live model accuracy.
        self.assertEqual(len(sarathi.CASES), 10)
        for case, (_, _, name, args) in sarathi.CASES.items():
            with self.subTest(case=case):
                client = FakeBedrock(response(request(name, args)))
                actual = sarathi.bedrock_case(case, client, "offline.model")
                expected = sarathi.offline(case)
                expected["source"] = "BEDROCK_TOOL_SELECTION"
                self.assertEqual(actual, expected)
                self.assertEqual(len(client.calls), 1)
                call = client.calls[0]
                self.assertEqual(call["modelId"], "offline.model")
                self.assertEqual(call["inferenceConfig"]["maxTokens"], 256)
                self.assertEqual({t["toolSpec"]["name"] for t in call["toolConfig"]["tools"]},
                                 set(sarathi.DESCRIPTIONS))

    def test_never_display_model_prose_or_numbers(self):
        client = FakeBedrock(response({"text": "999 minutes; everyone rescued"},
                                     request("simulate", {"edits": {"openJ": True}})))
        result = sarathi.bedrock_case("temporary-j", client, "offline.model")
        self.assertTrue(result["ok"])
        self.assertIn("22 simulated minutes", result["answer"])
        self.assertNotIn("999", json.dumps(result))
        self.assertNotIn("everyone rescued", json.dumps(result))

    def test_wrong_or_unsafe_tool_requests_rejected_before_execution(self):
        bad = [
            response(request("approve", {})),
            response(request("simulate", {"edits": {"close": ["J-I"]}})),
            response(request("simulate", {"edits": {"openJ": 1}})),
            response(request("simulate", {"edits": {"openJ": True, "people": 5}})),
            response(request("simulate", {"edits": {"openJ": True}}),
                     request("simulate", {"edits": {"openJ": True}}, "tool-2")),
            response({"text": "fake result"}, stop="end_turn"),
            response(request("simulate", {"edits": {"openJ": True}}, "")),
            {},
        ]
        with patch.object(sarathi, "execute_tool", side_effect=AssertionError("unexpected execution")) as tool:
            for reply in bad:
                with self.subTest(reply=reply):
                    client = FakeBedrock(reply)
                    result = sarathi.bedrock_case("temporary-j", client, "offline.model")
                    self.assertFalse(result["ok"])
                    self.assertEqual(result["error"]["code"], "TOOL_REQUEST_REJECTED")
                    self.assertNotIn("evidence", result)
                    self.assertEqual(len(client.calls), 1)
            tool.assert_not_called()

    def test_model_failure_explicit_no_fallback_or_leaked_error(self):
        client = FakeBedrock(failure=RuntimeError("private AWS details"))
        result = sarathi.bedrock_case("temporary-j", client, "offline.model")
        self.assertFalse(result["ok"])
        self.assertEqual(result["error"]["code"], "MODEL_UNAVAILABLE")
        self.assertNotIn("private AWS details", json.dumps(result))
        self.assertNotIn("answer", result)
        self.assertEqual(len(client.calls), 1)

    def test_unapproved_case_and_handler_event_rejected(self):
        client = FakeBedrock()
        with self.assertRaises(ValueError):
            sarathi.bedrock_case("arbitrary text", client, "offline.model")
        self.assertEqual(client.calls, [])
        for event in ({}, {"case": "temporary-j"}, {"case": "unknown", "confirm": "EXERCISE_ONLY_BEDROCK"},
                      {"case": "temporary-j", "confirm": "EXERCISE_ONLY_BEDROCK", "prompt": "private"}):
            self.assertEqual(sarathi.handler(event, None)["error"]["code"], "INVALID_EXERCISE_EVENT")

    def test_handler_wires_single_regional_client_with_bounded_retry(self):
        from types import SimpleNamespace
        client = FakeBedrock(response(request("simulate", {"edits": {"openJ": True}})))
        calls = []
        def make_client(service, **kwargs):
            calls.append((service, kwargs))
            return client
        modules = {"boto3": SimpleNamespace(client=make_client),
                   "botocore": SimpleNamespace(),
                   "botocore.config": SimpleNamespace(Config=lambda **kwargs: kwargs)}
        with patch.dict(sys.modules, modules), patch.dict(os.environ, {"MODEL_ID": "offline.model"}):
            result = sarathi.handler({"case": "temporary-j", "confirm": "EXERCISE_ONLY_BEDROCK"}, None)
        self.assertTrue(result["ok"])
        self.assertEqual(len(calls), 1)
        self.assertEqual(calls[0][0], "bedrock-runtime")
        self.assertEqual(calls[0][1]["config"]["retries"]["total_max_attempts"], 1)
        self.assertEqual(len(client.calls), 1)


class SarathiBuildTests(unittest.TestCase):
    def test_template_no_public_endpoint_or_database_permissions(self):
        stack = build_sarathi.template("0" * 64)
        resources = stack["Resources"]
        self.assertEqual({v["Type"] for v in resources.values()},
                         {"AWS::IAM::Role", "AWS::Lambda::Function", "AWS::Logs::LogGroup"})
        statements = resources["Role"]["Properties"]["Policies"][0]["PolicyDocument"]["Statement"]
        self.assertEqual(statements[0]["Action"], "bedrock:InvokeModel")
        self.assertEqual(statements[0]["Resource"], {"Fn::Sub":
                         "arn:${AWS::Partition}:bedrock:${AWS::Region}::foundation-model/${ModelId}"})
        self.assertEqual(statements[1]["Action"], ["logs:CreateLogStream", "logs:PutLogEvents"])
        self.assertEqual(resources["Sarathi"]["Properties"]["Handler"], "sarathi.handler")
        self.assertNotIn("Default", stack["Parameters"]["ModelId"])

    def test_archive_deterministic_and_runs_offline_in_isolation(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            first = build_sarathi.build(root / "a")
            self.assertEqual(first, build_sarathi.build(root / "b"))
            path = root / "a/panaah-sarathi.zip"
            self.assertEqual(first["sha256"], hashlib.sha256(path.read_bytes()).hexdigest())
            with ZipFile(path) as archive:
                self.assertEqual(set(archive.namelist()), set(build_sarathi.MODULES) | {"scenario.json"})
                archive.extractall(root / "unpacked")
            env = dict(os.environ)
            env.pop("PYTHONPATH", None)
            result = subprocess.run([sys.executable, "sarathi.py", "--case", "temporary-j"],
                                    cwd=root / "unpacked", env=env, check=True,
                                    capture_output=True, text=True, timeout=20)
            self.assertIn("DETERMINISTIC OFFLINE", result.stdout)
            self.assertIn("22 simulated minutes", result.stdout)


if __name__ == "__main__":
    unittest.main()
