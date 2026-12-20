"""Exercise only. Run from the repo root. Each run uses a new local database."""
import json
from pathlib import Path
from tempfile import mkdtemp

from storage import StoredSession


def main():
    root = Path(__file__).resolve().parents[1]
    base = json.loads((root / "frontend/public/scenario.json").read_text())
    build = root / "build"
    build.mkdir(exist_ok=True)
    path = Path(mkdtemp(prefix="exercise-", dir=build)) / "session.sqlite3"

    def reopen():
        return StoredSession(path, base)

    print("EXERCISE ONLY | scripted synthetic acknowledgements | local SQLite")
    print("File:", path.relative_to(root))
    session = reopen()
    session.review(5, 1)
    first = session.approve("Alpha", "Hotel B", 2, "approval-1")
    print("R3 | Hotel B:", first["plan"]["minutes"], "min")
    session.close_edge("K-I", 3, "closure-1")
    session = reopen()
    before = session.snapshot()
    print("R4 | Reopened:", before["plan"]["status"])
    print("Replacement:", session.proposals()["plans"][0]["minutes"], "min")
    isolated = session.simulate({"close": ["J-I"]})
    print("Additional closure:", isolated["covered"], "/ 5,",
          isolated["plans"][0]["minutes"] if isolated["plans"] else "N/A")
    print("Temporary J:", session.simulate({"openJ": True})["plans"][0]["minutes"], "min")
    if reopen().snapshot() != before:
        raise RuntimeError("Simulation changed the stored state")
    revised = session.approve("Alpha", "Hall C", 4, "approval-2")
    pid = revised["plan"]["id"]
    session.advance(pid, "CONTACTED", 5)
    reopen().advance(pid, "ARRIVED", 6)
    final = reopen().snapshot()
    print("R7 | Reopened:", final["incident"]["status"], final["plan"]["status"])
    for site in final["refuges"]:
        print(site["id"], "| free", site["free"], "| held", site["held"],
              "| exercise arrivals", site["occupied_since_start"])


if __name__ == "__main__":
    main()
