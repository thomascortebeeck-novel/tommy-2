import { createHmac, timingSafeEqual } from 'node:crypto';

export function sign(payload: string, secret: string): string {
  return createHmac('sha256', secret).update(payload).digest('hex');
}

export function verify(payload: string, signature: string, secret: string): boolean {
  const expected = sign(payload, secret);
  if (expected.length !== signature.length) return false;
  try {
    return timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

export interface SessionTokenPayload {
  startTimeMs: number;
  nonce: string;
}

export function encodeToken(p: SessionTokenPayload, secret: string): string {
  const body = Buffer.from(JSON.stringify(p)).toString('base64url');
  const sig = sign(body, secret);
  return `${body}.${sig}`;
}

export function decodeToken(token: string, secret: string): SessionTokenPayload | null {
  const i = token.indexOf('.');
  if (i < 0) return null;
  const body = token.slice(0, i);
  const sig = token.slice(i + 1);
  if (!verify(body, sig, secret)) return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionTokenPayload;
  } catch {
    return null;
  }
}
