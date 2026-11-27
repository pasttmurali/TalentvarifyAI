"""Pure-logic tests for the fairness report (four-fifths rule, grouping, selection)."""
import unittest

from fairness_report import FOUR_FIFTHS, MIN_GROUP_SIZE, education_level, furthest_stage_index, group_table, location_group, progressed

STAGES = ["Applied", "Screening", "Online Assessment", "Technical Interview", "Offer", "Hired"]


def row(group, selected, score=60):
    return {"facts": {"Location": group}, "progressed": selected, "score": score}


class FairnessReportTests(unittest.TestCase):
    def test_selection_means_moving_past_screening(self):
        self.assertFalse(progressed("Applied", STAGES))
        self.assertFalse(progressed("Screening", STAGES))
        self.assertTrue(progressed("Online Assessment", STAGES))
        self.assertTrue(progressed("Hired", STAGES))
        self.assertFalse(progressed("Rejected", STAGES))

    def test_rejected_candidates_keep_the_stage_they_reached(self):
        application = {"stageHistory": [{"stage": "Applied"}, {"stage": "Online Assessment"}, {"stage": "Rejected"}]}
        self.assertEqual(furthest_stage_index(application, "Rejected", STAGES), 2)
        self.assertEqual(furthest_stage_index({}, "Rejected", STAGES), 0)   # still counted as an applicant
        self.assertEqual(furthest_stage_index({}, "Offer", STAGES), 4)

    def test_four_fifths_rule_flags_low_selection_group(self):
        rows = [row("Colombo", i < 6) for i in range(10)] + [row("Jaffna", i < 2) for i in range(10)]
        table = {g["group"]: g for g in group_table(rows, "Location")}
        self.assertEqual(table["Colombo"]["selection_rate"], 60.0)
        self.assertEqual(table["Jaffna"]["selection_rate"], 20.0)
        self.assertTrue(table["Jaffna"]["flag"])                 # 20/60 = 0.33 < 0.8
        self.assertFalse(table["Colombo"]["flag"])
        self.assertLess(table["Jaffna"]["impact_ratio"], FOUR_FIFTHS)

    def test_small_groups_are_never_flagged(self):
        rows = [row("Colombo", True) for _ in range(10)] + [row("Galle", False) for _ in range(MIN_GROUP_SIZE - 1)]
        table = {g["group"]: g for g in group_table(rows, "Location")}
        self.assertFalse(table["Galle"]["enough_data"])
        self.assertFalse(table["Galle"]["flag"])
        self.assertIsNone(table["Galle"]["impact_ratio"])

    def test_similar_rates_are_not_flagged(self):
        rows = [row("A", i < 5) for i in range(10)] + [row("B", i < 4) for i in range(10)]   # 40/50 = 0.8
        self.assertFalse(any(g["flag"] for g in group_table(rows, "Location")))

    def test_many_groups_are_merged_into_other(self):
        rows = [row(f"City{i}", True) for i in range(10)]
        names = [g["group"] for g in group_table(rows, "Location", max_groups=4)]
        self.assertEqual(len(names), 4)
        self.assertIn("Other", names)

    def test_group_labels(self):
        self.assertEqual(education_level([{"qualification": "MSc in Data Science"}]), "Postgraduate")
        self.assertEqual(education_level([{"qualification": "BSc (Hons) Computer Science"}]), "Bachelor's")
        self.assertEqual(education_level([{"qualification": "HND in Computing"}]), "Diploma / Certificate")
        self.assertEqual(education_level([]), "Not provided")
        self.assertEqual(location_group("colombo, Sri Lanka"), "Colombo")
        self.assertEqual(location_group(""), "Not provided")


if __name__ == "__main__":
    unittest.main()
