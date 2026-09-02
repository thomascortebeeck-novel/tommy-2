// FLUX Kontext Pro integration via fal.ai
// Used for character illustration generation and story page images

const FAL_API_URL = 'https://queue.fal.run/fal-ai/flux-pro/kontext';

interface FluxKontextInput {
  prompt: string;
  image_url?: string;        // Single reference image URL
  image_urls?: string[];     // Multiple reference images (up to 4)
  image_size?: 'square_hd' | 'landscape_4_3' | 'landscape_16_9' | 'portrait_4_3' | 'portrait_16_9';
  num_images?: number;
  guidance_scale?: number;
  seed?: number;
}

interface FluxKontextResponse {
  images: Array<{
    url: string;
    width: number;
    height: number;
    content_type: string;
  }>;
  seed: number;
  has_nsfw_content: boolean[];
}

// Style prompt templates for each character style
export const STYLE_PROMPTS: Record<string, string> = {
  'Storybook Watercolor': 'in the style of a hand-painted watercolor children\'s book illustration, soft pastel colors, gentle brushstrokes, whimsical and dreamy atmosphere',
  'Pixar 3D Animation': 'in the style of a Pixar 3D animated movie character, smooth glossy skin, expressive eyes, vibrant colors, cinematic lighting, high quality 3D render',
  'Cozy Flat Illustration': 'in the style of a modern flat illustration children\'s book, clean lines, bold solid colors, simple geometric shapes, warm friendly aesthetic, digital illustration',
  'Soft Anime': 'in the style of a soft pastel anime illustration, large sparkling eyes, rounded features, gentle cel shading, kawaii aesthetic, Studio Ghibli inspired',
  // Legacy styles (kept for backward compatibility)
  'Claymation': 'in the style of a claymation stop-motion character, sculpted clay texture, rounded soft shapes, warm handmade feel, like Aardman or Wallace and Gromit',
  'Golden Age Storybook': 'in the style of a classic vintage fairy tale illustration, rich detailed linework, warm golden tones, enchanted forest atmosphere',
  'Comic Book Pop': 'in the style of a colorful children\'s comic book illustration, bold black outlines, bright saturated colors, dynamic pose, fun and energetic',
  'Dreamy Pencil Sketch': 'in the style of a soft pencil sketch children\'s illustration, gentle graphite shading, delicate linework, warm sepia and cream tones',
};

export function getStylePrompt(styleName: string): string {
  return STYLE_PROMPTS[styleName] || `in the style of a ${styleName} children's illustration`;
}

// Generate an image using FLUX Kontext Pro
export async function generateFluxImage(options: {
  prompt: string;
  referenceImageUrl?: string;
  referenceImageUrls?: string[];
  size?: 'square_hd' | 'landscape_4_3' | 'portrait_4_3';
  guidanceScale?: number;
}): Promise<{ url: string; width: number; height: number }> {
  const falKey = process.env.FAL_KEY;
  if (!falKey) {
    throw new Error('FAL_KEY environment variable not configured');
  }

  const input: FluxKontextInput = {
    prompt: options.prompt,
    image_size: options.size || 'square_hd',
    num_images: 1,
    guidance_scale: options.guidanceScale || 3.5,
  };

  // Add reference image(s)
  if (options.referenceImageUrls && options.referenceImageUrls.length > 0) {
    if (options.referenceImageUrls.length === 1) {
      input.image_url = options.referenceImageUrls[0];
    } else {
      input.image_urls = options.referenceImageUrls.slice(0, 4);
    }
  } else if (options.referenceImageUrl) {
    input.image_url = options.referenceImageUrl;
  }

  console.log(`[FLUX] Generating image with prompt: ${options.prompt.substring(0, 100)}...`);

  // Submit to fal.ai queue
  const submitResponse = await fetch(FAL_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Key ${falKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ input }),
  });

  if (!submitResponse.ok) {
    const errorText = await submitResponse.text();
    throw new Error(`FLUX API error: ${submitResponse.status} - ${errorText}`);
  }

  const result: any = await submitResponse.json();

  // fal.ai queue returns either direct result or a request_id for polling
  if (result.images && result.images.length > 0) {
    // Direct result
    console.log(`[FLUX] Image generated: ${result.images[0].url}`);
    return result.images[0];
  }

  // If queued, poll for result
  if (result.request_id) {
    return await pollFluxResult(result.request_id, falKey);
  }

  throw new Error('Unexpected FLUX API response: no images and no request_id');
}

async function pollFluxResult(requestId: string, falKey: string, maxAttempts = 60): Promise<{ url: string; width: number; height: number }> {
  const statusUrl = `https://queue.fal.run/fal-ai/flux-pro/kontext/requests/${requestId}/status`;
  const resultUrl = `https://queue.fal.run/fal-ai/flux-pro/kontext/requests/${requestId}`;

  for (let i = 0; i < maxAttempts; i++) {
    await new Promise(r => setTimeout(r, 2000)); // Wait 2 seconds between polls

    const statusResponse = await fetch(statusUrl, {
      headers: { 'Authorization': `Key ${falKey}` },
    });

    if (!statusResponse.ok) continue;

    const status: any = await statusResponse.json();

    if (status.status === 'COMPLETED') {
      const resultResponse = await fetch(resultUrl, {
        headers: { 'Authorization': `Key ${falKey}` },
      });
      const result: any = await resultResponse.json();

      if (result.images && result.images.length > 0) {
        console.log(`[FLUX] Polled result ready: ${result.images[0].url}`);
        return result.images[0];
      }
      throw new Error('FLUX completed but no images in result');
    }

    if (status.status === 'FAILED') {
      throw new Error(`FLUX generation failed: ${status.error || 'unknown error'}`);
    }

    // Still IN_QUEUE or IN_PROGRESS — keep polling
  }

  throw new Error('FLUX generation timed out after polling');
}

// Build a character generation prompt
export function buildCharacterPrompt(options: {
  name: string;
  age: number;
  gender?: string;
  styleName: string;
}): string {
  const stylePrompt = getStylePrompt(options.styleName);
  return `Transform this photo into a children's character portrait ${stylePrompt}. The character "${options.name}" must look exactly ${options.age} years old with age-appropriate features. Maintain the child's facial features and likeness from the reference image. Pure white background (#FFFFFF), single subject, centered composition, 1:1 square aspect ratio, professional portrait, high quality.`;
}

// Build a story page image prompt
export function buildPageImagePrompt(options: {
  imagePromptText: string;
  styleName: string;
}): string {
  const stylePrompt = getStylePrompt(options.styleName);
  return `${options.imagePromptText}. ${stylePrompt}. High-quality children's book page illustration, vibrant colors, engaging composition. Keep character faces identical to reference images.`;
}

// Build a cover image prompt
export function buildCoverPrompt(options: {
  coverPrompt: string;
  styleName: string;
}): string {
  const stylePrompt = getStylePrompt(options.styleName);
  return `${options.coverPrompt}. ${stylePrompt}. High-quality children's book cover illustration, vibrant colors, engaging composition. NO text overlay.`;
}
