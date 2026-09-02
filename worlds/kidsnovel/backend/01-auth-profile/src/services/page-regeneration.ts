import { query, queryOne, uploadFile } from '@kidsnovel/shared';

// Style prompts — kept in sync with 04-story-generation/routes/stories-generation.ts
const STORY_STYLE_PROMPTS: Record<string, string> = {
  '3d cartoon':   '3D Pixar-style CGI animation (like Toy Story, Coco, Inside Out, Finding Nemo). Fully 3D rendered with soft volumetric studio lighting, subsurface scattering on skin, detailed fabric weave and hair strand texture, slightly exaggerated cartoon proportions — larger head and eyes relative to body, small nose. Smooth cinematic quality, warm colour grade. The result MUST clearly look like a 3D animated movie still, NOT a photograph or watercolour',
  '2d storybook': 'classic 2D Disney hand-drawn storybook illustration (like Tangled, Moana, Frozen, or a modern picture book). Soft rounded features, expressive large eyes, smooth cel-shaded colouring, clean 2D illustration with flat colours and visible hand-drawn lines, painterly pastel background tones. Clearly an illustration',
  'anime':        'Japanese anime/manga style (like modern Studio Ghibli or Shonen anime). Large expressive eyes with colourful irises, simplified nose and mouth, clean black line art, vibrant flat colours with cel-shading, dynamic slightly-exaggerated hair. Clearly anime',
  'watercolor':   'delicate watercolour picture-book illustration. Soft pastel washes, visible brush strokes, gentle colour bleeding at edges, dreamy artistic quality, hand-painted storybook look. Light airy feel with translucent layers',
  'pixar-like':   '3D Pixar-style CGI animation (like Toy Story, Coco, Inside Out, Finding Nemo). Fully 3D rendered with soft volumetric studio lighting, subsurface scattering on skin, detailed fabric weave and hair strand texture, slightly exaggerated cartoon proportions — larger head and eyes relative to body, small nose. Smooth cinematic quality, warm colour grade. The result MUST clearly look like a 3D animated movie still, NOT a photograph or watercolour',
  'disney-like':  'classic 2D Disney hand-drawn storybook illustration (like Tangled, Moana, Frozen, or a modern picture book). Soft rounded features, expressive large eyes, smooth cel-shaded colouring, clean 2D illustration with flat colours and visible hand-drawn lines, painterly pastel background tones. Clearly an illustration',
};

function resolveStylePrompt(styleName: string | null): string | null {
  if (!styleName) return null;
  return STORY_STYLE_PROMPTS[styleName.trim().toLowerCase()] || null;
}

export async function regeneratePageImage(storyId: string, pageNo: number): Promise<string> {
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  if (!openRouterKey) throw new Error('OPENROUTER_API_KEY not configured');

  // Fetch the target page
  const page = await queryOne(
    `SELECT id, page_no, image_prompt_text, character_ids, image_url
     FROM story_pages WHERE story_id = $1 AND page_no = $2`,
    [storyId, pageNo]
  );
  if (!page) throw new Error(`Page ${pageNo} not found for story ${storyId}`);
  if (!page.image_prompt_text) throw new Error(`Page ${pageNo} has no image_prompt_text — cannot regenerate`);

  // Fetch characters with reference images
  const storyCharacters = await query(
    'SELECT id, name, image_url, style FROM story_characters WHERE story_id = $1 AND image_url IS NOT NULL',
    [storyId]
  );

  const styleName: string | null = storyCharacters[0]?.style || null;

  // Select reference images for this page
  let refUrls: string[] = [];
  if (Array.isArray(page.character_ids) && page.character_ids.length > 0) {
    refUrls = storyCharacters
      .filter((sc: any) => page.character_ids.includes(sc.id))
      .map((sc: any) => sc.image_url)
      .filter(Boolean);
  } else if (storyCharacters.length > 0) {
    refUrls = storyCharacters.map((sc: any) => sc.image_url).filter(Boolean);
  }

  // Build the identical prompt as the original generation pipeline
  const stylePrompt = resolveStylePrompt(styleName);
  const stylePrefix = stylePrompt
    ? `STYLE: ${stylePrompt}. Render this scene in that exact style — it MUST visually match the style, not watercolour or generic storybook. `
    : '';
  const refClause = refUrls.length
    ? ` Characters MUST keep the same face, hair, and identity as their reference images — do not blend scene elements (animals, objects) into their appearance. Poses, expressions, and clothing may change to fit the scene. High-quality children's book illustration, vibrant colors.`
    : ` High-quality children's book page illustration, vibrant colors.`;
  const enhanced = `${stylePrefix}${page.image_prompt_text.trim()}.${refClause}`;

  const content: any[] = [{ type: 'text', text: enhanced }];
  for (const url of refUrls.slice(0, 4)) {
    if (url) content.push({ type: 'image_url', image_url: { url } });
  }

  const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${openRouterKey}`,
      'Content-Type': 'application/json',
      'X-Title': 'KidsNovel Admin Page Regeneration',
    },
    body: JSON.stringify({
      model: 'google/gemini-2.5-flash-image',
      messages: [{ role: 'user', content }],
      modalities: ['image', 'text'],
      temperature: 0.35,
      image_config: { aspect_ratio: '4:5' },
    }),
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => '');
    throw new Error(`OpenRouter failed: ${resp.status} — ${body}`);
  }

  const data = await resp.json() as any;
  const images = data?.choices?.[0]?.message?.images;
  if (!images?.length) throw new Error('No images returned from OpenRouter');

  const dataUrl = images[0]?.image_url?.url;
  if (!dataUrl?.startsWith('data:image/')) throw new Error('Invalid image data from OpenRouter');

  const mime = (dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,/)?.[1]) || 'image/png';
  const base64 = dataUrl.split(',')[1];
  const bytes = Buffer.from(base64, 'base64');
  const ext = mime.split('/')[1] || 'png';
  // Always use a new timestamped filename — old image stays untouched in storage
  const filename = `page_${pageNo}_regen_${Date.now()}.${ext}`;
  const storagePath = `${storyId}/${filename}`;

  const newImageUrl = await uploadFile('story-images', storagePath, bytes, mime);

  // Preserve old image in previous_image_url before overwriting
  await query(
    `UPDATE story_pages
     SET previous_image_url = image_url,
         image_url           = $1,
         updated_at          = NOW()
     WHERE story_id = $2 AND page_no = $3`,
    [newImageUrl, storyId, pageNo]
  );

  return newImageUrl;
}
