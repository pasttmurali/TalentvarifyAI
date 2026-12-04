import base64
import json
import os
import time
import unittest
from unittest import mock

import crypto_fields
import security_layer
from security_layer import inspect_request


def scope(path="/api/jobs", method="GET", query=b"", headers=None):
    base = {b"x-requested-with": b"TalentVerifyAI", b"user-agent": b"Mozilla/5.0"}
    base.update(headers or {})
    return {"type": "http", "method": method, "path": path, "raw_path": path.encode(), "query_string": query,
            "headers": list(base.items())}


class FirewallTests(unittest.TestCase):
    def setUp(self):
        security_layer._allowed_origins = {"https://talentvarify-ai-theta.vercel.app"}

    def test_normal_request_passes(self):
        self.assertIsNone(inspect_request(scope(query=b"token=abc$-_.~")))

    def test_requests_without_app_header_are_blocked(self):
        self.assertEqual(inspect_request(scope(headers={b"x-requested-with": b""})), "missing application header")

    def test_health_and_oauth_callback_need_no_header(self):
        self.assertIsNone(inspect_request(scope("/api/health", headers={b"x-requested-with": b""})))
        self.assertIsNone(inspect_request(scope("/api/linkedin/oauth/callback", headers={b"x-requested-with": b""})))

    def test_scanner_paths_and_agents(self):
        for path in ("/.env", "/.git/config", "/wp-admin/", "/index.php", "/api/../etc/passwd"):
            self.assertIsNotNone(inspect_request(scope(path)), path)
        self.assertEqual(inspect_request(scope(headers={b"user-agent": b"sqlmap/1.7"})), "scanner user agent")

    def test_injection_in_url(self):
        for q in (b"q=%3Cscript%3Ealert(1)%3C/script%3E", b"q=1' OR '1'='1", b"q=x UNION SELECT password FROM users",
                  b"email[$ne]=x&q=$where", b"file=../../secret"):
            self.assertIsNotNone(inspect_request(scope(query=q)), q)

    def test_nosql_operator_in_json_body(self):
        body = json.dumps({"email": {"$ne": None}, "password": "x"}).encode()
        self.assertEqual(inspect_request(scope("/api/auth", "POST"), body), "NoSQL operator in body")
        self.assertIsNone(inspect_request(scope("/api/auth", "POST"), json.dumps({"email": "a@b.co"}).encode()))

    def test_foreign_origin_blocked_for_writes(self):
        evil = scope("/api/profile", "PATCH", headers={b"origin": b"https://evil.example"})
        self.assertEqual(inspect_request(evil), "foreign origin")
        ok = scope("/api/profile", "PATCH", headers={b"origin": b"https://talentvarify-ai-theta.vercel.app"})
        self.assertIsNone(inspect_request(ok))

    def test_rate_limit_per_route(self):
        security_layer._hits.clear()
        now = time.time()
        results = [security_layer.rate_limited(scope("/api/auth", "POST"), "1.2.3.4", now) for _ in range(31)]
        self.assertIsNone(results[0])
        self.assertEqual(results[-1], "auth")

    def test_repeated_violations_block_ip(self):
        security_layer._strikes.clear(); security_layer._blocked.clear()
        with mock.patch.object(security_layer, "_db", None):
            for _ in range(security_layer.STRIKES_TO_BLOCK):
                security_layer._strike("9.9.9.9", time.time())
        self.assertIn("9.9.9.9", security_layer._blocked)
        security_layer.unblock_ip("9.9.9.9")
        self.assertNotIn("9.9.9.9", security_layer._blocked)


class EncryptionTests(unittest.TestCase):
    def setUp(self):
        self.env = mock.patch.dict(os.environ, {"DATA_ENCRYPTION_KEY": base64.b64encode(os.urandom(32)).decode()})
        self.env.start(); crypto_fields._aes = None

    def tearDown(self):
        self.env.stop(); crypto_fields._aes = None

    def test_aes_gcm_round_trip_and_random_nonce(self):
        a, b = crypto_fields.encrypt("+94 76 353 0225"), crypto_fields.encrypt("+94 76 353 0225")
        self.assertTrue(a.startswith("enc:v1:")); self.assertNotEqual(a, b)
        self.assertEqual(crypto_fields.decrypt(a), "+94 76 353 0225")
        self.assertEqual(crypto_fields.encrypt(a), a)            # never double-encrypted

    def test_tampering_is_detected(self):
        value = crypto_fields.encrypt("secret")
        raw = bytearray(base64.b64decode(value[7:])); raw[-1] ^= 1
        self.assertEqual(crypto_fields.decrypt("enc:v1:" + base64.b64encode(bytes(raw)).decode()), "")

    def test_bytes_round_trip(self):
        data = b"%PDF-1.7 cv bytes"
        self.assertEqual(crypto_fields.decrypt_bytes(crypto_fields.encrypt_bytes(data)), data)

    def test_plain_values_still_readable(self):
        self.assertEqual(crypto_fields.decrypt("0771234567"), "0771234567")


class PasswordHashTests(unittest.TestCase):
    def test_new_hash_format_and_legacy_upgrade(self):
        import hashlib, main
        new = main.hash_password("Correct-horse-1")
        self.assertTrue(new.startswith("pbkdf2_sha256$600000$"))
        self.assertTrue(main.verify_password("Correct-horse-1", new))
        self.assertFalse(main.verify_password("wrong", new))
        legacy = "abcd$" + hashlib.pbkdf2_hmac("sha256", b"old-pass", b"abcd", 210000).hex()
        self.assertTrue(main.verify_password("old-pass", legacy))
        self.assertTrue(main.password_needs_rehash(legacy))
        self.assertFalse(main.password_needs_rehash(new))

    def test_session_tokens_are_hashed(self):
        import main
        self.assertEqual(len(main.token_hash("abc")), 64)
        self.assertNotEqual(main.token_hash("abc"), "abc")


if __name__ == "__main__":
    unittest.main()
