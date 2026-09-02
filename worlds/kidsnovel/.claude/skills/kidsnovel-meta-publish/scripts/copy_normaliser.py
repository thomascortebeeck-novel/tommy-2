#!/usr/bin/env python3
"""Copy + URL normalisers for Meta ad publishing.

Public functions:
  primary_text(hook, ost, max_chars=125) -> str
  headline(hook, max_chars=40) -> str
  build_utm_url(landing_page, campaign_slug, row, angle) -> str

Run with no args to execute self-tests.
"""
from __future__ import annotations

import re
import sys
from urllib.parse import urlencode, urlparse, urlunparse, parse_qsl


# Trim to max_chars on a word boundary; never mid-word, never with ellipsis.
def _trim_on_word(text: str, max_chars: int) -> str:
    text = text.strip()
    if len(text) <= max_chars:
        return text
    cut = text[: max_chars + 1]
    space = cut.rfind(" ")
    if space <= 0:
        return text[:max_chars]
    return text[:space].rstrip(" ,.")


def primary_text(hook: str, ost: str = "", max_chars: int = 125) -> str:
    """Combine Hook Line + On-Screen Text into Meta primary text (≤125 char)."""
    hook = (hook or "").strip()
    ost = (ost or "").strip()
    combined = f"{hook} {ost}".strip() if ost else hook
    return _trim_on_word(combined, max_chars)


# Strip a wide range of pictographic emoji + brand marks before character counting,
# so emojis don't eat headline real estate (Meta's renderer drops them anyway).
_EMOJI_RE = re.compile(
    "["
    "\U0001F300-\U0001FAFF"  # extended pictographs
    "\U00002600-\U000027BF"  # misc symbols + dingbats
    "\U0001F1E6-\U0001F1FF"  # regional flags
    "\U0000FE0E\U0000FE0F"   # variation selectors
    "]"
)


def headline(hook: str, max_chars: int = 40) -> str:
    """Trim Hook Line to Meta headline (≤40 char), strip emojis + trailing punct."""
    cleaned = _EMOJI_RE.sub("", hook or "").strip()
    cleaned = cleaned.rstrip(" .,!?")
    cleaned = re.sub(r"\s+", " ", cleaned)
    return _trim_on_word(cleaned, max_chars)


def _slug(s: str) -> str:
    s = (s or "").lower().strip()
    s = re.sub(r"[^\w\s-]", "", s)
    s = re.sub(r"[\s_]+", "-", s)
    return s.strip("-") or "untagged"


def build_utm_url(landing_page: str, campaign_slug: str, row: int, angle: str) -> str:
    """Append/merge UTM parameters onto landing_page. Existing UTMs are overwritten."""
    parsed = urlparse(landing_page)
    existing = dict(parse_qsl(parsed.query))
    existing.update({
        "utm_source": "meta",
        "utm_medium": "paid_social",
        "utm_campaign": _slug(campaign_slug),
        "utm_content": f"row{row}",
        "utm_term": _slug(angle),
    })
    new_query = urlencode(existing)
    return urlunparse(parsed._replace(query=new_query))


# ---- self-tests --------------------------------------------------------

def _selftest():
    # primary_text basic concat + trim
    assert primary_text(
        "Pak jouw kleine erbij, en laat de magie beginnen.",
        "Élke avond een nieuw verhaal, helemaal over jullie.",
    ) == "Pak jouw kleine erbij, en laat de magie beginnen. Élke avond een nieuw verhaal, helemaal over jullie."
    # exactly 125 boundary — trims on word
    long = "A " * 80  # 160 chars
    out = primary_text(long, "")
    assert len(out) <= 125, f"len was {len(out)}: {out!r}"
    assert not out.endswith(" "), f"trailing space: {out!r}"
    # ost only
    assert primary_text("", "Just on-screen") == "Just on-screen"
    # empty
    assert primary_text("", "") == ""

    # headline trims emoji + punctuation, then word-boundary trim
    assert headline("Pak jouw kleine erbij, en laat de magie beginnen. 🌙") == \
        "Pak jouw kleine erbij, en laat de magie"
    assert headline("Vandaag was zij de hoofdrolspeler. ✨") == \
        "Vandaag was zij de hoofdrolspeler"
    # short hook stays intact
    assert headline("1 passie. 1 held.") == "1 passie. 1 held"
    # long hook truncates on word boundary
    long_hook = "Vlaamse start-up voor Vlaamse gezinnen die graag samen lezen voor het slapengaan"
    out = headline(long_hook)
    assert len(out) <= 40, f"len was {len(out)}: {out!r}"
    assert " " not in out[-1], f"ends mid-space: {out!r}"

    # build_utm_url merges params
    url = build_utm_url(
        landing_page="https://kidsnovel.com/",
        campaign_slug="launch-be-nl",
        row=7,
        angle="Vlaamse start up trust",
    )
    assert "utm_source=meta" in url
    assert "utm_medium=paid_social" in url
    assert "utm_campaign=launch-be-nl" in url
    assert "utm_content=row7" in url
    assert "utm_term=vlaamse-start-up-trust" in url

    # build_utm_url preserves an existing query param
    url2 = build_utm_url("https://kidsnovel.com/?ref=email", "x", 1, "y")
    assert "ref=email" in url2
    assert "utm_source=meta" in url2

    # build_utm_url handles nasty input
    url3 = build_utm_url("https://kidsnovel.com/book/dino", "Launch BE-NL!!!", 99, "Daily ritual & passion")
    assert "utm_campaign=launch-be-nl" in url3
    assert "utm_term=daily-ritual-passion" in url3

    print("copy_normaliser self-tests PASS")


if __name__ == "__main__":
    _selftest()
    sys.exit(0)
