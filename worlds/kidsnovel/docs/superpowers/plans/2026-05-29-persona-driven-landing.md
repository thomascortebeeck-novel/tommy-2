# Persona-Driven Landing Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Capture an `aud` URL parameter from Meta and Google Ads on the public landing page, normalize it to a controlled persona slug, persist it per visitor, and render persona-specific hero copy (title, highlight, description) in the user's locale. Default fallback when no persona is detected. Start scope is **hero copy only**; the registry and resolver are built to extend to images, CTAs, and full sections later.

**Architecture:**
- A small persona module (`src/utils/persona.ts`) owns the slug vocabulary, the normalizer (handles Meta's URL-encoded `{{adset.name}}` *and* Google's clean `{_aud}` slugs), and the localStorage persistence layer.
- A React hook (`src/hooks/usePersona.ts`) exposes the active persona to any component on first render, reading from URL first then storage.
- Per-persona content lives in the existing locale JSON files as a `landing.hero.personas.<slug>.{title,titleHighlight,description}` block; `HeroIntro.tsx` reads the active variant with a fallback chain (`persona variant` → `default` → existing strings).
- A single analytics event (`persona_view`) fires once per session, so we can measure persona-funnel conversion in our existing GA/pixel pipeline.
- Marketing-side: a short ops doc tells the ad team exactly how to set Meta's URL parameters field and Google's custom `{_aud}` parameter to feed the same slug vocabulary.

**Tech Stack:** TypeScript 5, React 18, react-router-dom 6, react-i18next, Vite 5, Vitest (test runner — already present), existing `pushEvent` analytics util (`src/utils/analytics.ts`).

---

## File Structure

### Create

| Path | Responsibility |
|------|----------------|
| `src/utils/persona.ts` | `PersonaSlug` union, `PERSONAS` registry, `normalizePersona(raw)`, `loadPersona()`, `savePersona(slug)`, `clearPersona()` |
| `src/hooks/usePersona.ts` | Reads `?aud=` from URL, normalizes, persists, returns `{ persona, isDefault }`; fires `persona_view` analytics once per session |
| `src/utils/__tests__/persona.test.ts` | Vitest tests for normalizer + storage round-trip |
| `src/hooks/__tests__/usePersona.test.tsx` | Vitest tests for URL → state → storage flow |
| `docs/marketing/ad-platform-aud-setup.md` | Step-by-step Meta + Google Ads UI config for the `aud=` parameter |

### Modify

| Path | Change |
|------|--------|
| `src/components/landing/HeroIntro.tsx` | Wire `usePersona()`, swap title/highlight/description via `t()` with persona variant key, fallback to existing keys |
| `src/locales/en.json` | Add `landing.hero.personas.{slug}.{title,titleHighlight,description}` block (7 personas + default) |
| `src/locales/nl.json` | Same block, Dutch copy |
| `src/locales/fr.json` | Same block, French copy |
| `src/locales/de.json` | Same block, German copy |
| `src/locales/es.json` | Same block, Spanish copy |
| `src/pages/Landing.tsx` | Lift `usePersona()` so the hook fires (no UI change for now) |
| `CLAUDE.md` | One-line entry under Key Files for `src/utils/persona.ts` and a link to the marketing ops doc |

---

## Persona slug vocabulary (locked)

The slugs below are the **only** valid values. They map 1:1 to the table in [`docs/personas.md`](../../personas.md). Adding a slug requires updating the registry, the normalizer's alias map, all five locale files, the marketing ops doc, and re-publishing every Meta ad set / Google ad group whose name maps to it.

```
engaged-parent    (P1 anchor — also the default fallback)
representation    (P1 anchor)
grandparent       (P2)
gift-giver        (P2)
transition        (P3)
neurodivergent    (P3)
educator          (P4, B2B-adjacent)
```

**Meta side:** ad sets named e.g. `Engaged Parent | BENL | Feed` arrive URL-encoded as `aud=Engaged%20Parent%20%7C%20BENL%20%7C%20Feed`. The normalizer must lowercase, decode, strip pipes/extras, and match against an alias map (see Task 2).

**Google side:** each ad group sets `{_aud}` to one of the slugs directly. Clean, no parsing needed.

---

## Task 1: Create the persona registry and slug union

**Files:**
- Create: `src/utils/persona.ts` (registry section only — normalizer in Task 2, storage in Task 3)
- Create: `src/utils/__tests__/persona.test.ts`

- [ ] **Step 1: Write the failing test for the registry shape**

```ts
// src/utils/__tests__/persona.test.ts
import { describe, it, expect } from 'vitest';
import { PERSONAS, DEFAULT_PERSONA, type PersonaSlug } from '../persona';

describe('persona registry', () => {
  it('exposes the 7 locked slugs plus a default', () => {
    expect(Object.keys(PERSONAS).sort()).toEqual([
      'educator',
      'engaged-parent',
      'gift-giver',
      'grandparent',
      'neurodivergent',
      'representation',
      'transition',
    ]);
  });

  it('defaults to engaged-parent', () => {
    expect(DEFAULT_PERSONA).toBe<PersonaSlug>('engaged-parent');
  });

  it('every persona has a human-readable label', () => {
    for (const slug of Object.keys(PERSONAS) as PersonaSlug[]) {
      expect(PERSONAS[slug].label.length).toBeGreaterThan(0);
    }
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/utils/__tests__/persona.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the registry**

```ts
// src/utils/persona.ts
export type PersonaSlug =
  | 'engaged-parent'
  | 'representation'
  | 'grandparent'
  | 'gift-giver'
  | 'transition'
  | 'neurodivergent'
  | 'educator';

