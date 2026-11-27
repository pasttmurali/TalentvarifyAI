"""Input validation & cleaning shared by all endpoints.

Goals before production:
  * Unwanted text   - control characters, HTML/script tags, zero-width characters, excess whitespace.
  * Size limits     - every text field has a maximum length; lists have a maximum item count.
  * Repeated text   - duplicate list items are removed; spam such as "aaaaaaaaaa" or the same word
                      repeated many times is rejected with a clear message.
  * Safe values     - numbers are range-checked, choices are checked against allowed values,
                      links must be http(s), uploaded images must really be images.
"""

import re
import unicodedata

from fastapi import HTTPException

_CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f​-‏  ⁠﻿]")
_TAGS = re.compile(r"<\s*/?\s*[a-zA-Z][^>]*>")
_SCRIPTY = re.compile(r"(javascript|vbscript|data)\s*:", re.IGNORECASE)
_SAME_CHAR_RUN = re.compile(r"(.)\1{9,}")                  # 10+ identical characters
_REPEATED_WORD = re.compile(r"\b(\w+)(?:\W+\1\b){5,}", re.IGNORECASE)  # same word 6+ times in a row


def fail(field, message):
    raise HTTPException(status_code=422, detail=f"{field}: {message}")


def looks_like_spam(text):
    """True for obviously meaningless input: long single-character runs, the same word repeated
    many times, or long text made of very few distinct words."""
    if not text:
        return False
    if _SAME_CHAR_RUN.search(text) or _REPEATED_WORD.search(text):
        return True
    words = re.findall(r"\w+", text.casefold())
    if len(words) >= 20 and len(set(words)) / len(words) < 0.25:
        return True
    return False


def clean_text(value, field, max_len, *, min_len=0, multiline=False, required=False, allow_spam=False):
    """Normalize and validate a free-text value. Returns the cleaned string ('' when empty)."""
    if value is None:
        value = ""
    if not isinstance(value, (str, int, float)):
        fail(field, "must be text.")
    text = unicodedata.normalize("NFKC", str(value))
    text = _CONTROL.sub("", text)
    text = _TAGS.sub(" ", text)                     # HTML tags are never needed in this app
    text = _SCRIPTY.sub("", text)
    if multiline:
        text = "\n".join(" ".join(line.split()) for line in text.replace("\r\n", "\n").split("\n"))
        text = re.sub(r"\n{3,}", "\n\n", text).strip()
    else:
        text = " ".join(text.split())
    if required and not text:
        fail(field, "is required.")
    if text and len(text) < min_len:
        fail(field, f"must be at least {min_len} characters.")
    if len(text) > max_len:
        fail(field, f"must be {max_len} characters or fewer.")
    if text and not allow_spam and looks_like_spam(text):
        fail(field, "looks like repeated or meaningless text. Please write it normally.")
    return text


def clean_list(value, field, *, max_items=60, max_item_len=60):
    """Comma-separated list or list of strings -> cleaned, de-duplicated (case-insensitive) list."""
    if value is None or value == "":
        return []
    items = value if isinstance(value, list) else str(value).split(",")
    seen, result = set(), []
    for item in items:
        if isinstance(item, dict):
            item = item.get("skill") or item.get("name") or ""
        text = clean_text(item, field, max_item_len * 4, allow_spam=False)[:max_item_len].strip(" .;-")
        key = text.casefold()
        if text and key not in seen:
            seen.add(key)
            result.append(text)
    if len(result) > max_items:
        fail(field, f"can have at most {max_items} items.")
    return result


def clean_number(value, field, *, minimum=0, maximum=100, default=0):
    if value in (None, ""):
        return default
    try:
        number = float(value)
    except (TypeError, ValueError):
        fail(field, "must be a number.")
    if number != number or not minimum <= number <= maximum:   # NaN check + range
        fail(field, f"must be between {minimum:g} and {maximum:g}.")
    return int(number) if number.is_integer() else round(number, 1)


def clean_choice(value, field, allowed, default=None):
    text = clean_text(value, field, 60)
    if not text and default is not None:
        return default
    match = next((option for option in allowed if option.casefold() == text.casefold()), None)
    if not match:
        fail(field, f"must be one of: {', '.join(allowed)}.")
    return match


def clean_url(value, field, *, max_len=500):
    text = clean_text(value, field, max_len)
    if text and not re.match(r"^https?://[^\s/$.?#][^\s]*$", text, re.IGNORECASE):
        fail(field, "must be a valid link starting with http:// or https://.")
    return text


def clean_phone(value, field="Phone"):
    text = clean_text(value, field, 25)
    if text and not re.fullmatch(r"\+?[0-9 ()\-]{7,25}", text):
        fail(field, "must contain only digits, spaces, +, -, ( and ).")
    return text


IMAGE_SIGNATURES = {
    "image/jpeg": (b"\xff\xd8\xff",),
    "image/png": (b"\x89PNG\r\n\x1a\n",),
    "image/webp": (b"RIFF",),
}


def verify_image_bytes(content, content_type):
    """Check the file really is the image type it claims to be (magic bytes), not just its name."""
    signatures = IMAGE_SIGNATURES.get((content_type or "").lower())
    if not signatures or not any(content.startswith(sig) for sig in signatures):
        raise HTTPException(status_code=422, detail="The file is not a valid JPG, PNG or WebP image.")
    if content_type.lower() == "image/webp" and content[8:12] != b"WEBP":
        raise HTTPException(status_code=422, detail="The file is not a valid WebP image.")
