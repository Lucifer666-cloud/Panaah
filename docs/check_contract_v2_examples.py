"""Verify proposed response examples against local storage, not HTTP.

Run at the repository root:
  python docs/check_contract_v2_examples.py
No AWS calls, credentials, sockets or persistent test database.
"""
import json
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "backend"))
from storage import StoredSession  # noqa: E402


def reference_response(store, method, path, body):
    """Map documented, successful example requests to the existing model."""
    if (method, path) == ("GET", "/v2/state"):
        return store.snapshot()
    if (method, path) == ("GET", "/v2/proposals"):
        return {**store.proposals(), "mode": "EXERCISE"}
    if (method, path) == ("POST", "/v2/incidents/review"):
        if body["incidentId"] != "I-01":
            raise AssertionError("Unexpected incident")
        return store.review(body["people"], body["revision"])
    if (method, path) == ("POST", "/v2/plans/approve"):
        if body["incidentId"] != "I-01":
            raise AssertionError("Unexpected incident")
        return store.approve(body["team"], body["refuge"], body["revision"],
                             body["requestId"])
    if (method, path) == ("POST", "/v2/events"):
        if body["status"] != "CLOSED":
            raise AssertionError("Unsupported example event")
        return store.close_edge(body["edgeId"], body["revision"], body["eventId"])
    if (method, path) == ("POST", "/v2/simulate"):
        before = store.snapshot()
        result = store.simulate(body["edits"])
        if result["revision"] != body["revision"] or store.snapshot() != before:
            raise AssertionError("Simulation must preserve the referenced state")
        return result
    if (method, path) == ("POST", "/v2/plans/status"):
        return store.advance(body["planId"], body["status"], body["revision"])
    raise AssertionError(f"Unexpected example route: {method} {path}")


def main():
    fixture = json.loads((ROOT / "docs/contract-v2-examples.json").read_text())
    baseline = json.loads((ROOT / "frontend/public/scenario.json").read_text())
    with TemporaryDirectory() as directory:
        path = Path(directory) / "exercise.sqlite3"
        for example in fixture["sequence"]:
            store = StoredSession(path, baseline)
            request = example["request"]
            actual = reference_response(store, request["method"], request["path"],
                                        request.get("body"))
            if example["expectedStatus"] != 200 or actual != example["expectedBody"]:
                raise AssertionError(f"Contract mismatch: {example['name']}")
            print(f"PASS {example['name']}")
        final = StoredSession(path, baseline).snapshot()
        if final["revision"] != 7 or final["plan"]["status"] != "COMPLETED":
            raise AssertionError("Final persisted state must be R7 COMPLETED")
        if len(final["audit"]) != 6:
            raise AssertionError("Simulation or retry introduced a mutation")
    print(f"{len(fixture['sequence'])} proposed success examples match the local engine.")
    print("This checker tests the model only; run the HTTP suite for validation and authentication.")


if __name__ == "__main__":
    main()