export interface PersonaDef {
  slug: PersonaSlug;
  label: string;
  priority: 'P1' | 'P2' | 'P3' | 'P4';
}

export const PERSONAS: Record<PersonaSlug, PersonaDef> = {
  'engaged-parent':  { slug: 'engaged-parent',  label: 'Engaged-But-Guilty Parent',   priority: 'P1' },
  'representation':  { slug: 'representation',  label: 'Representation-Seeking Parent', priority: 'P1' },
  'grandparent':     { slug: 'grandparent',     label: 'Long-Distance Grandparent',   priority: 'P2' },
  'gift-giver':      { slug: 'gift-giver',      label: 'Occasion Gift-Giver',         priority: 'P2' },
  'transition':      { slug: 'transition',      label: 'Transition-Support Parent',   priority: 'P3' },
  'neurodivergent':  { slug: 'neurodivergent',  label: 'Neurodivergence-Aware Parent', priority: 'P3' },
  'educator':        { slug: 'educator',        label: 'Educator / Therapist',         priority: 'P4' },
};

export const DEFAULT_PERSONA: PersonaSlug = 'engaged-parent';
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx vitest run src/utils/__tests__/persona.test.ts`
Expected: PASS — 3 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/utils/persona.ts src/utils/__tests__/persona.test.ts
git commit -m "feat(persona): add persona slug registry and default"
```

---

## Task 2: Add the `normalizePersona()` resolver

The resolver accepts any string (URL value, ad-set name, junk) and returns a valid `PersonaSlug` or `null`. It must handle:
- Clean slugs from Google (`?aud=grandparent`) — direct hit.
- URL-encoded Meta ad-set names (`?aud=Engaged%20Parent%20%7C%20BENL%20%7C%20Feed`) — decode, lowercase, then match an alias map.
- Garbage / unknown values — return `null`, so the caller falls back to `DEFAULT_PERSONA`.

**Files:**
- Modify: `src/utils/persona.ts` (append)
- Modify: `src/utils/__tests__/persona.test.ts` (append)

- [ ] **Step 1: Write the failing tests for the normalizer**

```ts
// append to src/utils/__tests__/persona.test.ts
import { normalizePersona } from '../persona';

describe('normalizePersona', () => {
  it('returns the slug verbatim when given a clean slug', () => {
    expect(normalizePersona('grandparent')).toBe('grandparent');
    expect(normalizePersona('engaged-parent')).toBe('engaged-parent');
  });

  it('is case-insensitive', () => {
    expect(normalizePersona('Grandparent')).toBe('grandparent');
    expect(normalizePersona('REPRESENTATION')).toBe('representation');
  });

  it('decodes URL-encoded Meta ad-set names containing the persona name', () => {
    expect(normalizePersona('Engaged%20Parent%20%7C%20BENL%20%7C%20Feed'))
      .toBe('engaged-parent');
    expect(normalizePersona('Grandparent%20%7C%20FRFR%20%7C%20Story'))
      .toBe('grandparent');
    expect(normalizePersona('Gift%20Giver%20%7C%20NLNL'))
      .toBe('gift-giver');
  });

  it('returns null for unknown or empty values', () => {
    expect(normalizePersona('')).toBeNull();
    expect(normalizePersona('random-junk')).toBeNull();
    expect(normalizePersona(undefined as unknown as string)).toBeNull();
  });

  it('returns null without throwing on malformed URI sequences', () => {
    expect(normalizePersona('%E0%A4%A')).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/utils/__tests__/persona.test.ts`
Expected: FAIL — `normalizePersona is not a function`.

- [ ] **Step 3: Implement the normalizer**

```ts
// append to src/utils/persona.ts

// Map of search needles → canonical slug. Order doesn't matter; longest
// match wins via length sort at call time so "gift giver" hits before "gift".
const ALIASES: Array<[needle: string, slug: PersonaSlug]> = [
  ['engaged-parent',   'engaged-parent'],
  ['engaged parent',   'engaged-parent'],
  ['representation',   'representation'],
  ['grandparent',      'grandparent'],
  ['grand parent',     'grandparent'],
  ['gift-giver',       'gift-giver'],
  ['gift giver',       'gift-giver'],
  ['transition',       'transition'],
  ['neurodivergent',   'neurodivergent'],
  ['neuro divergent',  'neurodivergent'],
  ['educator',         'educator'],
  ['teacher',          'educator'],
  ['therapist',        'educator'],
];

export function normalizePersona(raw: string | null | undefined): PersonaSlug | null {
  if (!raw || typeof raw !== 'string') return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const haystack = decoded.toLowerCase();
  const hit = [...ALIASES]
    .sort((a, b) => b[0].length - a[0].length)
    .find(([needle]) => haystack.includes(needle));
  return hit ? hit[1] : null;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/utils/__tests__/persona.test.ts`
Expected: PASS — 5 new tests + 3 existing.

- [ ] **Step 5: Commit**

```bash
git add src/utils/persona.ts src/utils/__tests__/persona.test.ts
git commit -m "feat(persona): normalize aud values from Meta and Google"
```

