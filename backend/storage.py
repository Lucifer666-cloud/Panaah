"""Exercise-only local storage. No AWS calls, HTTP routes or real reports.

A trusted local file stores one synthetic incident, its original fixture and
an ordered command history. Replay reuses the pure lifecycle rules, including
their request/event ID checks. Intended for short, single-incident exercises.
"""
import json
import sqlite3
from contextlib import closing
from pathlib import Path

from session import ExerciseSession, SessionConflict


def _apply(session, command, args, revision):
    # Explicit allowlist. Never resolve a method name supplied by stored data.
    if command == "review":
        return session.review(args["people"], revision)
    if command == "approve":
        return session.approve(args["team"], args["refuge"], revision, args["request_id"])
    if command == "closure":
        return session.close_edge(args["edge_id"], revision, args["event_id"])
    if command == "advance":
        return session.advance(args["plan_id"], args["status"], revision)
    raise ValueError("Unknown exercise command")


class StoredSession:
    """Same exercise operations as ExerciseSession, persisted on local disk."""

    def __init__(self, path, baseline):
        if str(path) == ":memory:":
            raise ValueError("Choose a local database file")
        self.path = Path(path).resolve()
        if baseline.get("mode") != "EXERCISE" or type(baseline.get("revision")) is not int:
            raise ValueError("Expected a versioned exercise fixture")
        self._fixture = json.dumps(baseline, sort_keys=True, allow_nan=False)
        with closing(self._connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            db.execute("""CREATE TABLE IF NOT EXISTS exercise (
                id INTEGER PRIMARY KEY CHECK(id = 1),
                schema_version INTEGER NOT NULL,
                fixture TEXT NOT NULL,
                revision INTEGER NOT NULL
            )""")
            db.execute("""CREATE TABLE IF NOT EXISTS commands (
                revision INTEGER PRIMARY KEY,
                kind TEXT NOT NULL,
                args TEXT NOT NULL
            )""")
            db.execute(
                "INSERT OR IGNORE INTO exercise VALUES (1, 1, ?, ?)",
                (self._fixture, baseline["revision"]),
            )
            self._restore(db)

    def _connect(self):
        return sqlite3.connect(self.path, timeout=5, isolation_level=None)

    def _restore(self, db):
        version, fixture, head = db.execute(
            "SELECT schema_version, fixture, revision FROM exercise WHERE id=1"
        ).fetchone()
        if version != 1 or fixture != self._fixture:
            raise ValueError("Incompatible exercise file or changed baseline")
        baseline = json.loads(fixture)
        session = ExerciseSession(baseline)
        current = baseline["revision"]
        for revision, kind, args in db.execute(
            "SELECT revision, kind, args FROM commands ORDER BY revision"
        ):
            if revision != current + 1:
                raise ValueError("Gap in exercise history")
            try:
                result = _apply(session, kind, json.loads(args), current)
            except SessionConflict as exc:
                # A conflict in committed history means corruption, not a
                # new request conflicting with current state.
                raise ValueError("Invalid exercise history") from exc
            if result["revision"] != revision:
                raise ValueError("Invalid exercise history")
            current = revision
        if head != current:
            raise ValueError("Incomplete exercise history")
        return session, head

    def _read(self):
        with closing(self._connect()) as db, db:
            db.execute("BEGIN")
            return self._restore(db)[0]

    def snapshot(self):
        return self._read().snapshot()

    def proposals(self):
        return self._read().proposals()

    def simulate(self, edits):
        return self._read().simulate(edits)

    def _write(self, kind, args, revision):
        with closing(self._connect()) as db, db:
            # Serialize independent writers before reading the current revision.
            db.execute("BEGIN IMMEDIATE")
            session, current = self._restore(db)
            receipt = _apply(session, kind, args, revision)
            if receipt["revision"] <= current:
                # An exact retry returns its historical receipt, without a write.
                return receipt
            changed = db.execute(
                "UPDATE exercise SET revision=? WHERE id=1 AND revision=?",
                (receipt["revision"], revision),
            )
            if changed.rowcount != 1:
                raise SessionConflict("Stale revision")
            db.execute(
                "INSERT INTO commands VALUES (?, ?, ?)",
                (receipt["revision"], kind, json.dumps(args, allow_nan=False)),
            )
            return receipt

    def review(self, people, revision):
        return self._write("review", {"people": people}, revision)

    def approve(self, team, refuge, revision, request_id):
        return self._write("approve", {
            "team": team, "refuge": refuge, "request_id": request_id,
        }, revision)

    def close_edge(self, edge_id, revision, event_id):
        return self._write("closure", {"edge_id": edge_id, "event_id": event_id}, revision)

    def advance(self, plan_id, status, revision):
        return self._write("advance", {"plan_id": plan_id, "status": status}, revision)
