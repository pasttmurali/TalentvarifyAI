"""The official job-match score: one engine, driven by the job's scoring weights."""
import asyncio
import unittest

from domain import DEFAULT_WEIGHTS, PROFILE_CATEGORIES, ScoreWeights
from enterprise_evaluation import profile_totals
from services.enterprise_job_evaluation_service import (
    CATEGORY_MAX, WEIGHT_GROUPS, enterprise_scores, evaluate, evidence_lists,
)

JOB = {"id": "j1", "title": "Backend Engineer", "skills": "Python, FastAPI, MongoDB, Docker", "experience": 2,
       "description": "Build REST APIs with Python and FastAPI."}
CANDIDATE = {
    "technical_skills": ["Python", "FastAPI", "MongoDB"],
    "soft_skills": ["Communication"],
    "experience": [{"title": "Backend Developer", "duration_months": 30, "technologies": ["Python", "FastAPI"]}],
    "projects": [{"name": "API", "technologies": ["Python", "FastAPI", "MongoDB"]}],
    "education": [{"qualification": "BSc Computer Science"}],
}


def run(job, candidate=CANDIDATE):
    result, _ = asyncio.run(evaluate(job, candidate))
    return result


class UnifiedScoringTests(unittest.TestCase):
    def test_every_detailed_category_belongs_to_one_weight_group(self):
        members = [m for group in WEIGHT_GROUPS.values() for m in group]
        self.assertEqual(sorted(members), sorted(CATEGORY_MAX))
        self.assertEqual(set(WEIGHT_GROUPS), set(PROFILE_CATEGORIES))

    def test_score_is_between_0_and_100_and_equals_breakdown_sum(self):
        result = run(JOB)
        total = round(sum(item["score"] for item in result["score_breakdown"].values()), 1)
        self.assertAlmostEqual(result["candidate_score"], total, places=1)
        self.assertTrue(0 <= result["candidate_score"] <= 100)
        self.assertAlmostEqual(sum(item["max"] for item in result["score_breakdown"].values()), 100, delta=0.1)

    def test_recruiter_weights_change_the_score(self):
        skills_heavy = {**DEFAULT_WEIGHTS, "technical_skills": 60, "education": 0, "certifications": 0,
                        "github_evidence": 0, "job_relevance": 0, "projects": 10, "experience": 0}
        ScoreWeights.model_validate(skills_heavy)  # still a valid allocation (totals 100)
        default_score = run(JOB)["candidate_score"]
        weighted = run({**JOB, "scoring_weights": skills_heavy})
        self.assertNotEqual(default_score, weighted["candidate_score"])
        self.assertEqual(weighted["score_breakdown"]["education"]["max"], 0)
        self.assertAlmostEqual(weighted["weights_applied"]["technical_skills"], 60 / 70 * 100, places=1)
        custom = ScoreWeights.model_validate(skills_heavy)
        self.assertAlmostEqual(profile_totals(enterprise_scores(weighted), custom)["normalized_percentage"], weighted["candidate_score"], delta=0.3)

    def test_assessment_totals_match_the_official_score(self):
        """Fixes the old mismatch where assessments read 'experience' but scores used 'relevant_experience'."""
        result = run(JOB)
        scores = enterprise_scores(result)
        self.assertEqual(set(scores), set(PROFILE_CATEGORIES))
        weights = ScoreWeights.model_validate(DEFAULT_WEIGHTS)
        totals = profile_totals(scores, weights)
        self.assertAlmostEqual(totals["normalized_percentage"], result["candidate_score"], delta=0.3)
        self.assertEqual(totals["maximum"], 70)
        self.assertGreater(scores["experience"]["maximum_score"], 0)

    def test_level_and_recommendation_follow_the_weighted_total(self):
        result = run(JOB)
        total = result["candidate_score"]
        expected = "HIGHLY_RECOMMENDED" if total >= 90 else "RECOMMENDED" if total >= 75 else "CONSIDER" if total >= 55 else None
        if expected:
            self.assertEqual(result["recommendation"]["decision"], expected)
        self.assertIn(str(total), result["recommendation"]["reason"])

    def test_evidence_lists_come_from_the_official_evaluation(self):
        lists = evidence_lists(run(JOB))
        self.assertIn("verified_skills", lists)
        self.assertIn("unverified_claims", lists)
        self.assertTrue(lists["interview_focus"].endswith("."))


if __name__ == "__main__":
    unittest.main()
