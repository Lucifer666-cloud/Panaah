"""EXERCISE ONLY. Synthetic, operator-only Sarathi tool selection.

The model gets a fixed question and tool schemas, never a live report, a
database, credentials, or a write tool. It requests exactly one tool. The
planner computes the evidence and Python renders it, not model-generated
travel times or claims. No HTTP routes and no model call by default.
"""
import argparse
import copy
import json
import os
from pathlib import Path

from api_v2 import InvalidInput, validate
from session import ExerciseSession

LIMITATIONS = ("Synthetic schematic only; times exclude loading. No real road safety "
               "assessment, contact, dispatch or reservation. Human review required.")
# (fixture phase, fixed question, verified tool intent, exact expected arguments)
CASES = {
    "incident": (4, "What is the current exercise incident?", "get_incident", {}),
    "resources": (4, "Which teams and refuge capacities are recorded?", "get_resources", {}),
    "network": (4, "Which roads are closed in this exercise?", "get_network_status", {}),
    "initial-plan": (2, "What is the fastest eligible initial proposal?", "get_proposals", {}),
    "replacement": (4, "What is the fastest eligible replacement proposal?", "get_proposals", {}),
    "current-plan": (4, "Why does the previously approved plan need review?", "explain_plan", {}),
    "both-roads": (4, "What if J-I also closes?", "simulate", {"edits": {"close": ["J-I"]}}),
    "temporary-j": (4, "Instead, what if a temporary refuge opens at J?",
                    "simulate", {"edits": {"openJ": True}}),
    "remove-alpha": (2, "What if Alpha is unavailable?", "simulate", {"edits": {"removeTeam": "Alpha"}}),
    "eleven-people": (2, "What if the group contains 11 people?", "simulate", {"edits": {"people": 11}}),
}
DESCRIPTIONS = {
    "get_incident": "Read the synthetic incident and its lifecycle state.",
    "get_resources": "Read recorded teams, seats, assignments, refuge free and held places.",
    "get_network_status": "Read operational graph and road closures.",
    "get_proposals": "Compute eligible ranked proposals from the current exercise revision.",
    "explain_plan": "Read the existing approved or invalidated plan, reasons and replacement proposals.",
    "simulate": "Compute a hypothetical case without changing the current exercise. Use canonical road IDs.",
}


def fixture():
    packaged = Path(__file__).with_name("scenario.json")
    path = packaged if packaged.is_file() else Path(__file__).resolve().parents[1] / "frontend/public/scenario.json"
    return json.loads(path.read_text(encoding="utf-8"))


def _scripted_session(phase):
    """Build a fresh PRIVATE synthetic replay, never connect to operational storage."""
    baseline = fixture()
    if baseline.get("mode") != "EXERCISE" or baseline.get("revision") != 1:
        raise ValueError("Expected the committed synthetic fixture")
    session = ExerciseSession(baseline)
    session.review(5, 1)
    if phase == 4:
        session.approve("Alpha", "Hotel B", 2, "sarathi-exercise-approval")
        session.close_edge("K-I", 3, "sarathi-exercise-closure")
    elif phase != 2:
        raise ValueError("Unknown fixture phase")
    return session


def _case(case):
    if type(case) is not str or case not in CASES:
        raise ValueError("Choose an allowlisted synthetic case")
    return CASES[case]


def tool_specs(roads):
    """Bedrock Converse toolSpec list. Python independently checks all inputs."""
    edits = {"type": "object", "properties": {
        "close": {"type": "array", "items": {"type": "string", "enum": sorted(roads)}},
        "openJ": {"type": "boolean"},
        "removeTeam": {"type": "string", "enum": ["Alpha", "Bravo"]},
        "people": {"type": "integer", "minimum": 1, "maximum": 100},
    }, "additionalProperties": False}
    specs = []
    for name, description in DESCRIPTIONS.items():
        schema = {"type": "object", "properties": {}, "additionalProperties": False}
        if name == "simulate":
            schema["properties"] = {"edits": edits}
            schema["required"] = ["edits"]
        specs.append({"toolSpec": {"name": name, "description": description,
                                   "inputSchema": {"json": schema}}})
    return specs


