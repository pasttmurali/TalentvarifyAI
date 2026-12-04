import unittest

from hiring_pipeline import INTEGRITY_EVENTS, integrity_summary


class ProctoringTests(unittest.TestCase):
    def test_camera_events_are_accepted(self):
        for event in ("no_face", "multiple_faces", "looking_away", "camera_off", "devtools_attempt", "second_screen"):
            self.assertIn(event, INTEGRITY_EVENTS)

    def test_clean_camera_attempt_is_not_flagged(self):
        summary = integrity_summary({"integrity": {}, "camera_consent": True, "snapshot_count": 12})
        self.assertFalse(summary["flagged"])
        self.assertTrue(summary["camera_proctored"])
        self.assertEqual(summary["snapshots"], 12)

    def test_another_person_or_camera_off_is_flagged(self):
        self.assertTrue(integrity_summary({"integrity": {"multiple_faces": 1}})["flagged"])
        self.assertTrue(integrity_summary({"integrity": {"camera_off": 1}})["flagged"])
        self.assertTrue(integrity_summary({"integrity": {"devtools_attempt": 1}})["flagged"])

    def test_looking_away_flagged_after_repeats(self):
        self.assertFalse(integrity_summary({"integrity": {"looking_away": 4}})["flagged"])
        self.assertTrue(integrity_summary({"integrity": {"looking_away": 5}})["flagged"])

    def test_face_missing_flagged_after_repeats(self):
        self.assertFalse(integrity_summary({"integrity": {"no_face": 2}})["flagged"])
        self.assertTrue(integrity_summary({"integrity": {"no_face": 3}})["flagged"])


if __name__ == "__main__":
    unittest.main()
