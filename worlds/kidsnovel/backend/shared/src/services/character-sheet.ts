// Character appearance sheets — canonical, reusable text descriptions of a
// character's look, generated ONCE from the uploaded photo (or, for legacy
// characters, from the existing render) and stored on characters.appearance_sheet.
//
// Format: compact labelled lines (Subject / Face / Eyes / Hair / Skin / Build),
// ~120-160 words, adapted from Dan Kieft's Pixar Prompter character template.
//
// SAFETY CONSTRAINTS (validated empirically, June 2026 — see
// scripts/experiments/character-*-passrate.py): describing a child's real
// clothing deterministically triggers Gemini's IMAGE_PROHIBITED_CONTENT
// filter; body descriptions must be framed as CARTOON proportions with a
// "slim, straight" torso. The caption prompt below bakes these in — do not
// add wardrobe or real-body-weight language.

export function buildSheetCaptionPrompt(age: number | string, gender?: string | null): string {
  const who = `${age}-year-old ${gender || 'child'}`;
  return (
    `You are helping an illustrator draw a friendly cartoon character based on a ${who}. ` +
    `Write a compact character sheet of labelled lines, one per line, in this exact format:\n` +
    `Subject: ${who}, skin tone, and a one-line personality read from the photo (e.g. cheerful, curious).\n` +
    `Face: overall face shape, the one most distinctive feature, plus nose and mouth shape.\n` +
    `Eyes: colour and shape; eyebrow colour and thickness.\n` +
    `Hair: exact length (short/chin-length/shoulder-length/long), colour, texture (straight/wavy/curly/coily), volume, and how it is worn.\n` +
    `Skin: matte, then EXACTLY ONE zoning line matched to the skin tone — for light skin: "pink nose tip, red translucent ear tips, softly flushed cheeks"; for medium/deep skin: "deep red-orange at the nose tip and ear rims, a plum-red flush across the cheeks". Never use the light zoning on deep skin.\n` +
    `Build: heads-tall for the age (toddler about 4 heads, child 6-10 about 5 heads), slim straight torso, rounded cuddly cartoon proportions.\n` +
    `RULES: at most 160 words total. Do NOT describe clothing. Never describe real body weight — always cartoon proportions. ` +
    `No ink or marks on skin. Do not mention the photo, identity, names, or that this is a real person. ` +
    `Output ONLY the labelled lines, no preamble.`
  );
}

// Condensed tier for maximum safety-filter reliability: just who they are,
// hair, and eyes. Used on the last-resort generation attempts and where
// prompt budget is tight (covers, multi-character pages).
export function condenseAppearanceSheet(sheet: string): string {
  const lines = sheet.split('\n').map((l) => l.trim()).filter(Boolean);
  const keep = lines.filter((l) => /^(Subject|Hair|Eyes):/i.test(l));
  return (keep.length ? keep : lines.slice(0, 2)).join('\n');
}

export async function generateAppearanceSheet(
  imageUrl: string,
  age: number | string,
  gender: string | null | undefined,
  openRouterKey: string
): Promise<string | null> {
  try {
    const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${openRouterKey}`,
        'Content-Type': 'application/json',
        'X-Title': 'KidsNovel Character Sheet',
      },
      body: JSON.stringify({
        model: 'google/gemini-2.5-flash',
        messages: [{
          role: 'user',
          content: [
            { type: 'text', text: buildSheetCaptionPrompt(age, gender) },
            { type: 'image_url', image_url: { url: imageUrl } },
          ],
        }],
      }),
    });
    if (!resp.ok) {
      console.warn(`[character-sheet] caption HTTP ${resp.status}`);
      return null;
    }
    const data: any = await resp.json();
    const text = (data?.choices?.[0]?.message?.content || '').trim();
    return text || null;
  } catch (err: any) {
    console.warn(`[character-sheet] caption failed: ${err?.message || err}`);
    return null;
  }
}