def execute_tool(session, name, args):
    """Only read/simulate branches; no getattr, network or model-controlled code."""
    before = session.snapshot()
    if type(name) is not str or name not in DESCRIPTIONS or type(args) is not dict:
        raise InvalidInput("Unsupported tool")
    if name == "simulate":
        if set(args) != {"edits"}:
            raise InvalidInput("Invalid simulation arguments")
        roads = {f"{a}-{b}" for a, b, _ in before["edges"]}
        validate("/v2/simulate", {"revision": before["revision"], "edits": args["edits"]}, roads)
        evidence = session.simulate(args["edits"])
    else:
        if args:
            raise InvalidInput("Unexpected tool arguments")
        if name == "get_incident":
            evidence = before["incident"]
        elif name == "get_resources":
            evidence = {"teams": before["teams"], "refuges": before["refuges"]}
        elif name == "get_network_status":
            evidence = {"edges": before["edges"], "closed": before["closed"]}
        elif name == "get_proposals":
            evidence = session.proposals()
        elif name == "explain_plan":
            evidence = {"priorPlan": before["plan"], "proposals": session.proposals()}
    if before != session.snapshot():
        raise RuntimeError("Exercise isolation failure")
    return copy.deepcopy(evidence)


def _ranked(result):
    plans = result["plans"]
    coverage = f"{result['covered']}/{result['people']} modeled people covered"
    if not plans:
        return f"{coverage}; no eligible plan; time N/A."
    top = plans[0]
    return (f"{coverage}; top proposal {top['team']} -> {top['refuge']}, "
            f"{top['minutes']} simulated minutes; path {' -> '.join(top['path'])}.")


def _explain(name, evidence):
    if name in ("get_proposals", "simulate"):
        return _ranked(evidence)
    if name == "explain_plan":
        plan = evidence["priorPlan"]
        if plan is None:
            return "No existing approved exercise plan. " + _ranked(evidence["proposals"])
        closure = ", ".join(plan["invalidated_edges"]) or "none"
        return (f"Prior plan {plan['id']} is {plan['status']}; affected roads: {closure}. "
                f"Its historical estimate was {plan['minutes']} minutes, not a current recommendation. "
                + _ranked(evidence["proposals"]))
    if name == "get_incident":
        return f"Incident {evidence['id']}: {evidence['people']} modeled people; status {evidence['status']}."
    if name == "get_network_status":
        return "Recorded exercise closures: " + (", ".join(evidence["closed"]) or "none") + "."
    return ("Team and refuge records are shown in evidence. Held places are reservations, "
            "not arrivals or actual occupancy.")


def _result(case, session, name, args, source):
    evidence = execute_tool(session, name, args)
    revision = session.snapshot()["revision"]
    return {"ok": True, "mode": "EXERCISE", "source": source, "case": case,
            "snapshotId": f"SYNTHETIC-I-01-R{revision}", "revision": revision,
            "tool": name, "arguments": copy.deepcopy(args),
            "answer": _explain(name, evidence), "evidence": evidence,
            "limitations": LIMITATIONS}


def offline(case):
    phase, _, name, args = _case(case)
    # Deliberately scripted, NOT an LLM inference and NOT an automatic fallback.
    return _result(case, _scripted_session(phase), name, args, "DETERMINISTIC_OFFLINE")


def _failure(case, code):
    return {"ok": False, "mode": "EXERCISE", "source": "BEDROCK_TOOL_SELECTION",
            "case": case, "error": {"code": code, "message": "No verified model-assisted answer. "
                 "Use the separately labelled offline evidence mode."}, "limitations": LIMITATIONS}


