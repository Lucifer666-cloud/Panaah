"""Local, single-incident exercise lifecycle; never a real dispatch service.

The existing v1 HTTP API deliberately does not expose these mutations.
A lock protects this one in-memory session, not multiple processes or AWS.
"""
from copy import deepcopy
from threading import RLock

from app import simulate as run_planner


class SessionConflict(ValueError):
    """A stale revision, conflicting replay, or invalid state transition."""


def _find(items, identifier):
    return next(item for item in items if item["id"] == identifier)


def _check_id(identifier):
    if not isinstance(identifier, str) or not identifier.strip() or len(identifier) > 100:
        raise ValueError("Expected a non-empty identifier (at most 100 characters)")


class ExerciseSession:
    def __init__(self, baseline):
        self._lock = RLock()
        self._state = deepcopy(baseline)
        self._state["incident"]["status"] = "REPORTED"
        self._state["plan"] = None
        self._state["audit"] = []
        for team in self._state["teams"]:
            team["assignment"] = None
        for refuge in self._state["refuges"]:
            refuge["held"] = 0
            refuge["occupied_since_start"] = 0
        self._replays = {}

    def snapshot(self):
        with self._lock:
            return deepcopy(self._state)

    def _planning_state(self, state):
        """A proposed replacement may reclaim this incident's own reservation."""
        base = deepcopy(state)
        plan = base["plan"]
        if plan is not None and plan["status"] != "COMPLETED":
            refuge = _find(base["refuges"], plan["refuge"])
            refuge["free"] += plan["people"]
        return base

    def proposals(self):
        with self._lock:
            status = self._state["incident"]["status"]
            if status not in {"REVIEWED", "ASSIGNED"}:
                raise SessionConflict("Review incident before planning; no planning after contact")
            return run_planner(self._planning_state(self._state), {})

    def simulate(self, edits):
        """Read-only counterfactual, including the current operational closures."""
        with self._lock:
            if self._state["incident"]["status"] not in {"REVIEWED", "ASSIGNED"}:
                raise SessionConflict("Simulation requires a reviewed, pre-contact incident")
            return run_planner(self._planning_state(self._state), edits)

    def _mutate(self, revision, kind, payload, action, operation_id=None):
        if type(revision) is not int:
            raise ValueError("revision must be an integer")
        if operation_id is not None:
            _check_id(operation_id)
        key = (kind, operation_id) if operation_id is not None else None
        signature = (revision, deepcopy(payload))
        with self._lock:
            if key is not None and key in self._replays:
                previous_signature, receipt = self._replays[key]
                if signature != previous_signature:
                    raise SessionConflict("Identifier already used with different input")
                return deepcopy(receipt)
            if self._state["revision"] != revision:
                raise SessionConflict("Stale revision; refresh before trying again")

            # Changes are prepared on a copy: an error never releases a live hold.
            updated = deepcopy(self._state)
            details = action(updated)
            updated["revision"] += 1
            updated["audit"].append(
                {"revision": updated["revision"], "action": kind, **details}
            )
            receipt = {
                "mode": "EXERCISE",
                "revision": updated["revision"],
                "incident": deepcopy(updated["incident"]),
                "plan": deepcopy(updated["plan"]),
            }
            self._state = updated
            if key is not None:
                self._replays[key] = (signature, deepcopy(receipt))
            return receipt

    def review(self, people, revision):
        if type(people) is not int or not 1 <= people <= 100:
            raise ValueError("people must be an integer from 1 to 100")

        def action(state):
            if state["incident"]["status"] != "REPORTED":
                raise SessionConflict("Incident has already been reviewed")
            state["incident"].update(people=people, status="REVIEWED")
            return {"people": people}

        return self._mutate(revision, "REVIEW", {"people": people}, action)

    def approve(self, team, refuge, revision, request_id):
        for identifier in (team, refuge, request_id):
            _check_id(identifier)

        def action(state):
            old = state["plan"]
            incident = state["incident"]
            if incident["status"] == "REVIEWED":
                if old is not None:
                    raise SessionConflict("Unexpected existing plan")
            elif incident["status"] == "ASSIGNED":
                if old is None or old["status"] != "NEEDS_REVIEW":
                    raise SessionConflict("There is already an approved plan")
            else:
                raise SessionConflict("Approval requires review before contact")

            candidates = run_planner(self._planning_state(state), {})["plans"]
            candidate = next(
                (p for p in candidates if p["team"] == team and p["refuge"] == refuge),
                None,
            )
            if candidate is None:
                raise SessionConflict("Selected team/refuge is not eligible")
            people = incident["people"]

            # Release the old reservation and reserve the replacement atomically.
            if old is not None:
                old_refuge = _find(state["refuges"], old["refuge"])
                old_refuge["held"] -= old["people"]
                old_refuge["free"] += old["people"]
                _find(state["teams"], old["team"])["assignment"] = None

            new_refuge = _find(state["refuges"], refuge)
            new_team = _find(state["teams"], team)
            if new_refuge["free"] < people or new_team["assignment"] is not None:
                raise SessionConflict("Capacity or assignment changed")
            new_refuge["free"] -= people
            new_refuge["held"] += people
            plan_id = f"P-{incident['id']}-R{revision + 1}"
            new_team["assignment"] = plan_id
            state["plan"] = {
                **deepcopy(candidate),
                "id": plan_id,
                "people": people,
                "status": "APPROVED",
                "invalidated_edges": [],
            }
            incident["status"] = "ASSIGNED"
            return {"request_id": request_id, "plan_id": plan_id,
                    "supersedes": old["id"] if old else None}

        return self._mutate(revision, "APPROVE", {"team": team, "refuge": refuge},
                            action, request_id)

    def close_edge(self, edge_id, revision, event_id):
        for identifier in (edge_id, event_id):
            _check_id(identifier)

        def action(state):
            edge_keys = {frozenset((a, b)): a + "-" + b for a, b, _ in state["edges"]}
            if edge_id not in edge_keys.values():
                raise ValueError("Use a canonical road ID from the exercise graph")
            if edge_id in state["closed"]:
                raise SessionConflict("Edge is already closed")
            state["closed"] = sorted(state["closed"] + [edge_id])
            plan = state["plan"]
            affected = False
            if plan is not None and plan["status"] != "COMPLETED":
                path_keys = {
                    edge_keys[frozenset((a, b))]
                    for a, b in zip(plan["path"], plan["path"][1:])
                }
                if edge_id in path_keys:
                    affected = True
                    plan["status"] = "NEEDS_REVIEW"
                    plan["invalidated_edges"] = sorted(
                        set(plan["invalidated_edges"] + [edge_id])
                    )
            # Even when invalidated, preserve the reservation for human review.
            return {"event_id": event_id, "edge_id": edge_id,
                    "affected_plan_id": plan["id"] if affected else None}

        return self._mutate(revision, "CLOSE_EDGE", {"edge_id": edge_id},
                            action, event_id)

    def advance(self, plan_id, status, revision):
        _check_id(plan_id)
        if status not in ("CONTACTED", "ARRIVED"):
            raise ValueError("status must be CONTACTED or ARRIVED")

        def action(state):
            plan = state["plan"]
            incident = state["incident"]
            if plan is None or plan["id"] != plan_id or plan["status"] != "APPROVED":
                raise SessionConflict("Active approved plan required")
            expected = {"CONTACTED": "ASSIGNED", "ARRIVED": "CONTACTED"}[status]
            if incident["status"] != expected:
                raise SessionConflict("Invalid lifecycle transition")
            incident["status"] = status
            if status == "ARRIVED":
                refuge = _find(state["refuges"], plan["refuge"])
                refuge["held"] -= plan["people"]
                refuge["occupied_since_start"] += plan["people"]
                _find(state["teams"], plan["team"])["assignment"] = None
                plan["status"] = "COMPLETED"
            return {"plan_id": plan_id, "status": status}

        return self._mutate(revision, "ADVANCE", {"plan_id": plan_id, "status": status},
                            action)
