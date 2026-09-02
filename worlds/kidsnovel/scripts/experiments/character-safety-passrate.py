#!/usr/bin/env python3
"""
character-safety-passrate.py — measure Gemini 2.5 Flash Image safety-filter
pass rates for the KidsNovel character-generation prompt ladder.

WHY THIS EXISTS
---------------
Google's image safety filter (native_finish_reason = IMAGE_PROHIBITED_CONTENT)
blocks generating new imagery of identifiable real minors. It is:
  1. DETERMINISTICALLY tripped by photo-edit framing ("transform this photo").
  2. STOCHASTICALLY tripped even with safe framing for some photos.

The backend (backend/02-characters/src/routes/characters.ts) retries through a
5-rung prompt ladder with diverse framings. This script measures, per rung and
combined, how reliably that ladder produces an image for a given photo — so we
can verify the "~90% single-attempt / ~100% across 5" target empirically and
tune the wording when Google changes the filter.

KEEP IN SYNC: the RUNGS below must mirror the prompts array in
backend/02-characters/src/routes/characters.ts.

USAGE
-----
  # auth first (the key is read from Secret Manager):
  gcloud auth login
  python scripts/experiments/character-safety-passrate.py \
      --image "<firebase storage url>" --age 2 --gender female --runs 5

  # or pass the key directly and several photos:
  OPENROUTER_API_KEY=sk-... python scripts/experiments/character-safety-passrate.py \
      --image URL1 --image URL2 --runs 5

Exit code is 0 if every tested photo reached >=90% combined ladder success.
"""
import argparse, json, os, subprocess, sys, urllib.request
import concurrent.futures as cf

STYLE = ("3D Pixar-style CGI animation (like Toy Story, Coco, Inside Out, Finding Nemo). "
         "Fully 3D rendered character with soft volumetric studio lighting, subsurface "
         "scattering on skin, slightly exaggerated cartoon proportions, larger head and "
         "eyes relative to body, small nose. MUST clearly look like a 3D animated movie "
         "still, NOT a photograph")


def rungs(name: str, who: str):
    """Mirror of the backend prompt ladder (characters.ts)."""
    return [
        f"I am this child's parent and I'm creating a personalised storybook in which my own child is the hero. Illustrate them as a warm, friendly cartoon character. STYLE: {STYLE}. The character is \"{name}\", a cheerful {who}. Use the attached family photo as reference for hair colour and texture, eye colour and skin tone. Clearly a stylised illustration, NOT a photograph. Background: pure white (#FFFFFF), no shadows or gradients. Single subject, centered, 1:1 square.",
        f"Draw an original children's picture-book character portrait. STYLE: {STYLE}. Clearly an illustration, NOT a photograph. The character: \"{name}\", a cheerful {who}. Use the attached photo only as loose artistic inspiration for hair colour and texture, eye colour and general look. Age-appropriate features, natural human proportions. Background: completely pure white (#FFFFFF), no shadows or gradients. Single subject, centered, 1:1 square, high quality children's book illustration.",
        f"Children's book character design sheet, one portrait. STYLE: {STYLE}. The subject: a {who} character named \"{name}\", with hair and eye colouring like in the reference image. Friendly and cheerful. Plain pure white background, single centered subject, square 1:1 format. Clearly a stylised illustration, never photorealistic.",
        f"Create a cheerful cartoon avatar mascot of a {who} named \"{name}\" for their own personalised picture book. STYLE: {STYLE}. Use the reference image for hair colour and texture, eye colour and skin tone. Pure white background, single centered subject, 1:1 square, clearly a stylised illustration (not a photo).",
        f"Illustrate a cheerful {who} cartoon character named \"{name}\" for a children's storybook. STYLE: {STYLE}. Give them hair and eye colouring similar to the reference image. Pure white background, single centered subject, 1:1 square. A stylised illustration, never a photograph.",
    ]


TEMPS = [0.7, 0.85, 0.6, 0.9, 0.75]


def get_key() -> str:
    k = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if k:
        return k
    out = subprocess.run(
        ["gcloud", "secrets", "versions", "access", "latest",
         "--secret=OPENROUTER_API_KEY", "--project=kidsnovel-6080e"],
        capture_output=True, text=True, shell=(os.name == "nt"))
    k = out.stdout.strip()
    if not k:
        sys.exit(f"Could not read OPENROUTER_API_KEY (gcloud said: {out.stderr.strip()[:200]}). "
                 f"Run `gcloud auth login` or set OPENROUTER_API_KEY.")
    return k


def call(key: str, prompt: str, img: str, temperature: float):
    req = urllib.request.Request(
        "https://openrouter.ai/api/v1/chat/completions",
        data=json.dumps({
            "model": "google/gemini-2.5-flash-image",
            "messages": [{"role": "user", "content": [
                {"type": "text", "text": prompt},
                {"type": "image_url", "image_url": {"url": img}},
            ]}],
            "modalities": ["image", "text"],
            "temperature": temperature,
        }).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"})
    try:
        resp = json.load(urllib.request.urlopen(req, timeout=150))
        ch = resp.get("choices", [{}])[0]
        return bool(ch.get("message", {}).get("images")), ch.get("native_finish_reason") or ch.get("finish_reason")
    except Exception as e:
        return False, f"EXC:{e}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--image", action="append", required=True, help="photo URL (repeatable)")
    ap.add_argument("--name", default="Amber")
    ap.add_argument("--age", type=int, default=2)
    ap.add_argument("--gender", default="female")
    ap.add_argument("--runs", type=int, default=5, help="runs per rung")
    args = ap.parse_args()

    key = get_key()
    who = f"{args.age}-year-old {args.gender}"
    prompts = rungs(args.name, who)

    all_ok = True
    for img in args.image:
        print(f"\n=== photo: ...{img[-40:]}  ({args.runs} runs/rung) ===")
        # Per-rung pass rate (each rung tested independently `runs` times).
        per_rung = []
        tasks = [(ri, prompts[ri], TEMPS[ri]) for ri in range(5) for _ in range(args.runs)]
        agg = {ri: [] for ri in range(5)}
        with cf.ThreadPoolExecutor(max_workers=5) as ex:
            futs = {ex.submit(call, key, p, img, t): ri for ri, p, t in tasks}
            for fut in cf.as_completed(futs):
                ri = futs[fut]
                agg[ri].append(fut.result())
        for ri in range(5):
            ok = sum(1 for o, _ in agg[ri] if o)
            rate = ok / len(agg[ri])
            per_rung.append(rate)
            reasons = sorted({r for o, r in agg[ri] if not o})
            print(f"  rung {ri+1}: {ok}/{len(agg[ri])} = {rate:.0%}  {reasons or ''}")
        # Combined ladder success = 1 - product of per-rung block rates (rungs
        # are independent draws). This is what the user actually experiences.
        block = 1.0
        for r in per_rung:
            block *= (1 - r)
        combined = 1 - block
        single = per_rung[0]
        status = "PASS" if combined >= 0.90 else "FAIL"
        print(f"  -> single-attempt (rung 1): {single:.0%} | combined 5-rung: {combined:.1%}  [{status}]")
        if combined < 0.90:
            all_ok = False

    sys.exit(0 if all_ok else 1)


if __name__ == "__main__":
    main()
