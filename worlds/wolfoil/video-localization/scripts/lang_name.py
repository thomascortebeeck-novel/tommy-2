#!/usr/bin/env python3
"""Deliverable file names -- rule R1, single source of truth.

Wolf Oil: "Always keep the original EN file name, and replace EN with the
language code."  The EN master's name is therefore the contract; we change the
language token and nothing else -- no re-casing, no re-spacing, no renumbering.

The trap this module exists to prevent is a substring replace.  `EN` occurs
inside `ENGINE OIL HD`, `EN_..._ENABLE_...` and `OPEN`, and a naive
`name.replace("EN", "NL")` corrupts every one of them.  Only a whole token --
delimited by `_`, `-`, space, or the ends of the string -- is a language tag.

    >>> localize("EN_CH_E-PULSE MULTI E-ATF FLUID_12", "NL")
    'NL_CH_E-PULSE MULTI E-ATF FLUID_12'
    >>> localize("EN_CH_ENGINE OIL HD_3", "DE")          # not ENGINE -> DEGINE
    'DE_CH_ENGINE OIL HD_3'
    >>> localize("WL_AMF26_360Tree_API Feed_1", "FR")    # no EN token
    'FR_WL_AMF26_360Tree_API Feed_1'
"""
import os
import re

LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]
EN_TOKEN = re.compile(r"(?<![A-Za-z0-9])EN(?![A-Za-z0-9])")


def localize(name, lang):
    """The EN master's name with its language token swapped for `lang`."""
    lang = lang.upper()
    if lang not in LANGS:
        raise ValueError("unknown language %r" % lang)
    stem, ext = os.path.splitext(name)
    hit = EN_TOKEN.search(stem)
    if hit:
        # Only the FIRST token, so a name that legitimately contains a second
        # one cannot be rewritten twice.
        stem = stem[:hit.start()] + lang + stem[hit.end():]
    else:
        stem = "%s_%s" % (lang, stem)
    return stem + ext


def language_of(name):
    """The language tag already in a name, or None."""
    stem = os.path.splitext(name)[0]
    m = re.match(r"(?:^|[_\- ])(%s|EN)(?![A-Za-z0-9])" % "|".join(LANGS), stem)
    return m.group(1) if m else None


if __name__ == "__main__":
    import doctest
    fail, ran = doctest.testmod()
    checks = [
        ("EN_CH_E-PULSE MULTI E-ATF FLUID_12.mp4", "NL",
         "NL_CH_E-PULSE MULTI E-ATF FLUID_12.mp4"),
        ("EN_CH_ENGINE OIL HD_3.aep", "RU", "RU_CH_ENGINE OIL HD_3.aep"),
        ("EN_WL_ENABLE_TRAINING_1.mp4", "ES", "ES_WL_ENABLE_TRAINING_1.mp4"),
        ("WL_AMF26_360Tree_API Feed_1.mp4", "FR",
         "FR_WL_AMF26_360Tree_API Feed_1.mp4"),
        ("EN_CH_OPEN ROAD_7.mp4", "IT", "IT_CH_OPEN ROAD_7.mp4"),
    ]
    bad = 0
    for src, lang, want in checks:
        got = localize(src, lang)
        if got != want:
            bad += 1
            print("FAIL %s -> %s (want %s)" % (src, got, want))
    print("doctests: %d run, %d failed; checks: %d/%d passed"
          % (ran, fail, len(checks) - bad, len(checks)))
    raise SystemExit(1 if (fail or bad) else 0)
