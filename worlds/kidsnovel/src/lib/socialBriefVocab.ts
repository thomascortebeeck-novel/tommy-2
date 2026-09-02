// Single source of truth for social-brief enums. MIRROR any change in
// backend/01-auth-profile/src/lib/socialBriefVocab.ts (separate package — kept in sync by hand).

// Persona slugs — mirror docs/personas.md.
export const PERSONA_SLUGS = [
  'engaged-parent', 'representation', 'grandparent', 'gift-giver',
  'transition', 'neurodivergent', 'educator', 'default',
] as const;
export type PersonaSlug = typeof PERSONA_SLUGS[number];

export const SOCIAL_PLATFORMS = ['instagram', 'facebook', 'tiktok', 'snapchat'] as const;
export type SocialPlatform = typeof SOCIAL_PLATFORMS[number];

export const ASSET_TYPES = ['image', 'video'] as const;
export type AssetType = typeof ASSET_TYPES[number];

export const ASPECT_RATIOS = ['9:16', '1:1', '16:9'] as const;
export type AspectRatio = typeof ASPECT_RATIOS[number];

export const BRIEF_MODES = ['custom-prompt', 'research-agent'] as const;
export type BriefMode = typeof BRIEF_MODES[number];

// Brief + asset status vocab (shared with backend state machine).
export const BRIEF_STATUSES = [
  'draft', 'queued', 'refining', 'awaiting_cost_approval',
  'approved', 'generating', 'complete', 'failed', 'cancelled',
] as const;
export type BriefStatus = typeof BRIEF_STATUSES[number];

export const ASSET_STATUSES = ['pending', 'generating', 'needs_review', 'approved', 'rejected'] as const;
export type AssetStatus = typeof ASSET_STATUSES[number];

// Human-readable persona labels for the dropdown.
export const PERSONA_LABELS: Record<PersonaSlug, string> = {
  'engaged-parent': 'Engaged parent',
  'representation': 'Representation-seeking parent',
  'grandparent': 'Grandparent',
  'gift-giver': 'Gift giver',
  'transition': 'Life-transition (new sibling, school…)',
  'neurodivergent': 'Neurodivergent-child parent',
  'educator': 'Educator',
  'default': 'Default / broad',
};
