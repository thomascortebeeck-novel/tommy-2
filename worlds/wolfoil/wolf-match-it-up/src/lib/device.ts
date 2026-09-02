const KEY = 'wolf-device-id';

// Stable per-browser identifier used to dedup leaderboard entries.
// Generated on first visit and persisted to localStorage. If the user
// clears storage or opens an incognito window a fresh ID is created and
// the leaderboard will accept a new entry — that's an accepted trade-off
// for a no-auth PoC. The prize policy at the booth (§T&C 3: one prize
// per device) is the real enforcement layer.
export function getDeviceId(): string {
  try {
    let id = localStorage.getItem(KEY);
    if (!id || !/^[0-9a-f-]{16,}$/i.test(id)) {
      id = generateId();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    // Safari private mode etc. can throw on localStorage — never fatal.
    return generateId();
  }
}

function generateId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    // Very old browsers: cheap fallback.
    return 'x' + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
}
