import { CRISIS_SERVICES } from '@luwte/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The markup that is on the page when the app never starts.
 *
 * `index.html` carries a fallback inside `#root` which React replaces the
 * instant it mounts, and which stays put when it never does — a build with no
 * Firebase config throws while its modules are still evaluating, before any
 * error boundary exists to catch it.
 *
 * **The crisis numbers are written into that markup rather than linked to**,
 * and this file is what stops them drifting from `CRISIS_SERVICES`. It used to
 * be a link to `/crisis`, which is a React route inside the very bundle that
 * just failed, and `firebase.json` rewrites every path back to this same file
 * — so during the one failure the fallback exists to cover, tapping it served
 * these two lines again. A `tel:` link needs no router, no bundle and no
 * JavaScript, which is exactly why it belongs here.
 *
 * Reading the real file rather than a fixture is the point: a fixture would
 * pass while the shipped page was wrong.
 */
const html = readFileSync(join(__dirname, '..', 'index.html'), 'utf8');

describe('the fallback that shows when the app cannot start', () => {
  it('carries every crisis number as a dialable link', () => {
    for (const service of CRISIS_SERVICES) {
      expect(html, `${service.display} is missing from the fallback`).toContain(
        `href="${service.dial}"`,
      );
    }
  });

  it('never sends somebody to a route to find them', () => {
    // The whole failure mode: /crisis cannot render when the bundle did not
    // load, and the hosting rewrite would serve this same page back.
    expect(html).not.toContain('href="/crisis"');
  });

  it('says something in both languages', () => {
    // Dutch opens always, but a supporter or a clinician may not read it, and
    // this is the one screen where guessing is not good enough.
    expect(html).toContain('luwte kan nu niet opstarten');
    expect(html).toContain('luwte cannot start right now');
  });

  it('stays free of script, because the CSP would block one', () => {
    // `script-src 'self'` in firebase.json. An inline script here would be
    // silently dropped and the fallback would be a blank page again.
    const root = html.slice(html.indexOf('<div id="root">'), html.indexOf('</div>'));
    expect(root).not.toContain('<script');
    expect(root).not.toMatch(/\son\w+=/);
  });
});
