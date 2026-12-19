"""EXERCISE ONLY: run the approved 17-example story against a live local API.

The operator token is read from the ignored file, never from CLI arguments,
environment or standard output. Do not run the full story on an active DB.
"""
import argparse
import http.client
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def call(port, token, method, path, body=None):
    headers = {"Authorization": "Bearer " + token}
    payload = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        payload = json.dumps(body).encode("utf-8")
    client = http.client.HTTPConnection("127.0.0.1", port, timeout=12)
    try:
        client.request(method, path, body=payload, headers=headers)
        response = client.getresponse()
        return response.status, json.loads(response.read())
    finally:
        client.close()


def main():
    parser = argparse.ArgumentParser(description="EXERCISE ONLY v2 local story")
    parser.add_argument("--token-file", required=True, type=Path)
    parser.add_argument("--port", type=int, default=8001)
    parser.add_argument("--expect-completed", action="store_true",
                        help="Read-only verification of the exact R7 snapshot")
    args = parser.parse_args()
    try:
        token = args.token_file.read_text(encoding="ascii").strip()
        if not re.fullmatch(r"[A-Za-z0-9_-]{43,}", token):
            raise ValueError("Invalid local token file")
        fixture = json.loads((ROOT / "docs/contract-v2-examples.json").read_text(encoding="utf-8"))
        sequence = fixture["sequence"]
        status, state = call(args.port, token, "GET", "/v2/state")
        if status != 200:
            print(f"EXERCISE ONLY: state request failed with HTTP {status}.")
            return 1
        if args.expect_completed:
            if state != sequence[-1]["expectedBody"]:
                print("State does not match completed exercise R7.")
                return 1
            print("EXERCISE ONLY: recovered exact R7 completed snapshot.")
            print("Six stored audit actions; Hall C exercise arrivals: 5.")
            return 0
        if state != sequence[0]["expectedBody"]:
            print("Refusing full story: choose a fresh exercise database at R1.")
            return 1
        for example in sequence:
            request = example["request"]
            status, body = call(args.port, token, request["method"], request["path"],
                                request.get("body"))
            if status != example["expectedStatus"] or body != example["expectedBody"]:
                print(f"FAIL {example['name']} (HTTP {status}). Refresh before any retry.")
                return 1
            print(f"PASS {example['name']} (HTTP {status})")
        print("EXERCISE ONLY: 17/17 live HTTP examples matched; final revision R7.")
        return 0
    except (OSError, ValueError, http.client.HTTPException):
        print("Local exercise demo failed. Check server, port and token file; do not share token.")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
