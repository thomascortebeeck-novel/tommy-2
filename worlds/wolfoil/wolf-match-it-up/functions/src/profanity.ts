// bad-words v3: default export is the Filter constructor (CJS interop).
// eslint-disable-next-line @typescript-eslint/no-var-requires
const Filter = require('bad-words') as new () => {
  isProfane: (s: string) => boolean;
  addWords: (...w: string[]) => void;
};

// Compact NL/FR blocklist. Expand as moderation issues surface.
// Matched whole-word, case-insensitive.
const NL_FR_BLOCKLIST = [
  // NL
  'kut', 'kutje', 'lul', 'klootzak', 'eikel', 'hoer', 'hoeren', 'tering',
  'tyfus', 'kanker', 'mongool', 'flikker', 'pisbak', 'pleur', 'godver',
  'godverdomme', 'verdomme', 'reet', 'pik', 'neuk', 'neuken',
  // FR
  'merde', 'putain', 'salope', 'connard', 'connasse', 'enculé', 'encule',
  'enculer', 'foutre', 'pute', 'bite', 'couille', 'couilles', 'nique',
  'niquer', 'tapette', 'pédé', 'pede', 'batard', 'bâtard',
];

const filter = new Filter();
filter.addWords(...NL_FR_BLOCKLIST);

const SAFE_NICK_RE = /^[A-Za-z0-9 ]{2,20}$/;

export function isClean(nickname: string): boolean {
  if (!SAFE_NICK_RE.test(nickname)) return false;
  return !filter.isProfane(nickname);
}

// Exposed for tests.
export function _filterInstance() {
  return filter;
}
