"""Pure-logic tests for the hiring pipeline (no database or server needed)."""
import unittest

from hiring_pipeline import integrity_summary, local_time_text, DEFAULT_STAGES, INTERNSHIP_STAGES, QUESTION_BANK, current_stage, job_pipeline, rejection_feedback, stage_kind


class HiringPipelineLogicTests(unittest.TestCase):
    def test_default_stages_depend_on_job_type(self):
        self.assertEqual(job_pipeline({"type": "Full-time"})["stages"], DEFAULT_STAGES)
        self.assertEqual(job_pipeline({"type": "Internship"})["stages"], INTERNSHIP_STAGES)

    def test_custom_stages_and_auto_rule_are_used(self):
        job = {"pipeline": {"stages": ["Applied", "Coding Test", "Offer"], "auto_advance_score": 75}}
        self.assertEqual(job_pipeline(job), {"stages": ["Applied", "Coding Test", "Offer"], "auto_advance_score": 75})

    def test_stage_kinds_drive_candidate_features(self):
        self.assertEqual(stage_kind("Online Assessment"), "assessment")
        self.assertEqual(stage_kind("Coding Test"), "assessment")
        self.assertEqual(stage_kind("Architecture Interview"), "interview")
        self.assertEqual(stage_kind("Offer"), "offer")
        self.assertEqual(stage_kind("Hired"), "hired")
        self.assertEqual(stage_kind("Screening"), "screening")
        self.assertEqual(stage_kind("Rejected"), "rejected")

    def test_current_stage_falls_back_for_older_applications(self):
        job = {"type": "Full-time"}
        self.assertEqual(current_stage({"status": "Under review"}, job), "Applied")
        self.assertEqual(current_stage({"status": "Screening"}, job), "Screening")
        self.assertEqual(current_stage({"pipelineStage": "Offer", "status": "x"}, job), "Offer")
        # statuses from the older Select / Shortlist / Reject buttons
        self.assertEqual(current_stage({"status": "Shortlisted"}, job), "Online Assessment")
        self.assertEqual(current_stage({"status": "Selected"}, job), "Hired")

    def test_rejection_feedback_uses_skill_gaps(self):
        feedback = rejection_feedback({"enterpriseEvaluation": {"skill_gaps": ["Docker", "Kubernetes"]}})
        self.assertIn("Docker", feedback["suggestions"][0])
        self.assertTrue(any("GitHub" in tip for tip in feedback["suggestions"]))

    def test_integrity_summary_flags_outside_help(self):
        self.assertIsNone(integrity_summary(None))
        clean = integrity_summary({"integrity": {"tab_hidden": 0, "window_blur": 1, "away_ms": 4000}})
        self.assertFalse(clean["flagged"])
        self.assertEqual(clean["left_test"], 1)
        many_switches = integrity_summary({"integrity": {"tab_hidden": 2, "window_blur": 1, "away_ms": 9000}})
        self.assertTrue(many_switches["flagged"])          # left 3 times
        long_away = integrity_summary({"integrity": {"tab_hidden": 1, "away_ms": 61000}})
        self.assertTrue(long_away["flagged"])              # away 61 s
        copying = integrity_summary({"integrity": {"copy_attempt": 2, "paste_attempt": 1}})
        self.assertTrue(copying["flagged"])                # 3 copy/paste attempts
        self.assertEqual(copying["copy_paste_attempts"], 3)

    def test_email_times_use_sri_lanka_time(self):
        self.assertEqual(local_time_text("2026-12-05T05:00:00+00:00"), "05 Dec 2026, 10:30 AM (Sri Lanka time)")
        self.assertEqual(local_time_text("2026-12-05T18:45:00Z"), "06 Dec 2026, 12:15 AM (Sri Lanka time)")

    def test_question_bank_answers_are_valid(self):
        for question, options, answer, topic in QUESTION_BANK:
            self.assertTrue(question and topic)
            self.assertEqual(len(options), 4)
            self.assertTrue(0 <= answer < 4)


if __name__ == "__main__":
    unittest.main()
