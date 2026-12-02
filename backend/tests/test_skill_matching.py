"""Skill matching accuracy and evidence-weighted credit for the official job-match score."""
import unittest

from services.enterprise_job_evaluation_service import (
    CREDIT_CLAIMED, CREDIT_DEMONSTRATED, CREDIT_VERIFIED, _ratio, deterministic_evaluation,
)


def matches(required, evidence):
    return bool(_ratio([required], [evidence])[1])


class SkillMatchingTests(unittest.TestCase):
    def test_different_technologies_do_not_match(self):
        self.assertFalse(matches("Java", "JavaScript"))
        self.assertFalse(matches("React", "React Native"))
        self.assertFalse(matches("SQL", "NoSQL"))
        self.assertFalse(matches("C#", "C++"))
        self.assertFalse(matches("Go", "Google Analytics"))
        self.assertFalse(matches("React", "Mobile app in React Native"))

    def test_aliases_and_versions_match(self):
        self.assertTrue(matches("JavaScript", "JS"))
        self.assertTrue(matches("Kubernetes", "k8s"))
        self.assertTrue(matches("Node.js", "NodeJS"))
        self.assertTrue(matches("Python", "Python 3.11"))
        self.assertTrue(matches("Scikit-learn", "sklearn"))

    def test_skill_inside_a_project_description_matches(self):
        self.assertTrue(matches("Python", "Built REST APIs with Python and FastAPI"))
        self.assertTrue(matches("SQL", "Wrote SQL queries in PostgreSQL"))


class EvidenceWeightingTests(unittest.TestCase):
    JOB = {"title": "Backend Engineer", "skills": "Python, FastAPI, Docker, Java", "experience": 2, "description": "APIs"}
    CANDIDATE = {
        "technical_skills": ["Python", "FastAPI", "Docker", "JavaScript"],
        "projects": [{"name": "API", "technologies": ["Python", "FastAPI"]}],
        "github": {"verification_status": "verified", "detected_skills": ["Python"]},
        "experience": [{"title": "Developer", "duration_months": 24}],
    }

    def test_verified_beats_demonstrated_beats_claimed(self):
        result = deterministic_evaluation(self.JOB, self.CANDIDATE)
        by_skill = {item["skill"]: item for item in result["skill_analysis"]}
        self.assertEqual(by_skill["Python"]["evidence_strength"], "HIGH")     # GitHub verified
        self.assertEqual(by_skill["FastAPI"]["evidence_strength"], "MEDIUM")  # used in a project
        self.assertEqual(by_skill["Docker"]["evidence_strength"], "LOW")      # only listed
        self.assertEqual(by_skill["Java"]["evidence_strength"], "NONE")       # JavaScript is not Java
        expected = (CREDIT_VERIFIED + CREDIT_DEMONSTRATED + CREDIT_CLAIMED + 0) / 4 * 30
        self.assertAlmostEqual(result["score_breakdown"]["technical_skills"]["score"], round(expected, 1), places=1)
        self.assertEqual(result["skill_gaps"], ["Java"])  # shown as written in the job

    def test_unverified_github_gives_no_verified_credit(self):
        candidate = {**self.CANDIDATE, "github": {"verification_status": "failed", "detected_skills": ["Python"]}}
        by_skill = {item["skill"]: item for item in deterministic_evaluation(self.JOB, candidate)["skill_analysis"]}
        self.assertEqual(by_skill["Python"]["evidence_strength"], "MEDIUM")  # falls back to project evidence



class RelevantExperienceTests(unittest.TestCase):
    JOB = {"title": "Backend Engineer", "skills": "Python, FastAPI, Docker", "experience": 3, "description": "APIs"}

    def experience(self, items, **extra):
        result = deterministic_evaluation(self.JOB, {"technical_skills": ["Python"], "experience": items, **extra})
        return result["score_breakdown"]["relevant_experience"]["score"], result

    def test_unrelated_role_counts_only_a_little(self):
        score, result = self.experience([{"role": "Accountant", "duration_months": 60, "description": "Financial statements"}])
        self.assertAlmostEqual(score, round(60 * 0.25 / 12 / 3 * 20, 1), places=1)   # 1.25 of 3 years
        self.assertTrue(result["experience_gaps"])

    def test_role_using_required_skills_counts_fully(self):
        score, _ = self.experience([{"role": "Software Engineer", "duration_months": 36, "technologies": ["Python", "Django"]}])
        self.assertEqual(score, 20)

    def test_same_field_title_counts_without_listed_technologies(self):
        job = {"title": "HR Manager", "skills": "Recruitment", "experience": 2, "description": ""}
        result = deterministic_evaluation(job, {"experience": [{"position": "HR Executive", "duration_months": 24}]})
        self.assertEqual(result["score_breakdown"]["relevant_experience"]["score"], 20)

    def test_generic_title_words_do_not_make_roles_relevant(self):
        job = {"title": "HR Manager", "skills": "Recruitment", "experience": 2, "description": ""}
        result = deterministic_evaluation(job, {"experience": [{"position": "Sales Manager", "duration_months": 24}]})
        self.assertLess(result["score_breakdown"]["relevant_experience"]["score"], 20)

    def test_years_without_work_history_count_sixty_percent(self):
        score, _ = self.experience([], personal_info={"experience_years": 2})
        self.assertAlmostEqual(score, round(2 * 0.6 / 3 * 20, 1), places=1)


if __name__ == "__main__":
    unittest.main()
