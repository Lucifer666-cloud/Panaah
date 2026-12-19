"""Tests of the pure local exercise session; no AWS network calls."""
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

from app import handler, seed
from session import ExerciseSession, SessionConflict


class SessionTests(unittest.TestCase):
    def setUp(self):
        self.baseline = seed()
        self.session = ExerciseSession(self.baseline)
        self.session.review(5, revision=1)

    def refuge(self, name):
        return next(r for r in self.session.snapshot()["refuges"] if r["id"] == name)

    def approval(self):
        return self.session.approve("Alpha", "Hotel B", 2, "approval-1")

    def test_full_story(self):
        self.assertEqual(self.session.proposals()["plans"][0]["minutes"], 31)
        first = self.approval()
        self.assertEqual(self.refuge("Hotel B")["free"], 3)
        self.assertEqual(self.refuge("Hotel B")["held"], 5)
        event = self.session.close_edge("K-I", first["revision"], "closure-1")
        self.assertEqual(event["plan"]["status"], "NEEDS_REVIEW")
        self.assertEqual(self.refuge("Hotel B")["held"], 5)
        self.assertEqual(self.session.proposals()["plans"][0]["minutes"], 35)
        before = self.session.snapshot()
        isolated = self.session.simulate({"close": ["J-I"]})
        self.assertEqual((isolated["covered"], isolated["plans"]), (0, []))
        temporary = self.session.simulate({"openJ": True})
        self.assertEqual(temporary["plans"][0]["minutes"], 22)
        self.assertEqual(self.session.snapshot(), before)
        self.assertEqual(self.session.proposals()["plans"][0]["minutes"], 35)
        second = self.session.approve("Alpha", "Hall C", event["revision"], "approval-2")
        self.assertNotEqual(first["plan"]["id"], second["plan"]["id"])
        self.assertEqual((self.refuge("Hotel B")["free"], self.refuge("Hotel B")["held"]), (8, 0))
        self.assertEqual((self.refuge("Hall C")["free"], self.refuge("Hall C")["held"]), (25, 5))
        pid = second["plan"]["id"]
        contact = self.session.advance(pid, "CONTACTED", second["revision"])
        arrived = self.session.advance(pid, "ARRIVED", contact["revision"])
        self.assertEqual(arrived["plan"]["status"], "COMPLETED")
        self.assertEqual(arrived["incident"]["status"], "ARRIVED")
        hall = self.refuge("Hall C")
        self.assertEqual((hall["free"], hall["held"], hall["occupied_since_start"]), (25, 0, 5))
        self.assertTrue(all(t["assignment"] is None for t in self.session.snapshot()["teams"]))
        self.assertEqual(len(self.session.snapshot()["audit"]), 6)

    def test_duplicate_approval_and_event_are_idempotent(self):
        first = self.approval()
        event = self.session.close_edge("K-I", first["revision"], "closure-1")
        before = self.session.snapshot()
        self.assertEqual(self.approval(), first)
        self.assertEqual(self.session.close_edge("K-I", first["revision"], "closure-1"), event)
        self.assertEqual(self.session.snapshot(), before)
        with self.assertRaises(SessionConflict):
            self.session.close_edge("J-I", first["revision"], "closure-1")
        with self.assertRaises(SessionConflict):
            self.session.approve("Bravo", "Hotel B", 2, "approval-1")
        self.assertEqual(self.session.snapshot(), before)

    def test_unrelated_closure_preserves_approved_plan(self):
        first = self.approval()
        event = self.session.close_edge("B-K", first["revision"], "closure-unrelated")
        self.assertEqual(first["plan"], event["plan"])
        self.assertEqual(self.refuge("Hotel B")["held"], 5)

    def test_stale_revision_rejected(self):
        first = self.approval()
        before = self.session.snapshot()
        with self.assertRaises(SessionConflict):
            self.session.close_edge("K-I", 2, "stale")
        with self.assertRaises(SessionConflict):
            self.session.approve("Alpha", "Hall C", 2, "stale-approval")
        self.assertEqual(self.session.snapshot(), before)
        self.assertEqual(first["revision"], 3)

    def test_failed_reapproval_keeps_old_reservation(self):
        first = self.approval()
        event = self.session.close_edge("K-I", first["revision"], "closure-1")
        before = self.session.snapshot()
        with self.assertRaises(SessionConflict):
            self.session.approve("Bravo", "Hotel B", event["revision"], "bad-approval")
        self.assertEqual(self.session.snapshot(), before)

    def test_insufficient_seats_and_places(self):
        self.session = ExerciseSession(self.baseline)
        self.session.review(11, 1)
        with self.assertRaises(SessionConflict):
            self.session.approve("Bravo", "Hall C", 2, "too-many")
        self.assertEqual(self.refuge("Hall C")["held"], 0)
        self.session = ExerciseSession(self.baseline)
        self.session.review(9, 1)
        with self.assertRaises(SessionConflict):
            self.session.approve("Bravo", "Hotel B", 2, "too-few-places")
        self.assertEqual(self.refuge("Hotel B")["held"], 0)

    def test_competing_holds_same_revision(self):
        start = Barrier(2)

        def attempt(team, request_id):
            start.wait()
            try:
                self.session.approve(team, "Hotel B", 2, request_id)
                return True
            except SessionConflict:
                return False

        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = [
                pool.submit(attempt, team, key)
                for team, key in [("Alpha", "a"), ("Bravo", "b")]
            ]
            self.assertEqual(sum(f.result(timeout=5) for f in outcomes), 1)
        hotel = self.refuge("Hotel B")
        self.assertEqual((hotel["free"], hotel["held"]), (3, 5))
        self.assertEqual(sum(t["assignment"] is not None for t in self.session.snapshot()["teams"]), 1)

    def test_review_and_status_guards(self):
        unreviewed = ExerciseSession(self.baseline)
        with self.assertRaises(SessionConflict):
            unreviewed.approve("Alpha", "Hotel B", 1, "early")
        with self.assertRaises(ValueError):
            unreviewed.review(True, 1)
        first = self.approval()
        pid = first["plan"]["id"]
        before = self.session.snapshot()
        with self.assertRaises(SessionConflict):
            self.session.advance(pid, "ARRIVED", first["revision"])
        self.assertEqual(self.session.snapshot(), before)
        contact = self.session.advance(pid, "CONTACTED", first["revision"])
        event = self.session.close_edge("K-I", contact["revision"], "after-contact")
        self.assertEqual(event["plan"]["status"], "NEEDS_REVIEW")
        with self.assertRaises(SessionConflict):
            self.session.advance(pid, "ARRIVED", event["revision"])
        with self.assertRaises(SessionConflict):
            self.session.approve("Alpha", "Hall C", event["revision"], "after-contact")
        self.assertEqual(self.refuge("Hotel B")["held"], 5)

    def test_invalid_and_already_closed_edges(self):
        before = self.session.snapshot()
        with self.assertRaises(ValueError):
            self.session.close_edge("I-K", 2, "invalid")
        with self.assertRaises(SessionConflict):
            self.session.close_edge("J-S", 2, "already-closed")
        self.assertEqual(self.session.snapshot(), before)

    def test_public_v1_does_not_expose_session_writes(self):
        for path in ("/plans/approve", "/events", "/plans/status"):
            with self.subTest(path=path):
                response = handler({"rawPath": path, "body": "{}"}, None)
                self.assertEqual(response["statusCode"], 404)

    def test_snapshots_and_receipts_are_copies(self):
        before = self.session.snapshot()
        before["refuges"][0]["free"] = 999
        self.assertNotEqual(self.session.snapshot(), before)
        first = self.approval()
        first["plan"]["minutes"] = 0
        self.assertEqual(self.session.snapshot()["plan"]["minutes"], 31)
        self.assertEqual(self.approval()["plan"]["minutes"], 31)
        self.assertEqual(self.baseline["revision"], 1)
        self.assertNotIn("plan", self.baseline)


if __name__ == "__main__":
    unittest.main()
