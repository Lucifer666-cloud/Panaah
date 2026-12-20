"""Run the reproducible Panaah lifecycle locally; no network calls."""
import json
from pathlib import Path

from session import ExerciseSession


def main():
    baseline = json.loads(
        (Path(__file__).resolve().parents[1] / "frontend/public/scenario.json").read_text()
    )
    session = ExerciseSession(baseline)
    reviewed = session.review(5, baseline["revision"])
    print("EXERCISE ONLY — synthetic incident I-01")
    proposal = session.proposals()["plans"][0]
    print(f"R{reviewed['revision']}: proposed {proposal['team']} -> {proposal['refuge']}, {proposal['minutes']} min")
    first = session.approve(proposal["team"], proposal["refuge"], reviewed["revision"], "approval-1")
    print(f"R{first['revision']}: approved {first['plan']['id']}; five places held")
    event = session.close_edge("K-I", first["revision"], "closure-1")
    print(f"R{event['revision']}: K-I closed; prior plan {event['plan']['status']}")
    proposal = session.proposals()["plans"][0]
    print(f"Replacement proposal: {proposal['team']} -> {proposal['refuge']}, {proposal['minutes']} min")
    snapshot = session.snapshot()
    isolated = session.simulate({"close": ["J-I"]})
    temporary = session.simulate({"openJ": True})
    print(f"What-if J-I also closed: {isolated['covered']}/{isolated['people']} covered, time N/A")
    print(f"What-if temporary refuge J: {temporary['plans'][0]['minutes']} min")
    assert session.snapshot() == snapshot
    print("Simulation isolation verified; operational state unchanged")
    second = session.approve(proposal["team"], proposal["refuge"], event["revision"], "approval-2")
    print(f"R{second['revision']}: revised approval; old hold released, new hold reserved")
    pid = second["plan"]["id"]
    contact = session.advance(pid, "CONTACTED", second["revision"])
    print(f"R{contact['revision']}: exercise contact acknowledged")
    arrival = session.advance(pid, "ARRIVED", contact["revision"])
    print(f"R{arrival['revision']}: exercise receipt acknowledged")
    for refuge in session.snapshot()["refuges"]:
        print(f"{refuge['id']}: free={refuge['free']} held={refuge['held']} occupied_since_start={refuge['occupied_since_start']}")


if __name__ == "__main__":
    main()
