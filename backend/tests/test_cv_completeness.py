import unittest

import main
from cv_normalization import normalize_cv_extraction


SUMMARY = ("Machine Learning Engineer building scalable, explainable AI systems for real-world impact. "
           "Boosted model performance in production, deployed cloud inference pipelines.")


class CvCompletenessTests(unittest.TestCase):
    def test_summary_copied_into_headline_falls_back_to_current_job(self):
        result = normalize_cv_extraction({
            "personal_info": {"full_name": "A Person", "headline": SUMMARY},
            "professional_summary": SUMMARY,
            "experience": [{"company": "Veracity", "role": "Senior ML Engineer", "start_date": "2026-06", "is_current": True}],
        }, "A Person Senior ML Engineer Veracity " + SUMMARY)
        self.assertEqual(result["personal_info"]["headline"], "Senior ML Engineer")

    def test_short_headline_is_kept(self):
        result = normalize_cv_extraction({
            "personal_info": {"full_name": "A Person", "headline": "Machine Learning Engineer / Software Engineer"},
            "professional_summary": SUMMARY,
        }, "A Person")
        self.assertEqual(result["personal_info"]["headline"], "Machine Learning Engineer / Software Engineer")

    def test_references_are_kept_and_cleaned(self):
        result = normalize_cv_extraction({
            "personal_info": {"full_name": "A Person"},
            "references": [
                {"name": "Prof. Roshan G. Ragel", "title": "Former Head of Department", "email": "roshanr@eng.pdn.ac.lk"},
                {"name": "", "title": "no name is dropped"},
                {"name": "Keerththanan P.", "email": "not-an-email"},
            ],
        }, "A Person")
        self.assertEqual([r["name"] for r in result["references"]], ["Prof. Roshan G. Ragel", "Keerththanan P."])
        self.assertIsNone(result["references"][1]["email"])

    def test_glued_pdf_text_is_detected(self):
        glued = ("MachineLearningEngineerbuildingscalable SeniorMachineLearningEngineer "
                 "Boostedmodelperformanceinproduction deployedcloudinferencepipelines ProfessionalExperience ") * 5
        normal = "Engineer skilled in internationalization, JavaScript, TypeScript and PostgreSQL. " * 10
        self.assertTrue(main.text_is_glued(glued))
        self.assertFalse(main.text_is_glued(normal))


if __name__ == "__main__":
    unittest.main()
