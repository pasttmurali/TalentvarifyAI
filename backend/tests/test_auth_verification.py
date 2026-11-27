import unittest

from fastapi import HTTPException

from main import require_verified_account


class AuthVerificationTests(unittest.TestCase):
    def test_accepts_only_explicitly_verified_account(self):
        account = {"email": "person@example.com", "emailVerified": True}
        self.assertIs(require_verified_account(account), account)

    def test_rejects_unverified_account(self):
        with self.assertRaises(HTTPException) as raised:
            require_verified_account({"email": "person@example.com", "emailVerified": False})
        self.assertEqual(raised.exception.status_code, 403)

    def test_rejects_legacy_account_without_verification_flag(self):
        with self.assertRaises(HTTPException) as raised:
            require_verified_account({"email": "legacy@example.com"})
        self.assertEqual(raised.exception.status_code, 403)


if __name__ == "__main__":
    unittest.main()
