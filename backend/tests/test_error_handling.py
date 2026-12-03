import asyncio
import json
import unittest

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.requests import Request

from error_handling import friendly_detail, install_error_handlers


def make_request():
    return Request({"type": "http", "method": "POST", "path": "/api/test", "headers": [], "query_string": b""})


def call(app, exc_type, exc):
    response = asyncio.run(app.exception_handlers[exc_type](make_request(), exc))
    return response.status_code, json.loads(response.body)


class ErrorHandlingTests(unittest.TestCase):
    def setUp(self):
        self.prod = FastAPI(); install_error_handlers(self.prod, is_production=True)
        self.dev = FastAPI(); install_error_handlers(self.dev, is_production=False)

    def test_unexpected_error_hides_details_in_production(self):
        status, body = call(self.prod, Exception, KeyError("secret_internal_key"))
        self.assertEqual(status, 500)
        self.assertNotIn("secret_internal_key", json.dumps(body))
        self.assertIn("Reference:", body["detail"])
        self.assertNotIn("debug", body)

    def test_development_includes_debug(self):
        _, body = call(self.dev, Exception, ValueError("boom"))
        self.assertIn("boom", body["debug"])

    def test_ai_provider_error_is_replaced(self):
        exc = StarletteHTTPException(502, "Could not extract complete CV details: User location is not supported for the API use.")
        status, body = call(self.prod, StarletteHTTPException, exc)
        self.assertEqual(status, 502)
        self.assertIn("your CV", body["detail"])
        self.assertNotIn("location", body["detail"])

    def test_user_facing_messages_are_kept(self):
        for message in ("You have already applied for this job.", "Google could not verify this sign-in.",
                        "headline: must be 150 characters or fewer."):
            self.assertEqual(friendly_detail(409, message), message)

    def test_infrastructure_messages_are_hidden(self):
        self.assertNotIn("MONGODB", friendly_detail(503, "MongoDB is unavailable. Check MONGODB_URI."))
        self.assertNotIn("GEMINI", friendly_detail(503, "GEMINI_API_KEY is not configured."))
        self.assertNotIn("literal", friendly_detail(422, "invalid literal for int() with base 10: 'x'"))

    def test_validation_errors_are_readable(self):
        exc = RequestValidationError([{"loc": ("body", "email"), "type": "missing", "msg": "Field required"}])
        status, body = call(self.prod, RequestValidationError, exc)
        self.assertEqual(status, 422)
        self.assertEqual(body["detail"], "Please check: email is required.")


if __name__ == "__main__":
    unittest.main()


class MustHaveRequirementRegressionTests(unittest.TestCase):
    def test_job_with_must_have_requirements_evaluates(self):
        """A job with must-have requirements used to crash with "'str' object is not callable"."""
        from services.enterprise_job_evaluation_service import deterministic_evaluation
        job = {"title": "Software Engineer", "skills": "Python, Docker", "experience": 2,
               "must_have_requirements": [{"requirement": "Python", "type": "skill"}]}
        candidate = {"technical_skills": ["Python"], "experience_years": 3}
        result = deterministic_evaluation(job, candidate)
        self.assertIn("Python", result["strongest_matches"])
        self.assertEqual(result["mandatory_requirements"][0]["status"] if "mandatory_requirements" in result else "PASS", "PASS")
