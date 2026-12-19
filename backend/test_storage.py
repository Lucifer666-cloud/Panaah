"""Exercise only. These tests use disposable local files, never AWS."""
import json
import multiprocessing
import sqlite3
import unittest
from contextlib import closing
from pathlib import Path
from tempfile import TemporaryDirectory

from session import SessionConflict
from storage import StoredSession


def _compete(path, baseline, gate, results, team):
    session = StoredSession(path, baseline)
    gate.wait(timeout=15)
    try:
        session.approve(team, "Hotel B", 2, "request-" + team)
        results.put("approved")
    except SessionConflict as exc:
        results.put(str(exc))


class StorageTests(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "exercise.db"
        public = Path(__file__).resolve().parents[1] / "frontend/public"
        self.base = json.loads((public / "scenario.json").read_text())
        self.store = self.reopen()
        self.store.review(5, 1)

    def reopen(self):
        return StoredSession(self.path, self.base)

    def test_reopen_and_replay(self):
        first = self.store.approve("Alpha", "Hotel B", 2, "a")
        closure = self.reopen().close_edge("K-I", 3, "e")
        before = self.reopen().snapshot()
        self.assertEqual(self.reopen().approve("Alpha", "Hotel B", 2, "a"), first)
        self.assertEqual(self.reopen().close_edge("K-I", 3, "e"), closure)
        with self.assertRaises(SessionConflict):
            self.reopen().approve("Bravo", "Hotel B", 2, "a")
        with self.assertRaises(SessionConflict):
            self.reopen().close_edge("J-I", 3, "e")
        self.assertEqual(before, self.reopen().snapshot())

    def test_story_survives_independent_connections(self):
        self.assertEqual(self.store.proposals()["plans"][0]["minutes"], 31)
        self.store.approve("Alpha", "Hotel B", 2, "a")
        self.reopen().close_edge("K-I", 3, "e")
        state = self.reopen().snapshot()
        self.assertEqual(state["plan"]["status"], "NEEDS_REVIEW")
        self.assertEqual(self.store.simulate({"close": ["J-I"]})["plans"], [])
        self.assertEqual(self.store.simulate({"openJ": True})["plans"][0]["minutes"], 22)
        self.assertEqual(self.reopen().snapshot(), state)
        self.assertEqual(self.store.proposals()["plans"][0]["minutes"], 35)
        pid = self.reopen().approve("Alpha", "Hall C", 4, "b")["plan"]["id"]
        self.reopen().advance(pid, "CONTACTED", 5)
        self.store.advance(pid, "ARRIVED", 6)
        final = self.reopen().snapshot()
        self.assertEqual(final["revision"], 7)
        self.assertEqual(final["plan"]["status"], "COMPLETED")
        self.assertEqual(len(final["audit"]), 6)
        self.assertTrue(all(t["assignment"] is None for t in final["teams"]))
        self.assertEqual(
            {r["id"]: (r["free"], r["held"], r["occupied_since_start"])
             for r in final["refuges"]},
            {"Shelter A": (10, 0, 0), "Hall C": (25, 0, 5), "Hotel B": (8, 0, 0)},
        )

    def test_two_processes_one_winner(self):
        ctx = multiprocessing.get_context("spawn")
        gate, results = ctx.Barrier(2), ctx.Queue()
        workers = [ctx.Process(target=_compete, args=(self.path, self.base, gate, results, team))
                   for team in ("Alpha", "Bravo")]
        try:
            for worker in workers:
                worker.start()
            for worker in workers:
                worker.join(timeout=25)
                self.assertEqual(worker.exitcode, 0)
            self.assertCountEqual(
                [results.get(timeout=5) for _ in workers],
                ["approved", "Stale revision; refresh before trying again"],
            )
        finally:
            for worker in workers:
                if worker.is_alive():
                    worker.terminate()
                    worker.join()
            results.close()
        state = self.reopen().snapshot()
        self.assertEqual(state["revision"], 3)
        hotel = next(r for r in state["refuges"] if r["id"] == "Hotel B")
        self.assertEqual((hotel["free"], hotel["held"]), (3, 5))
        self.assertEqual(sum(bool(t["assignment"]) for t in state["teams"]), 1)

    def test_rollback_after_revision_update(self):
        before = self.store.snapshot()
        with closing(sqlite3.connect(self.path)) as db:
            db.execute("""CREATE TRIGGER fail_insert BEFORE INSERT ON commands
                          BEGIN SELECT RAISE(ABORT, 'test failure'); END""")
        with self.assertRaisesRegex(sqlite3.IntegrityError, "test failure"):
            self.store.approve("Alpha", "Hotel B", 2, "a")
        self.assertEqual(self.reopen().snapshot(), before)

    def test_reject_changed_baseline(self):
        with self.assertRaisesRegex(ValueError, "changed baseline"):
            StoredSession(self.path, {**self.base, "closed": []})
        self.assertEqual(self.reopen().snapshot()["revision"], 2)

    def test_missing_log_entry_fails_closed(self):
        with closing(sqlite3.connect(self.path)) as db, db:
            db.execute("DELETE FROM commands WHERE revision=2")
        with self.assertRaisesRegex(ValueError, "Incomplete"):
            self.reopen()

    def test_invalid_replacement_preserves_prior_hold(self):
        self.store.approve("Alpha", "Hotel B", 2, "a")
        self.store.close_edge("K-I", 3, "e")
        before = self.store.snapshot()
        with self.assertRaises(SessionConflict):
            self.store.approve("Alpha", "Temporary J", 4, "bad")
        self.assertEqual(before, self.reopen().snapshot())
