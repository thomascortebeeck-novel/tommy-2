import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';

export interface CharacterStyle {
  id: string;
  name: string;
  image_url: string;
}

export interface StyleOption {
  id: string;
  label: string;
  prompt: string;
  exampleImage: string;
}

/**
 * Maps backend style names (used internally for image generation prompts)
 * to the label shown to users in the UI. Backend values are kept unchanged;
 * only the display name differs. Any style not listed here falls back to
 * a Title-Cased version of the backend name.
 *
 * We cannot display "Disney" or "Pixar" in the UI for trademark reasons.
 */
const STYLE_DISPLAY_NAMES: Record<string, string> = {
  'pixar-like': '3D Cartoon',
  'pixar': '3D Cartoon',
  'disney-like': '2D Storybook',
  'disney': '2D Storybook',
  'zootopia-like': '3D Animal Cartoon',
  'ghibli-like': 'Hand-drawn Anime',
  'epic medieval fantasy': 'Epic Fantasy',
  '3d cartoon': '3D Cartoon',
  '3d cute': '3D Cute',
};

export const getStyleDisplayName = (name: string): string => {
  const key = (name || '').toLowerCase();
  if (STYLE_DISPLAY_NAMES[key]) return STYLE_DISPLAY_NAMES[key];
  // Fallback: title-case the raw backend name
  return name
    .split(/[\s-]+/)
    .map(w => (w.length > 0 ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
};

// Helper function to generate prompt from style name
const generatePromptFromName = (name: string): string => {
  const promptMap: Record<string, string> = {
    'pixar-like': 'pixar style 3d animated character',
    'disney-like': 'disney style animated character',
    'epic medieval fantasy': 'epic medieval fantasy character art',
    'realistic': 'realistic portrait style',
    'comic': 'comic book character style',
    'cyberpunk': 'cyberpunk character art',
    'anime': 'anime character style',
    '3d cartoon': '3d cartoon character',
    'ghibli-like': 'studio ghibli style animated character',
    'painting': 'painted character portrait',
    'clay': 'clay animation character',
    'zootopia-like': 'zootopia style 3d animated character',
    '3d cute': '3d cute character design'
  };

  return promptMap[name.toLowerCase()] || `${name.toLowerCase()} character style`;
};

export const useCharacterStyles = () => {
  return useQuery({
    queryKey: ['character-styles'],
    staleTime: Infinity, // Static data — never refetch
    queryFn: async () => {
      const data = await api.get<CharacterStyle[]>('/api/characters/styles');

      // Transform database data to StyleOption format. The backend `name`
      // is the raw value used in prompts; the `label` shown to users goes
      // through getStyleDisplayName so UI-unsafe names (Pixar/Disney) are
      // replaced with their public-friendly equivalents.
      return (data || []).map(style => ({
        id: style.id,
        label: getStyleDisplayName(style.name),
        prompt: generatePromptFromName(style.name),
        exampleImage: style.image_url
      })) as StyleOption[];
    }
  });
};

// Helper function to find style by ID
export const useStyleById = (styleId: string | null) => {
  const { data: styles } = useCharacterStyles();
  return styles?.find(style => style.id === styleId);
};
