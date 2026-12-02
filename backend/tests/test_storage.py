import os
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import storage


class StorageTests(unittest.TestCase):
    def setUp(self):
        self.env = mock.patch.dict(os.environ, {"CLOUDINARY_URL": "", "CLOUDINARY_CLOUD_NAME": "", "CLOUDINARY_API_KEY": "", "CLOUDINARY_API_SECRET": ""})
        self.env.start()

    def tearDown(self):
        self.env.stop()

    def test_local_fallback_when_not_configured(self):
        with tempfile.TemporaryDirectory() as folder:
            url = storage.save_image(b"img", "job-1-abc.png", Path(folder))
            self.assertEqual(url, "/uploads/job-1-abc.png")
            self.assertTrue((Path(folder) / "job-1-abc.png").exists())

    def test_reads_cloudinary_url(self):
        os.environ["CLOUDINARY_URL"] = "cloudinary://key123:secret456@democloud"
        self.assertEqual(storage._config(), ("democloud", "key123", "secret456"))

    def test_upload_is_signed(self):
        os.environ["CLOUDINARY_URL"] = "cloudinary://key123:secret456@democloud"
        response = mock.Mock(status_code=200)
        response.json.return_value = {"secure_url": "https://res.cloudinary.com/democloud/image/upload/v1/talentverify/job-1-abc.png"}
        with mock.patch.object(storage.requests, "post", return_value=response) as post:
            url = storage.save_image(b"img", "job-1-abc.png", Path("."))
        self.assertTrue(url.startswith("https://res.cloudinary.com/"))
        data = post.call_args.kwargs["data"]
        self.assertEqual(data["public_id"], "job-1-abc")
        self.assertEqual(data["signature"], storage._sign({k: data[k] for k in ("folder", "public_id", "timestamp")}, "secret456"))

    def test_public_id_only_for_our_folder(self):
        self.assertEqual(storage._public_id("https://res.cloudinary.com/c/image/upload/v17/talentverify/job-1.png"), "talentverify/job-1")
        self.assertIsNone(storage._public_id("https://res.cloudinary.com/c/image/upload/v17/other/job-1.png"))


if __name__ == "__main__":
    unittest.main()
