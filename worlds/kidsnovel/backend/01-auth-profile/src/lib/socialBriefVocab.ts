// MIRROR of src/lib/socialBriefVocab.ts (frontend). Keep in sync by hand.
export const PERSONA_SLUGS = [
  'engaged-parent', 'representation', 'grandparent', 'gift-giver',
  'transition', 'neurodivergent', 'educator', 'default',
] as const;
export const SOCIAL_PLATFORMS = ['instagram', 'facebook', 'tiktok', 'snapchat'] as const;
export const ASSET_TYPES = ['image', 'video'] as const;
export const ASPECT_RATIOS = ['9:16', '1:1', '16:9'] as const;
export const BRIEF_MODES = ['custom-prompt', 'research-agent'] as const;
export const BRIEF_STATUSES = [
  'draft', 'queued', 'refining', 'awaiting_cost_approval',
  'approved', 'generating', 'complete', 'failed', 'cancelled',
] as const;
export const ASSET_STATUSES = ['pending', 'generating', 'needs_review', 'approved', 'rejected'] as const;

export function filterToVocab(raw: unknown, vocab: readonly string[]): string[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set(vocab);
  return raw.map((x) => String(x).trim()).filter((x) => allowed.has(x));
}
