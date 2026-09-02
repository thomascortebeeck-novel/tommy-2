"""Fan a render-once comp's mp4 out to the languages that skipped it.

A comp whose tree contains no translated text renders byte-identically in
every language, so the dedup jobs file renders it under one language only
(the 10 CH_AMF_Service totem_RAS comps, 16,283 frames each language --
half the WL batch).  This copies that one mp4 into the other language
folders under the delivery name each language expects.

Usage: python scripts/fanout_render_once.py jobs_wl_connect_dedup.json
"""
import json
import os
import re
import shutil
import sys

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(BASE, "output", "batch")
LANGS = ["NL", "FR", "ES", "IT", "DE", "RU"]


def safe_name(s):
    return re.sub(r'[<>:"/\\|?*]', "_", s)


def main():
    jobs = json.load(open(sys.argv[1], encoding="utf-8"))["jobs"]
    langs_of = {}
    for j in jobs:
        langs_of.setdefault(j["comp"], set()).add(j["lang"])
    copied, missing = 0, []
    for comp, have in sorted(langs_of.items()):
        if len(have) != 1:
            continue                      # rendered per language: nothing to do
        src_lang = next(iter(have))
        src = os.path.join(OUT, src_lang,
                           "%s_%s.mp4" % (safe_name(comp), src_lang))
        if not os.path.exists(src):
            missing.append(comp)
            continue
        for lang in LANGS:
            if lang == src_lang:
                continue
            dst_dir = os.path.join(OUT, lang)
            os.makedirs(dst_dir, exist_ok=True)
            dst = os.path.join(dst_dir, "%s_%s.mp4" % (safe_name(comp), lang))
            if (os.path.exists(dst)
                    and os.path.getsize(dst) == os.path.getsize(src)):
                continue                  # already fanned out: resumable
            shutil.copy2(src, dst)
            copied += 1
    print(json.dumps({"ok": not missing, "copied": copied,
                      "missing_source": missing}))


if __name__ == "__main__":
    main()