def bedrock_case(case, client, model_id):
    """One Converse request; no retry, follow-up model call, or unverified prose."""
    phase, question, expected_name, expected_args = _case(case)
    session = _scripted_session(phase)
    snapshot = session.snapshot()
    roads = {f"{a}-{b}" for a, b, _ in snapshot["edges"]}
    try:
        response = client.converse(
            modelId=model_id,
            system=[{"text": "EXERCISE ONLY. Request exactly one read-only tool matching the question. "
                    "Use canonical road IDs. Operational closures already apply; edits are independent "
                    "counterfactuals. For simulate, include only explicitly requested edits. "
                    "Do not answer with prose, dispatch, approve, or change state."}],
            messages=[{"role": "user", "content": [{"text": (
                f"Synthetic incident I-01, revision {phase}. Already closed: "
                f"{', '.join(snapshot['closed'])}. {question}")}]}],
            inferenceConfig={"maxTokens": 256, "temperature": 0},
            toolConfig={"tools": tool_specs(roads)},
        )
    except Exception:
        return _failure(case, "MODEL_UNAVAILABLE")
    try:
        if response["stopReason"] != "tool_use":
            raise InvalidInput("Expected exactly one tool use")
        message = response["output"]["message"]
        if message["role"] != "assistant" or type(message["content"]) is not list:
            raise InvalidInput("Invalid tool response")
        requests = [block["toolUse"] for block in message["content"] if "toolUse" in block]
        if len(requests) != 1:
            raise InvalidInput("Tool limit exceeded or absent")
        request = requests[0]
        if (type(request["toolUseId"]) is not str or not request["toolUseId"]
                or len(request["toolUseId"]) > 128):
            raise InvalidInput("Invalid tool request ID")
        name, args = request["name"], request["input"]
        # Reject wrong or additional arguments EVEN if they are legal tools/edits.
        # Strict JSON comparison distinguishes true from 1 and 11.0 from 11.
        if name != expected_name or json.dumps(args, sort_keys=True, allow_nan=False) != json.dumps(
                expected_args, sort_keys=True, allow_nan=False):
            raise InvalidInput("Requested tool does not match this fixed test case")
        return _result(case, session, name, args, "BEDROCK_TOOL_SELECTION")
    except (KeyError, TypeError, ValueError, AttributeError, IndexError):
        return _failure(case, "TOOL_REQUEST_REJECTED")
    except Exception:
        return _failure(case, "EVIDENCE_UNAVAILABLE")


def handler(event, context):
    """Only for a SEPARATE IAM-invoked Lambda, never API Gateway or function URL."""
    if (type(event) is not dict or set(event) != {"case", "confirm"}
            or event["confirm"] != "EXERCISE_ONLY_BEDROCK"
            or type(event["case"]) is not str or event["case"] not in CASES):
        return {"ok": False, "mode": "EXERCISE", "error": {"code": "INVALID_EXERCISE_EVENT"}}
    try:
        import boto3
        from botocore.config import Config
        client = boto3.client("bedrock-runtime", config=Config(
            connect_timeout=2, read_timeout=12, retries={"total_max_attempts": 1, "mode": "standard"}))
        return bedrock_case(event["case"], client, os.environ["MODEL_ID"])
    except Exception:
        return _failure(event["case"], "MODEL_UNAVAILABLE")


def main():
    parser = argparse.ArgumentParser(description="EXERCISE ONLY — deterministic Sarathi evidence; no AWS")
    parser.add_argument("--case", choices=list(CASES) + ["all"], required=True)
    parser.add_argument("--json", action="store_true", help="Include full evidence and rejected pairs")
    args = parser.parse_args()
    cases = CASES if args.case == "all" else [args.case]
    print("EXERCISE ONLY | DETERMINISTIC OFFLINE | no model or cloud call")
    for case in cases:
        result = offline(case)
        if args.json:
            print(json.dumps(result, indent=2, ensure_ascii=True))
        else:
            print(f"{result['snapshotId']} | {case} | {result['tool']} | {result['answer']}")
    print(LIMITATIONS)


if __name__ == "__main__":
    main()
