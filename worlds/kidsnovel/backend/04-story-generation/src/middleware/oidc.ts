import { Request, Response, NextFunction } from 'express';
import { OAuth2Client } from 'google-auth-library';

// Shared client — OAuth2Client caches Google's public keys so each
// subsequent verifyIdToken call skips the network round trip.
const authClient = new OAuth2Client();

/**
 * Middleware that verifies an incoming Google OIDC token.
 *
 * Designed for endpoints invoked by Cloud Tasks (or Cloud Scheduler, Pub/Sub,
 * etc). The task carries an Authorization: Bearer <token> where the token is
 * a Google-signed JWT with:
 *   - iss = https://accounts.google.com
 *   - aud = <audience we configured when creating the task>
 *   - email = <invoker service account>
 *
 * This middleware checks all three. Any failure → 401/403.
 *
 * It's intentionally strict: the audience must match the TASKS_WORKER_URL
 * env var EXACTLY (not startsWith), and the email must match
 * TASKS_INVOKER_SA. That way even if an attacker got a valid Google OIDC
 * token for some other service, they can't use it against this endpoint.
 */
export function requireOidcToken() {
  const expectedAudience = process.env.TASKS_WORKER_URL;
  const expectedEmail = process.env.TASKS_INVOKER_SA;

  return async (req: Request, res: Response, next: NextFunction) => {
    if (!expectedAudience || !expectedEmail) {
      console.error('[oidc] TASKS_WORKER_URL or TASKS_INVOKER_SA not set — refusing all requests');
      res.status(503).json({ error: 'Worker not configured' });
      return;
    }

    const auth = req.headers.authorization || '';
    const match = auth.match(/^Bearer (.+)$/);
    if (!match) {
      res.status(401).json({ error: 'Missing bearer token' });
      return;
    }
    const idToken = match[1];

    try {
      const ticket = await authClient.verifyIdToken({
        idToken,
        audience: expectedAudience,
      });
      const payload = ticket.getPayload();
      if (!payload) {
        res.status(401).json({ error: 'Invalid token payload' });
        return;
      }
      if (payload.iss !== 'https://accounts.google.com' && payload.iss !== 'accounts.google.com') {
        res.status(401).json({ error: 'Invalid issuer' });
        return;
      }
      if (payload.email !== expectedEmail) {
        console.warn(`[oidc] rejected token from ${payload.email} (expected ${expectedEmail})`);
        res.status(403).json({ error: 'Forbidden' });
        return;
      }
      if (payload.email_verified === false) {
        res.status(403).json({ error: 'Unverified email on token' });
        return;
      }
      next();
    } catch (err: any) {
      console.error('[oidc] verification failed:', err?.message || err);
      res.status(401).json({ error: 'Invalid token' });
    }
  };
}
