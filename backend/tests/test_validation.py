"""Input validation: unwanted text, repeated text, limits and formats."""
import unittest

from fastapi import HTTPException

from validation import clean_choice, clean_list, clean_number, clean_phone, clean_text, clean_url, looks_like_spam, verify_image_bytes


class CleanTextTests(unittest.TestCase):
    def test_html_and_scripts_are_removed(self):
        self.assertEqual(clean_text("<script>alert(1)</script>John <b>Doe</b>", "Name", 100), "alert(1) John Doe")
        self.assertEqual(clean_text("javascript:alert(1)", "Link", 100), "alert(1)")

    def test_control_and_zero_width_characters_are_removed(self):
        self.assertEqual(clean_text("Jo​hn\x00  Doe\x07", "Name", 100), "John Doe")

    def test_whitespace_is_collapsed(self):
        self.assertEqual(clean_text("  Senior    Developer \n ", "Headline", 100), "Senior Developer")
        self.assertEqual(clean_text("Line one\n\n\n\nLine two", "Bio", 100, multiline=True), "Line one\n\nLine two")

    def test_limits_and_required(self):
        with self.assertRaises(HTTPException):
            clean_text("x" * 101, "Name", 100, allow_spam=True)
        with self.assertRaises(HTTPException):
            clean_text("   ", "Name", 100, required=True)
        with self.assertRaises(HTTPException):
            clean_text("ab", "Job title", 100, min_len=3)


class SpamTests(unittest.TestCase):
    def test_repeated_text_is_detected(self):
        self.assertTrue(looks_like_spam("aaaaaaaaaaaaaaa"))
        self.assertTrue(looks_like_spam("good good good good good good job"))
        self.assertTrue(looks_like_spam(" ".join(["buy", "now", "cheap"] * 10)))

    def test_normal_text_is_allowed(self):
        self.assertFalse(looks_like_spam("I built REST APIs with Python and FastAPI for three years."))
        self.assertFalse(looks_like_spam("Hello!!! Great app"))
        self.assertFalse(looks_like_spam("C++ / C# / Java"))

    def test_spam_is_rejected_by_clean_text(self):
        with self.assertRaises(HTTPException):
            clean_text("zzzzzzzzzzzzzzzzzz", "Feedback", 1000)


class ListAndValueTests(unittest.TestCase):
    def test_duplicate_skills_are_removed_case_insensitively(self):
        self.assertEqual(clean_list("Python, python, PYTHON , React, , react", "Skills"), ["Python", "React"])
        self.assertEqual(clean_list(["Docker", {"skill": "docker"}, "AWS"], "Skills"), ["Docker", "AWS"])

    def test_too_many_items_rejected(self):
        with self.assertRaises(HTTPException):
            clean_list([f"skill{i}" for i in range(61)], "Skills", max_items=60)

    def test_numbers_choices_links_phones(self):
        self.assertEqual(clean_number("3", "Experience", maximum=50), 3)
        for bad in ("-1", "999", "abc", "nan"):
            with self.assertRaises(HTTPException):
                clean_number(bad, "Experience", maximum=50)
        self.assertEqual(clean_choice("full-time", "Type", ("Full-time", "Internship")), "Full-time")
        with self.assertRaises(HTTPException):
            clean_choice("Volunteer", "Type", ("Full-time", "Internship"))
        self.assertEqual(clean_url("https://example.com/me", "Portfolio"), "https://example.com/me")
        with self.assertRaises(HTTPException):
            clean_url("ftp://example.com", "Portfolio")
        self.assertEqual(clean_phone("+94 76 353 0225"), "+94 76 353 0225")
        with self.assertRaises(HTTPException):
            clean_phone("call me maybe")


class ImageCheckTests(unittest.TestCase):
    def test_real_images_pass_and_fakes_fail(self):
        verify_image_bytes(b"\xff\xd8\xff\xe0" + b"0" * 20, "image/jpeg")
        verify_image_bytes(b"\x89PNG\r\n\x1a\n" + b"0" * 20, "image/png")
        verify_image_bytes(b"RIFF\x00\x00\x00\x00WEBPVP8 ", "image/webp")
        with self.assertRaises(HTTPException):
            verify_image_bytes(b"<html><script>alert(1)</script>", "image/png")
        with self.assertRaises(HTTPException):
            verify_image_bytes(b"\x89PNG\r\n\x1a\n", "image/jpeg")


if __name__ == "__main__":
    unittest.main()
