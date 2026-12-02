"""Image storage: Cloudinary when configured, otherwise the local `uploads/` folder.

Render's disk is wiped on every redeploy, so production must use Cloudinary. Configure either
  CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>
or the three variables CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET.
Uses Cloudinary's REST API with signed requests (no SDK needed).
"""
import hashlib
import os
import time
from pathlib import Path
from urllib.parse import urlparse

import requests

CLOUDINARY_FOLDER = os.getenv("CLOUDINARY_FOLDER", "talentverify")


def _config():
    url = os.getenv("CLOUDINARY_URL", "").strip()
    if url.startswith("cloudinary://"):
        parsed = urlparse(url)
        if parsed.username and parsed.password and parsed.hostname:
            return parsed.hostname, parsed.username, parsed.password
    name, key, secret = (os.getenv(k, "").strip() for k in ("CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"))
    return (name, key, secret) if name and key and secret else None


def cloudinary_enabled():
    return _config() is not None


def _sign(params, secret):
    payload = "&".join(f"{k}={params[k]}" for k in sorted(params))
    return hashlib.sha1(f"{payload}{secret}".encode()).hexdigest()


def save_image(content: bytes, filename: str, uploads_dir: Path) -> str:
    """Store image bytes and return the public URL (Cloudinary https URL or /uploads/<filename>)."""
    config = _config()
    if not config:
        (Path(uploads_dir) / filename).write_bytes(content)
        return f"/uploads/{filename}"
    cloud, key, secret = config
    params = {"folder": CLOUDINARY_FOLDER, "public_id": Path(filename).stem, "timestamp": int(time.time())}
    response = requests.post(
        f"https://api.cloudinary.com/v1_1/{cloud}/image/upload",
        data={**params, "api_key": key, "signature": _sign(params, secret)},
        files={"file": (filename, content)},
        timeout=30,
    )
    if response.status_code != 200:
        raise RuntimeError(f"Cloudinary upload failed ({response.status_code})")
    return response.json()["secure_url"]


def _public_id(url: str):
    """'https://res.cloudinary.com/<cloud>/image/upload/v123/talentverify/job-x.png' -> 'talentverify/job-x'."""
    path = urlparse(url).path
    if "/image/upload/" not in path:
        return None
    parts = path.split("/image/upload/", 1)[1].split("/")
    if parts and parts[0].startswith("v") and parts[0][1:].isdigit():
        parts = parts[1:]
    public_id = "/".join(parts).rsplit(".", 1)[0]
    return public_id if public_id.startswith(f"{CLOUDINARY_FOLDER}/") else None


def delete_remote_images(urls) -> int:
    """Delete Cloudinary images (only ones in our folder). Returns how many were removed."""
    config = _config()
    if not config:
        return 0
    cloud, key, secret = config
    removed = 0
    for url in urls:
        public_id = _public_id(str(url or "")) if "res.cloudinary.com" in str(url or "") else None
        if not public_id:
            continue
        params = {"public_id": public_id, "timestamp": int(time.time())}
        try:
            response = requests.post(
                f"https://api.cloudinary.com/v1_1/{cloud}/image/destroy",
                data={**params, "api_key": key, "signature": _sign(params, secret)},
                timeout=15,
            )
            if response.ok and response.json().get("result") == "ok":
                removed += 1
        except requests.RequestException:
            pass
    return removed