---

## Task 3: Add localStorage persistence (30-day TTL)

A visitor lands once via a paid ad, then returns organically. We want the persona to stick. localStorage with a TTL keeps re-marketing flexible — if the same visitor later clicks a different-persona ad, the new `aud` overwrites the old one.

**Files:**
- Modify: `src/utils/persona.ts` (append)
- Modify: `src/utils/__tests__/persona.test.ts` (append)

- [ ] **Step 1: Write the failing tests**

```ts
// append to src/utils/__tests__/persona.test.ts
import { beforeEach } from 'vitest';
import { loadPersona, savePersona, clearPersona, PERSONA_STORAGE_KEY } from '../persona';

describe('persona storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns null when nothing is stored', () => {
    expect(loadPersona()).toBeNull();
  });

  it('round-trips a persona slug', () => {
    savePersona('grandparent');
    expect(loadPersona()).toBe('grandparent');
  });

  it('clearPersona removes the entry', () => {
    savePersona('representation');
    clearPersona();
    expect(loadPersona()).toBeNull();
    expect(localStorage.getItem(PERSONA_STORAGE_KEY)).toBeNull();
  });

  it('returns null and clears storage when the entry is expired (>30 days)', () => {
    const expired = { slug: 'grandparent', ts: Date.now() - 31 * 24 * 3600 * 1000 };
    localStorage.setItem(PERSONA_STORAGE_KEY, JSON.stringify(expired));
    expect(loadPersona()).toBeNull();
    expect(localStorage.getItem(PERSONA_STORAGE_KEY)).toBeNull();
  });

  it('returns null and clears storage when the entry is malformed', () => {
    localStorage.setItem(PERSONA_STORAGE_KEY, '{not json');
    expect(loadPersona()).toBeNull();
    expect(localStorage.getItem(PERSONA_STORAGE_KEY)).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/utils/__tests__/persona.test.ts`
Expected: FAIL — storage helpers not exported.

- [ ] **Step 3: Implement the storage helpers**

```ts
// append to src/utils/persona.ts

export const PERSONA_STORAGE_KEY = 'kidsnovel.persona.v1';
const TTL_MS = 30 * 24 * 3600 * 1000;

interface StoredPersona { slug: PersonaSlug; ts: number; }

export function loadPersona(): PersonaSlug | null {
  try {
    const raw = localStorage.getItem(PERSONA_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredPersona;
    if (!parsed?.slug || !(parsed.slug in PERSONAS)) {
      localStorage.removeItem(PERSONA_STORAGE_KEY);
      return null;
    }
    if (Date.now() - parsed.ts > TTL_MS) {
      localStorage.removeItem(PERSONA_STORAGE_KEY);
      return null;
    }
    return parsed.slug;
  } catch {
    localStorage.removeItem(PERSONA_STORAGE_KEY);
    return null;
  }
}

export function savePersona(slug: PersonaSlug): void {
  const entry: StoredPersona = { slug, ts: Date.now() };
  try {
    localStorage.setItem(PERSONA_STORAGE_KEY, JSON.stringify(entry));
  } catch {
    /* localStorage disabled / quota exceeded — ignore */
  }
}

export function clearPersona(): void {
  try {
    localStorage.removeItem(PERSONA_STORAGE_KEY);
  } catch { /* ignore */ }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/utils/__tests__/persona.test.ts`
Expected: PASS — all 13 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/utils/persona.ts src/utils/__tests__/persona.test.ts
git commit -m "feat(persona): persist active persona in localStorage with 30d TTL"
```

---

## Task 4: Create the `usePersona()` hook

Reads `?aud=` from the URL on mount. If present and normalizes to a valid slug → save + use. Otherwise fall back to stored value. Otherwise `DEFAULT_PERSONA`. Fires `pushEvent('persona_view', { slug })` once per browser session (sessionStorage flag), so we can build persona funnels in analytics.

**Files:**
- Create: `src/hooks/usePersona.ts`
- Create: `src/hooks/__tests__/usePersona.test.tsx`

- [ ] **Step 1: Write the failing tests**

```tsx
// src/hooks/__tests__/usePersona.test.tsx
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import { usePersona } from '../usePersona';
import { PERSONA_STORAGE_KEY, DEFAULT_PERSONA } from '@/utils/persona';

vi.mock('@/utils/analytics', () => ({
  pushEvent: vi.fn(),
}));
import { pushEvent } from '@/utils/analytics';

const wrap = (initialPath: string) =>
  ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>
  );

