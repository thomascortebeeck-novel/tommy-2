#!/usr/bin/env python3
"""Assert every font a job needs is installed MACHINE-WIDE before localizing.

AE does not fail on a missing font - it silently substitutes, and the
substitution only becomes visible on a rendered frame. WL ENABLE lost a whole
render pass to exactly this: Titillium-Bold was never installed, so Technical
Services_3 came back set in a SERIF face, and the fit report happily said
"missingFonts: 0".

So check before spending 30 minutes localizing and 90 rendering. Only
C:\\Windows\\Fonts (HKLM) counts - AE ignores per-user font folders on this
machine.

Fonts are matched by the PostScript-style name the job uses ("Titillium-Bold",
"OpenSans-SemiBold") against the HKLM font registry keys and the filenames they
point at, case-insensitively.

Usage: check_fonts.py LANG [FAMKEY]      exits non-zero if anything is missing
"""
import json
import os
import re
import sys

WORK = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def registered_fonts():
    """Lowercased set of installed font identifiers (registry names + filenames)."""
    import winreg
    out = set()
    key = winreg.OpenKey(winreg.HKEY_LOCAL_MACHINE,
                         r"SOFTWARE\Microsoft\Windows NT\CurrentVersion\Fonts")
    i = 0
    while True:
        try:
            name, value, _t = winreg.EnumValue(key, i)
        except OSError:
            break
        i += 1
        # "Titillium-Bold (OpenType)" -> "titillium-bold"
        out.add(name.split(" (")[0].strip().lower())
        if isinstance(value, str):
            out.add(os.path.splitext(os.path.basename(value))[0].lower())
    return out


def main():
    lang = sys.argv[1]
    fam = sys.argv[2] if len(sys.argv) > 2 else "WLENABLE"
    jpath = f"{WORK}/jobs/job_{lang}_{fam}.json"
    if not os.path.exists(jpath):
        raise SystemExit(f"no {jpath} - run build_jobs.py {lang} {fam} first")
    job = json.load(open(jpath, encoding="utf-8"))
    fmap = job.get("fontMap") or {}

    used = {}
    for e in job["edits"]:
        for r in e.get("runs", []):
            f = fmap.get(r["font"], r["font"])
            used[f] = used.get(f, 0) + 1

    have = registered_fonts()

    # Windows truncates some registry font names to 8.3, so the PostScript name
    # the job asks for is not always what HKLM stores: AndaleMono is registered
    # as "AndaleMo" with the file AndaleMo.TTF. The checker used to report that
    # MISSING on every run - and a gate that cries wolf is one people learn to
    # ignore, which is worse than no gate.
    #
    # Deliberately an EXPLICIT alias list, not a fuzzy prefix rule: a prefix rule
    # happily accepts "NotoSans-Thin" because "Noto Sans" is registered, which is
    # exactly the silent-substitution failure this script exists to prevent.
    ALIASES = {"andalemono": {"andalemo"}}

    def squash(x):
        return re.sub(r"[\s\-_]+", "", x).lower()

    have_squashed = {squash(h) for h in have}

    def installed(f):
        if f.lower() in have or squash(f) in have_squashed:
            return True
        return bool(ALIASES.get(squash(f), set()) & have_squashed)

    missing = sorted(f for f in used if not installed(f))

    print(f"{lang}/{fam}: {len(used)} distinct font(s) used")
    for f in sorted(used, key=lambda x: -used[x]):
        mark = "MISSING" if f in missing else "ok     "
        print(f"  {mark} {f:26s} {used[f]} run(s)")

    if missing:
        print(f"\n{len(missing)} font(s) NOT installed machine-wide. AE will "
              f"SILENTLY SUBSTITUTE them (you will only see it on a rendered "
              f"frame). Install with:")
        print(r"  powershell -NoProfile -Command \"Start-Process powershell "
              r"-Verb RunAs -ArgumentList '-NoProfile','-ExecutionPolicy',"
              r"'Bypass','-File','" + WORK + r"\scripts\install_fonts_admin.ps1'\"")
        print("  ...then RESTART After Effects (a running instance keeps its cache).")
        return 1
    print("\nall fonts present")
    return 0


if __name__ == "__main__":
    sys.exit(main())