describe('usePersona', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
  });

  it('returns the default persona when no aud and no storage', () => {
    const { result } = renderHook(() => usePersona(), { wrapper: wrap('/') });
    expect(result.current.persona).toBe(DEFAULT_PERSONA);
    expect(result.current.isDefault).toBe(true);
  });

  it('reads aud from URL, persists it, and marks not-default', () => {
    const { result } = renderHook(() => usePersona(), { wrapper: wrap('/?aud=grandparent') });
    expect(result.current.persona).toBe('grandparent');
    expect(result.current.isDefault).toBe(false);
    expect(localStorage.getItem(PERSONA_STORAGE_KEY)).toContain('grandparent');
  });

  it('falls back to stored persona when URL has no aud', () => {
    localStorage.setItem(PERSONA_STORAGE_KEY, JSON.stringify({ slug: 'representation', ts: Date.now() }));
    const { result } = renderHook(() => usePersona(), { wrapper: wrap('/') });
    expect(result.current.persona).toBe('representation');
    expect(result.current.isDefault).toBe(false);
  });

  it('URL aud overrides stored value', () => {
    localStorage.setItem(PERSONA_STORAGE_KEY, JSON.stringify({ slug: 'grandparent', ts: Date.now() }));
    const { result } = renderHook(() => usePersona(), { wrapper: wrap('/?aud=gift-giver') });
    expect(result.current.persona).toBe('gift-giver');
  });

  it('ignores unknown aud values and falls back to default', () => {
    const { result } = renderHook(() => usePersona(), { wrapper: wrap('/?aud=banana') });
    expect(result.current.persona).toBe(DEFAULT_PERSONA);
    expect(result.current.isDefault).toBe(true);
  });

  it('fires persona_view exactly once per session', () => {
    const { rerender } = renderHook(() => usePersona(), { wrapper: wrap('/?aud=grandparent') });
    rerender();
    expect(pushEvent).toHaveBeenCalledTimes(1);
    expect(pushEvent).toHaveBeenCalledWith('persona_view', { slug: 'grandparent' });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npx vitest run src/hooks/__tests__/usePersona.test.tsx`
Expected: FAIL — `usePersona` not found.

- [ ] **Step 3: Implement the hook**

```ts
// src/hooks/usePersona.ts
import { useEffect, useMemo, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  DEFAULT_PERSONA,
  loadPersona,
  normalizePersona,
  savePersona,
  type PersonaSlug,
} from '@/utils/persona';
import { pushEvent } from '@/utils/analytics';

const SESSION_FIRED_KEY = 'kidsnovel.persona.fired.v1';

export interface PersonaState {
  persona: PersonaSlug;
  isDefault: boolean;
}

export function usePersona(): PersonaState {
  const [searchParams] = useSearchParams();
  const audParam = searchParams.get('aud');

  const resolved = useMemo<{ slug: PersonaSlug; fromUrl: boolean } | null>(() => {
    const fromUrl = normalizePersona(audParam);
    if (fromUrl) return { slug: fromUrl, fromUrl: true };
    const stored = loadPersona();
    if (stored) return { slug: stored, fromUrl: false };
    return null;
  }, [audParam]);

  const firedRef = useRef(false);

  useEffect(() => {
    if (resolved?.fromUrl) {
      savePersona(resolved.slug);
    }
    if (!resolved || firedRef.current) return;
    try {
      if (sessionStorage.getItem(SESSION_FIRED_KEY) === resolved.slug) return;
      sessionStorage.setItem(SESSION_FIRED_KEY, resolved.slug);
    } catch { /* ignore */ }
    firedRef.current = true;
    pushEvent('persona_view', { slug: resolved.slug });
  }, [resolved]);

  return {
    persona: resolved?.slug ?? DEFAULT_PERSONA,
    isDefault: !resolved,
  };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npx vitest run src/hooks/__tests__/usePersona.test.tsx`
Expected: PASS — 6 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/hooks/usePersona.ts src/hooks/__tests__/usePersona.test.tsx
git commit -m "feat(persona): add usePersona hook with URL/storage resolution"
```

---

## Task 5: Add persona hero copy to English locale

We add the persona variants alongside the existing `landing.hero.{title,titleHighlight,description}` so the fallback chain is trivial: `t('landing.hero.personas.<slug>.title', { defaultValue: t('landing.hero.title') })`.

**Files:**
- Modify: `src/locales/en.json` — insert under `landing.hero`

- [ ] **Step 1: Add the `personas` block**

Locate the existing `landing.hero` object (around line 35) and add a sibling `personas` key. The block to insert:

```json
"personas": {
  "engaged-parent": {
    "title": "Tonight's bedtime story —",
    "titleHighlight": "starring your child",
    "description": "Skip the screen. In two minutes you can make a brand-new story where your little one is the hero — different every night, ready by lights-out."
  },
  "representation": {
    "title": "Stories that look —",
    "titleHighlight": "and sound — like home",
    "description": "Your child, your language, your roots. Personalised children's stories in five languages with characters that finally look like the family on the couch."
  },
  "grandparent": {
    "title": "Be there from anywhere —",
    "titleHighlight": "in a story they'll keep forever",
    "description": "Create a one-of-a-kind storybook from home and have it shipped to your grandchild anywhere in the world. Add a personal dedication on page one."
  },
  "gift-giver": {
    "title": "The gift they'll still treasure —",
    "titleHighlight": "at sixteen",
    "description": "Toys break. Clothes outgrow. A personalised storybook starring the birthday kid becomes the bedtime favourite — then the keepsake on the shelf."
  },
  "transition": {
    "title": "A story for whatever's —",
    "titleHighlight": "coming next",
    "description": "New sibling, new school, new house — when your child sees themselves as the hero of the story, the big change starts feeling like an adventure."
  },
  "neurodivergent": {
    "title": "Stories built around —",
    "titleHighlight": "exactly what they love",
    "description": "Dinosaurs, trains, every line of every Pokémon — whatever their special interest, the story is built around it. Affirming, never diagnosing."
  },
  "educator": {
    "title": "Personalised stories —",
    "titleHighlight": "for every reader in the room",
    "description": "Create age-appropriate stories featuring each child in your classroom or caseload. Multilingual, illustrated, ready to read aloud or print."
  }
}
```

- [ ] **Step 2: Validate the JSON parses**

Run: `node -e "JSON.parse(require('fs').readFileSync('src/locales/en.json','utf8'))"`
Expected: no output (exit 0).

- [ ] **Step 3: Commit**

```bash
git add src/locales/en.json
git commit -m "feat(persona): add EN hero copy variants for 7 personas"
```

---

## Task 6: Add persona hero copy to NL, FR, DE, ES locales

**Files:**
- Modify: `src/locales/nl.json`
- Modify: `src/locales/fr.json`
- Modify: `src/locales/de.json`
- Modify: `src/locales/es.json`

For each file, add the same `personas` block under `landing.hero`, translated. NL is the priority market (Belgium); FR is the second Belgian market. DE and ES can ship with light translations and be polished later.

- [ ] **Step 1: Add the NL block**

```json
"personas": {
  "engaged-parent": {
    "title": "Het verhaaltje van vanavond —",
    "titleHighlight": "met je kind in de hoofdrol",
    "description": "Geen scherm meer. In twee minuten maak je een gloednieuw verhaal waarin je kind de held is — elke avond anders, klaar voor het slapengaan."
  },
  "representation": {
    "title": "Verhalen die eruitzien —",
    "titleHighlight": "en klinken als thuis",
    "description": "Jouw kind, jouw taal, jouw roots. Persoonlijke kinderverhalen in vijf talen met personages die eindelijk lijken op het gezin op de bank."
  },
  "grandparent": {
    "title": "Wees overal bij —",
    "titleHighlight": "in een verhaal dat ze voor altijd bewaren",
    "description": "Maak vanuit huis een uniek prentenboek en laat het wereldwijd bij je kleinkind bezorgen. Voeg een persoonlijke opdracht toe op pagina één."
  },
  "gift-giver": {
    "title": "Het cadeau dat ze koesteren —",
    "titleHighlight": "tot ze zestien zijn",
    "description": "Speelgoed gaat stuk. Kleren worden te klein. Een persoonlijk verhaal met het jarige kind als held wordt eerst de favoriet bij het slapengaan en daarna het pronkstuk op de plank."
  },
  "transition": {
    "title": "Een verhaal voor wat —",
    "titleHighlight": "er ook komt",
    "description": "Een broertje of zusje, een nieuwe school, een nieuw huis — als je kind zichzelf ziet als held van het verhaal, voelt elke grote verandering als een avontuur."
  },
  "neurodivergent": {
    "title": "Verhalen rond —",
    "titleHighlight": "wat zij het allermooist vinden",
    "description": "Dino's, treinen, elke Pokémon op naam — wat hun grote passie ook is, het verhaal wordt erop gebouwd. Bevestigend, nooit etiketterend."
  },
  "educator": {
    "title": "Persoonlijke verhalen —",
    "titleHighlight": "voor elke lezer in de klas",
    "description": "Maak verhalen op maat voor elk kind in je klas of caseload. Meertalig, geïllustreerd, klaar om voor te lezen of af te drukken."
  }
}
```

Insert under `landing.hero` in `src/locales/nl.json`.

- [ ] **Step 2: Add the FR block**

```json
"personas": {
  "engaged-parent": {
    "title": "L'histoire du soir —",
    "titleHighlight": "avec votre enfant en héros",
    "description": "Oubliez l'écran. En deux minutes, créez une histoire inédite où votre enfant est le héros — différente chaque soir, prête pour l'extinction des feux."
  },
  "representation": {
    "title": "Des histoires qui ressemblent —",
    "titleHighlight": "et sonnent comme chez vous",
    "description": "Votre enfant, votre langue, vos racines. Des histoires personnalisées en cinq langues avec des personnages qui ressemblent enfin à la famille sur le canapé."
  },
  "grandparent": {
    "title": "Soyez présent, où que vous soyez —",
    "titleHighlight": "dans une histoire qu'ils garderont toujours",
    "description": "Créez un livre unique depuis chez vous et faites-le livrer à votre petit-enfant, partout dans le monde. Ajoutez une dédicace personnelle en première page."
  },
  "gift-giver": {
    "title": "Le cadeau qu'ils garderont —",
    "titleHighlight": "jusqu'à seize ans",
    "description": "Les jouets cassent. Les vêtements deviennent trop petits. Un livre personnalisé avec l'enfant en héros devient d'abord le favori du coucher, puis le trésor sur l'étagère."
  },
  "transition": {
    "title": "Une histoire pour tout —",
    "titleHighlight": "ce qui arrive après",
    "description": "Un nouveau frère ou sœur, une nouvelle école, un déménagement — quand votre enfant se voit en héros, le grand changement devient une aventure."
  },
  "neurodivergent": {
    "title": "Des histoires construites —",
    "titleHighlight": "autour de ce qu'ils adorent",
    "description": "Dinosaures, trains, chaque Pokémon par son nom — quelle que soit leur passion, l'histoire est bâtie autour. On célèbre, on n'étiquette pas."
  },
  "educator": {
    "title": "Des histoires personnalisées —",
    "titleHighlight": "pour chaque lecteur de la classe",
    "description": "Créez des histoires adaptées à chaque enfant de votre classe ou de votre suivi. Multilingues, illustrées, prêtes à lire à voix haute ou à imprimer."
  }
}
```

Insert under `landing.hero` in `src/locales/fr.json`.

- [ ] **Step 3: Add the DE block**

```json
"personas": {
  "engaged-parent": {
    "title": "Die Gute-Nacht-Geschichte —",
    "titleHighlight": "mit deinem Kind als Held",
    "description": "Kein Bildschirm mehr. In zwei Minuten erschaffst du eine brandneue Geschichte mit deinem Kind als Held — jeden Abend anders, fertig vor dem Licht-aus."
  },
  "representation": {
    "title": "Geschichten, die aussehen —",
    "titleHighlight": "und klingen wie zu Hause",
    "description": "Dein Kind, deine Sprache, deine Wurzeln. Persönliche Kindergeschichten in fünf Sprachen mit Figuren, die endlich aussehen wie die Familie auf dem Sofa."
  },
  "grandparent": {
    "title": "Sei dabei, von überall —",
    "titleHighlight": "in einer Geschichte, die für immer bleibt",
    "description": "Erstelle ein einzigartiges Bilderbuch von zu Hause aus und lass es weltweit an dein Enkelkind liefern. Mit persönlicher Widmung auf der ersten Seite."
  },
  "gift-giver": {
    "title": "Das Geschenk, das sie hüten —",
    "titleHighlight": "bis sie sechzehn sind",
    "description": "Spielzeug geht kaputt. Kleidung wird zu klein. Eine personalisierte Geschichte mit dem Geburtstagskind als Held wird zum Bettzeit-Favoriten — und zum Schatz im Regal."
  },
  "transition": {
    "title": "Eine Geschichte für alles —",
    "titleHighlight": "was als Nächstes kommt",
    "description": "Neues Geschwisterchen, neue Schule, Umzug — wenn dein Kind sich als Held der Geschichte sieht, fühlt sich jede große Veränderung wie ein Abenteuer an."
  },
  "neurodivergent": {
    "title": "Geschichten, gebaut um —",
    "titleHighlight": "genau das, was sie lieben",
    "description": "Dinos, Züge, jedes Pokémon mit Namen — egal welche Leidenschaft, die Geschichte wird darum gebaut. Bestätigend, nie etikettierend."
  },
  "educator": {
    "title": "Personalisierte Geschichten —",
    "titleHighlight": "für jeden Leser im Raum",
    "description": "Erstelle altersgerechte Geschichten für jedes Kind in deiner Klasse oder Praxis. Mehrsprachig, illustriert, bereit zum Vorlesen oder Drucken."
  }
}
```

Insert under `landing.hero` in `src/locales/de.json`.

- [ ] **Step 4: Add the ES block**

```json
"personas": {
  "engaged-parent": {
    "title": "El cuento de esta noche —",
    "titleHighlight": "con tu hijo de protagonista",
    "description": "Olvida la pantalla. En dos minutos creas una historia nueva donde tu peque es el héroe — distinta cada noche, lista antes de apagar la luz."
  },
  "representation": {
    "title": "Historias que se parecen —",
    "titleHighlight": "y suenan como en casa",
    "description": "Tu hijo, tu idioma, tus raíces. Cuentos personalizados en cinco idiomas con personajes que por fin se parecen a la familia del sofá."
  },
  "grandparent": {
    "title": "Estate cerca, estés donde estés —",
    "titleHighlight": "en una historia que guardarán para siempre",
    "description": "Crea un libro único desde casa y envíalo a tu nieto a cualquier parte del mundo. Añade una dedicatoria personal en la primera página."
  },
  "gift-giver": {
    "title": "El regalo que conservarán —",
    "titleHighlight": "hasta los dieciséis",
    "description": "Los juguetes se rompen. La ropa se queda pequeña. Un cuento personalizado con el cumpleañero de héroe se vuelve primero el favorito antes de dormir, luego el tesoro en la estantería."
  },
  "transition": {
    "title": "Una historia para todo —",
    "titleHighlight": "lo que viene después",
    "description": "Un hermanito, un colegio nuevo, una mudanza — cuando tu hijo se ve como el héroe de la historia, el gran cambio empieza a sentirse como una aventura."
  },
  "neurodivergent": {
    "title": "Historias hechas a medida —",
    "titleHighlight": "de lo que más les apasiona",
    "description": "Dinosaurios, trenes, cada Pokémon por su nombre — sea cual sea su pasión, la historia se construye en torno a ella. Celebrando, nunca etiquetando."
  },
  "educator": {
    "title": "Cuentos personalizados —",
    "titleHighlight": "para cada lector del aula",
    "description": "Crea historias adaptadas para cada niño de tu clase o tu consulta. Multilingües, ilustradas, listas para leer en voz alta o imprimir."
  }
}
```

Insert under `landing.hero` in `src/locales/es.json`.

- [ ] **Step 5: Validate every JSON file parses**

```bash
for f in en nl fr de es; do
  node -e "JSON.parse(require('fs').readFileSync('src/locales/$f.json','utf8'))" \
    && echo "$f: OK" || echo "$f: FAIL"
done
```

Expected: `en: OK` through `es: OK`.

- [ ] **Step 6: Commit**

```bash
git add src/locales/nl.json src/locales/fr.json src/locales/de.json src/locales/es.json
git commit -m "feat(persona): add NL/FR/DE/ES hero copy variants"
```

---

## Task 7: Wire `HeroIntro` to render persona-specific hero copy

The change: replace the three `t('landing.hero.…')` calls with persona-aware lookups. Use `i18next`'s `defaultValue` so any missing variant falls back to the generic copy automatically. No conditional branching, no extra props — the persona resolution is a single hook call.

**Files:**
- Modify: `src/components/landing/HeroIntro.tsx`

- [ ] **Step 1: Import the hook at the top of the file**

In `src/components/landing/HeroIntro.tsx`, after the existing imports, add:

```ts
import { usePersona } from '@/hooks/usePersona';
```

- [ ] **Step 2: Call the hook inside the component**

Inside `HeroIntro`, just after `const navigate = useNavigate();` add:

```ts
const { persona } = usePersona();
```

- [ ] **Step 3: Replace the three hero text calls**

Replace the existing eyebrow/headline/highlight/description usage so each `t(...)` call carries a persona-variant key with a fallback. Concretely:

Old:
```tsx
{t('landing.hero.title')}
```
New:
```tsx
{t(`landing.hero.personas.${persona}.title`, { defaultValue: t('landing.hero.title') })}
```

Old:
```tsx
{t('landing.hero.titleHighlight')}
```
New:
```tsx
{t(`landing.hero.personas.${persona}.titleHighlight`, { defaultValue: t('landing.hero.titleHighlight') })}
```

Old:
```tsx
{t('landing.hero.description')}
```
New:
```tsx
{t(`landing.hero.personas.${persona}.description`, { defaultValue: t('landing.hero.description') })}
```

Leave the eyebrow (`✨ Where AI Meets Imagination ✨`) and CTA copy alone — those stay generic for v1.

- [ ] **Step 4: Smoke-test in the dev server**

Run: `npm run dev`, then visit:
- `http://localhost:5173/?aud=grandparent` — hero should read "Be there from anywhere…"
- `http://localhost:5173/?aud=representation` — hero should read "Stories that look…"
- `http://localhost:5173/` — hero should read the original "Create Magical Children's Books…"
- `http://localhost:5173/?aud=banana` — same as default.

Switch language to NL via the language switcher → variants should re-render in Dutch.

- [ ] **Step 5: Commit**

```bash
git add src/components/landing/HeroIntro.tsx
git commit -m "feat(persona): render persona-specific hero copy on landing"
```

---

## Task 8: Lift `usePersona()` in `Landing.tsx` for analytics coverage

`HeroIntro` is unmounted briefly during the dev-server HMR / auth redirect path; firing the analytics event from a parent component guarantees the `persona_view` event lands even for the (rare) authenticated user who hits `/` and bounces into `/app/home`.

**Files:**
- Modify: `src/pages/Landing.tsx`

- [ ] **Step 1: Import and call the hook**

In `src/pages/Landing.tsx`, after the existing `const { t } = useTranslation();` line, add:

```ts
import { usePersona } from '@/hooks/usePersona';
// …
usePersona(); // fires persona_view + persists aud — return value unused at this layer
```

(The hook is idempotent per session — calling it from both `Landing` and `HeroIntro` is safe because of the sessionStorage flag added in Task 4.)

- [ ] **Step 2: Manual verify the analytics event fires**

Run: `npm run dev`, open DevTools → Network/console, visit `http://localhost:5173/?aud=grandparent`.
Expected: one `persona_view` event in `pushEvent` (visible if you temporarily `console.log` inside the analytics util) with `{ slug: 'grandparent' }`.

- [ ] **Step 3: Commit**

```bash
git add src/pages/Landing.tsx
git commit -m "feat(persona): fire persona_view from Landing for full coverage"
```

---

## Task 9: Document the ad-platform `aud=` setup for the marketing team

This is the half of the system that lives outside the codebase. Without it, no traffic carries a persona slug and the whole feature is dead code.

**Files:**
- Create: `docs/marketing/ad-platform-aud-setup.md`

- [ ] **Step 1: Write the marketing ops doc**

Contents:

````markdown
# `aud=` URL parameter setup for Meta and Google Ads

The KidsNovel landing page reads an `aud=` URL parameter, normalises it to one of seven persona slugs, and renders persona-specific hero copy. To make this work, every ad in Meta and Google must carry an `aud=` value that maps to a known slug.

**Locked slug vocabulary:** `engaged-parent`, `representation`, `grandparent`, `gift-giver`, `transition`, `neurodivergent`, `educator`. See [`docs/personas.md`](../personas.md) for what each one means.

## Meta (Facebook + Instagram)

Meta does true name-based dynamic insertion. Set this **once per ad** in *Ad → Tracking → URL parameters*:

```
utm_source=facebook&utm_medium=cpc&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&utm_term={{adset.name}}&aud={{adset.name}}
```

Then name each ad set with the persona slug as a prefix:

| Ad set name | Becomes `aud=` (URL-encoded) | Normalises to |
|-------------|-------------------------------|--------------|
| `Engaged Parent \| BENL \| Feed` | `Engaged%20Parent%20%7C%20BENL%20%7C%20Feed` | `engaged-parent` |
| `Grandparent \| FRFR \| Story` | `Grandparent%20%7C%20FRFR%20%7C%20Story` | `grandparent` |
| `Representation \| NLNL` | `Representation%20%7C%20NLNL` | `representation` |

The landing page handles the URL-encoding and pipe-stripping for you. Just keep the persona name as the first token of the ad-set name.

**Watch-out — "Values previously set" lock:** once an ad is published, the `aud=` value freezes to the ad-set name *at publish time*. Renaming the ad set later silently changes the URL the user sees vs. the locked value Meta still injects. If you rename, duplicate the ad to re-bind.

## Google Ads

Google has **no** `{adgroupname}` token. Two clean options:

### Option A — `{_aud}` custom parameter (recommended)

1. In each ad group → *Settings → Custom parameters → +*.
2. Name: `aud` (Google shows it as `{_aud}`). Value: the slug (`grandparent`, `engaged-parent`, …).
3. At the account or campaign level, set the **Final URL suffix** to:

   ```
   aud={_aud}
   ```

That's it. The URL carries `aud=grandparent` — clean, no lookup table, no encoding to worry about. Set it once per ad group (~17 ad groups = a 15-minute job) and it's stable forever.

### Option B — `{adgroupid}` (only if you can't use custom parameters)

Final URL suffix: `aud={adgroupid}` → URL carries `aud=123456789`. Requires the landing page to keep an ID → slug map, which we currently **do not** support. Use Option A.

## QA checklist

- [ ] Visit `https://kidsnovel.com/?aud=grandparent` — hero copy switches to "Be there from anywhere…"
- [ ] Visit `https://kidsnovel.com/?aud=banana` — hero falls back to the default copy
- [ ] In GA / pixel dashboard, confirm a `persona_view` event with `slug: grandparent` after the visit
- [ ] Click a live Meta ad in preview mode — confirm the URL bar contains `aud=…` with the expected ad-set name
- [ ] Click a live Google ad — confirm the URL bar contains `aud=<slug>` (no numeric ID)
````

- [ ] **Step 2: Commit**

```bash
git add docs/marketing/ad-platform-aud-setup.md
git commit -m "docs(marketing): document aud= setup for Meta and Google ads"
```

---

## Task 10: Update CLAUDE.md key-files table

**Files:**
- Modify: `CLAUDE.md`

- [ ] **Step 1: Add two rows to the Key Files table**

In `CLAUDE.md`, find the Key Files table and add:

```markdown
| `src/utils/persona.ts` | Persona slug registry + `aud` URL-param normalizer (Meta encoded / Google clean) + 30-day localStorage persistence |
| `src/hooks/usePersona.ts` | Reads `?aud=`, resolves active persona, fires `persona_view` analytics once per session |
```

And under Development Rules, add one line:

```markdown
- Persona vocabulary is locked — see [docs/personas.md](docs/personas.md). To add a slug, also update `src/utils/persona.ts` (registry + aliases), all five locale files, and `docs/marketing/ad-platform-aud-setup.md`.
```

- [ ] **Step 2: Commit**

```bash
git add CLAUDE.md
git commit -m "docs(claude): note persona module and slug-vocabulary rule"
```

---

## Out of scope for v1 (parking lot)

These are deliberately *not* in this plan. Capture them as follow-up phases when the v1 hero-swap proves it lifts conversion.

1. **Per-persona hero image.** Right now every persona sees the same `BookCoverGrid`. Future: swap the image asset per persona (grandparent → dedication page mock; representation → diverse character grid).
2. **Per-persona CTA copy.** "Start creating" stays generic; A/B-test variants like "Make tonight's story" (engaged-parent) vs. "Build their book" (grandparent).
3. **Per-persona testimonials.** Filter the `Testimonials` carousel to show persona-matched quotes first.
4. **Per-persona pricing emphasis.** Grandparent → 100-token pack first; engaged-parent → 20-token pack first.
5. **Programmatic SEO per `transition` sub-event.** Pages like `/stories/new-sibling`, `/stories/starting-school` with persona = `transition` pre-applied.
6. **Server-side `aud` capture** (edge function) so the very first paint is persona-specific — no client-side flash of generic copy. Worth doing only if the hydration flash is visible.
7. **Persona-aware signup flow.** `signup?aud=grandparent` could pre-tick a "shipping address differs from billing" toggle.
8. **Admin override.** A `?aud=` value should be inspectable in the support tool when a user reports a problem ("what landing variant did they see?").

---

## Self-Review

**Spec coverage:**
- ✅ Persona research in branding md files → Task 0 (done in this PR, before plan starts).
- ✅ `aud=` URL param captured → Task 4 (`usePersona` reads `searchParams.get('aud')`).
- ✅ Normalizer handles both Meta URL-encoded names *and* Google clean slugs → Task 2.
- ✅ Hero title changes per persona → Tasks 5–7.
- ✅ Per language → Task 6 (NL/FR/DE/ES) + Task 5 (EN).
- ✅ Marketing-team ops doc for setting up `aud` in Meta and Google → Task 9.

**Placeholder scan:** None. Every step contains the actual code or copy.

**Type consistency:** `PersonaSlug` is the single source of truth — `PERSONAS`, `DEFAULT_PERSONA`, `normalizePersona`, `loadPersona`, `savePersona`, `usePersona`, and the locale keys all use the same seven slugs.

---

*Plan v1.0 — 2026-05-29*
