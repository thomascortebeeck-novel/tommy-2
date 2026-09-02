import { Router, Request, Response } from 'express';
import { query, queryOne, requireAuth, sendSlackAlert } from '@kidsnovel/shared';
import crypto from 'crypto';

const router = Router();

// ── Admin allowlist (shared with social.ts) ──────────────────────────
const ADMIN_EMAILS = new Set([
  'thomas.cortebeeck@kids-novel.com',
  'thomas.cortebeeck@streamz.be',
]);
function isAdmin(req: Request): boolean {
  return !!req.userEmail && ADMIN_EMAILS.has(req.userEmail);
}

// ── Config ───────────────────────────────────────────────────────────
const META_CLIENT_ID       = process.env.META_CLIENT_ID || '';
const META_CLIENT_SECRET   = process.env.META_CLIENT_SECRET || '';
const TIKTOK_CLIENT_KEY    = process.env.TIKTOK_CLIENT_KEY || '';
const TIKTOK_CLIENT_SECRET = process.env.TIKTOK_CLIENT_SECRET || '';
const PUBLIC_API_BASE      = process.env.PUBLIC_API_BASE || 'https://kidsnovel-gateway-633811229890.europe-west1.run.app';
const ADMIN_RETURN_URL     = process.env.ADMIN_RETURN_URL || 'https://kidsnovel.com/admin/dashboard';

const META_REDIRECT_URI    = `${PUBLIC_API_BASE}/api/admin/social/connect/instagram/callback`;
const TIKTOK_REDIRECT_URI  = `${PUBLIC_API_BASE}/api/admin/social/connect/tiktok/callback`;

const META_SCOPES = [
  'instagram_basic',
  'instagram_content_publish',
  'pages_show_list',
  'pages_read_engagement',
  'pages_manage_posts',
  'business_management',
].join(',');

// TikTok Upload-to-Inbox requires only video.upload. Direct Post needs video.publish
// but that requires a longer review. Start with video.upload.
const TIKTOK_SCOPES = 'user.info.basic,video.upload';

// In-memory OAuth state store — short-lived CSRF tokens, cleared after use.
// Works fine for a single Cloud Run instance; if you scale to >1 instance,
// move this to Redis/Firestore.
const oauthStates = new Map<string, { platform: string; adminUid: string; createdAt: number }>();
const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes

function createState(platform: string, adminUid: string): string {
  // Purge expired states opportunistically
  const now = Date.now();
  for (const [k, v] of oauthStates.entries()) {
    if (now - v.createdAt > STATE_TTL_MS) oauthStates.delete(k);
  }
  const state = crypto.randomBytes(16).toString('hex');
  oauthStates.set(state, { platform, adminUid, createdAt: now });
  return state;
}

function consumeState(state: string): { platform: string; adminUid: string } | null {
  const entry = oauthStates.get(state);
  if (!entry) return null;
  oauthStates.delete(state);
  if (Date.now() - entry.createdAt > STATE_TTL_MS) return null;
  return { platform: entry.platform, adminUid: entry.adminUid };
}

// Ensure the social_connections table exists (idempotent).
async function ensureConnectionsTable(): Promise<void> {
  await query(`
    CREATE TABLE IF NOT EXISTS public.social_connections (
      id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      platform       TEXT NOT NULL UNIQUE,
      account_name   TEXT,
      external_id    TEXT,
      page_id        TEXT,
      access_token   TEXT NOT NULL,
      refresh_token  TEXT,
      expires_at     TIMESTAMPTZ,
      scopes         TEXT,
      metadata       JSONB DEFAULT '{}'::jsonb,
      connected_by   TEXT NOT NULL,
      connected_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
      updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
}

// ── GET /api/admin/social/connections ────────────────────────────────
// List current connections (without exposing tokens)
router.get('/connections', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureConnectionsTable();
    const connections = await query(
      `SELECT platform, account_name, external_id, scopes, expires_at, connected_at
       FROM social_connections ORDER BY platform`
    );
    res.json({
      connections,
      config: {
        meta_configured: !!META_CLIENT_ID && !!META_CLIENT_SECRET,
        tiktok_configured: !!TIKTOK_CLIENT_KEY && !!TIKTOK_CLIENT_SECRET,
      },
    });
  } catch (error: any) {
    console.error('List connections error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ── DELETE /api/admin/social/connections/:platform ───────────────────
router.delete('/connections/:platform', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await query('DELETE FROM social_connections WHERE platform = $1', [req.params.platform]);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ═════════════════════════════════════════════════════════════════════
// Instagram / Meta OAuth
// ═════════════════════════════════════════════════════════════════════

// ── GET /api/admin/social/connect/instagram ──────────────────────────
// Returns the Facebook OAuth consent URL as JSON. The frontend opens this
// URL in a new tab (navigation-based requests can't carry the Bearer
// token, so we can't do an HTTP redirect from this authenticated endpoint).
router.get('/connect/instagram', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    if (!META_CLIENT_ID) {
      res.status(500).json({ error: 'META_CLIENT_ID not configured' });
      return;
    }
    const state = createState('instagram', req.userId!);
    const url = new URL('https://www.facebook.com/v19.0/dialog/oauth');
    url.searchParams.set('client_id', META_CLIENT_ID);
    url.searchParams.set('redirect_uri', META_REDIRECT_URI);
    url.searchParams.set('scope', META_SCOPES);
    url.searchParams.set('state', state);
    url.searchParams.set('response_type', 'code');
    res.json({ url: url.toString() });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ── GET /api/admin/social/connect/instagram/callback ─────────────────
// Exchanges code → short-lived → long-lived → page token → IG business id.
// Important: this endpoint is PUBLIC (no requireAuth) because Facebook redirects
// here with just the code + state — the state binds it back to the admin.
router.get('/connect/instagram/callback', async (req: Request, res: Response) => {
  try {
    const { code, state, error: fbError } = req.query;
    if (fbError) {
      res.redirect(`${ADMIN_RETURN_URL}?tab=social&oauth_error=${encodeURIComponent(String(fbError))}`);
      return;
    }
    if (!code || !state) {
      res.status(400).send('Missing code or state');
      return;
    }
    const entry = consumeState(String(state));
    if (!entry || entry.platform !== 'instagram') {
      res.status(400).send('Invalid or expired state');
      return;
    }

    // Step 1: exchange code for short-lived user token
    const shortTokenUrl = new URL('https://graph.facebook.com/v19.0/oauth/access_token');
    shortTokenUrl.searchParams.set('client_id', META_CLIENT_ID);
    shortTokenUrl.searchParams.set('client_secret', META_CLIENT_SECRET);
    shortTokenUrl.searchParams.set('redirect_uri', META_REDIRECT_URI);
    shortTokenUrl.searchParams.set('code', String(code));
    const shortResp = await fetch(shortTokenUrl.toString());
    const shortData: any = await shortResp.json();
    if (!shortResp.ok || !shortData.access_token) {
      console.error('[IG OAuth] short token error:', shortData);
      res.redirect(`${ADMIN_RETURN_URL}?tab=social&oauth_error=${encodeURIComponent(shortData.error?.message || 'Token exchange failed')}`);
      return;
    }

    // Step 2: upgrade to long-lived user token (~60 days)
    const longTokenUrl = new URL('https://graph.facebook.com/v19.0/oauth/access_token');
    longTokenUrl.searchParams.set('grant_type', 'fb_exchange_token');
    longTokenUrl.searchParams.set('client_id', META_CLIENT_ID);
    longTokenUrl.searchParams.set('client_secret', META_CLIENT_SECRET);
    longTokenUrl.searchParams.set('fb_exchange_token', shortData.access_token);
    const longResp = await fetch(longTokenUrl.toString());
    const longData: any = await longResp.json();
    if (!longResp.ok || !longData.access_token) {
      console.error('[IG OAuth] long token error:', longData);
      res.redirect(`${ADMIN_RETURN_URL}?tab=social&oauth_error=${encodeURIComponent('Could not get long-lived token')}`);
      return;
    }
    const longLivedUserToken = longData.access_token as string;
    const expiresInSeconds = (longData.expires_in as number) || 60 * 24 * 3600;

    // Step 3: list the pages this user manages
    const pagesResp = await fetch(`https://graph.facebook.com/v19.0/me/accounts?access_token=${encodeURIComponent(longLivedUserToken)}`);
    const pagesData: any = await pagesResp.json();
    if (!pagesResp.ok || !Array.isArray(pagesData.data) || pagesData.data.length === 0) {
      console.error('[IG OAuth] pages error:', pagesData);
      res.redirect(`${ADMIN_RETURN_URL}?tab=social&oauth_error=${encodeURIComponent('No Facebook Pages found on this account')}`);
      return;
    }
    // Use the first page — if multi-page support is needed later, prompt the user.
    const page = pagesData.data[0];
    const pageId = page.id as string;
    const pageToken = page.access_token as string; // page tokens from a long-lived user token are long-lived too

    // Step 4: find the IG business account linked to that page
    const igResp = await fetch(
      `https://graph.facebook.com/v19.0/${pageId}?fields=instagram_business_account&access_token=${encodeURIComponent(pageToken)}`
    );
    const igData: any = await igResp.json();
    const igUserId = igData?.instagram_business_account?.id;
    if (!igUserId) {
      res.redirect(`${ADMIN_RETURN_URL}?tab=social&oauth_error=${encodeURIComponent('Instagram Business account not linked to this Page')}`);
      return;
    }

    // Step 5: fetch IG account username for display
    const accountResp = await fetch(
      `https://graph.facebook.com/v19.0/${igUserId}?fields=username&access_token=${encodeURIComponent(pageToken)}`
    );
    const accountData: any = await accountResp.json();
    const username = accountData?.username || null;

    // Step 6: persist
    await query(
      `INSERT INTO social_connections
        (platform, account_name, external_id, page_id, access_token, expires_at, scopes, metadata, connected_by)
       VALUES ('instagram', $1, $2, $3, $4, NOW() + ($5 || ' seconds')::interval, $6, $7, $8)
       ON CONFLICT (platform) DO UPDATE SET
         account_name  = EXCLUDED.account_name,
         external_id   = EXCLUDED.external_id,
         page_id       = EXCLUDED.page_id,
         access_token  = EXCLUDED.access_token,
         expires_at    = EXCLUDED.expires_at,
         scopes        = EXCLUDED.scopes,
         metadata      = EXCLUDED.metadata,
         connected_by  = EXCLUDED.connected_by,
         updated_at    = NOW()`,
      [
        username,
        igUserId,
        pageId,
        pageToken,
        String(expiresInSeconds),
        META_SCOPES,
        JSON.stringify({ page_name: page.name || null }),
        entry.adminUid,
      ]
    );

    res.redirect(`${ADMIN_RETURN_URL}?tab=social&connected=instagram`);
  } catch (error: any) {
    console.error('[IG OAuth] callback error:', error);
    sendSlackAlert({
      severity: 'warning',
      title: 'Instagram OAuth callback failed',
      fields: {
        Error: error?.message || String(error),
        Note: 'Someone tried to connect an Instagram account and the OAuth round-trip broke. Check credentials and redirect URI configuration.',
      },
    }).catch(() => {});
    res.redirect(`${ADMIN_RETURN_URL}?tab=social&oauth_error=${encodeURIComponent(error.message || 'Unknown error')}`);
  }
});

// ═════════════════════════════════════════════════════════════════════
// TikTok OAuth
// ═════════════════════════════════════════════════════════════════════

// ── GET /api/admin/social/connect/tiktok ─────────────────────────────
router.get('/connect/tiktok', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    if (!TIKTOK_CLIENT_KEY) {
      res.status(500).json({ error: 'TIKTOK_CLIENT_KEY not configured' });
      return;
    }
    const state = createState('tiktok', req.userId!);
    const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
    url.searchParams.set('client_key', TIKTOK_CLIENT_KEY);
    url.searchParams.set('scope', TIKTOK_SCOPES);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('redirect_uri', TIKTOK_REDIRECT_URI);
    url.searchParams.set('state', state);
    res.json({ url: url.toString() });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ── GET /api/admin/social/connect/tiktok/callback ────────────────────
router.get('/connect/tiktok/callback', async (req: Request, res: Response) => {
  try {
    const { code, state, error: ttError } = req.query;
    if (ttError) {
      res.redirect(`${ADMIN_RETURN_URL}?tab=social&oauth_error=${encodeURIComponent(String(ttError))}`);
      return;
    }
    if (!code || !state) {
      res.status(400).send('Missing code or state');
      return;
    }
    const entry = consumeState(String(state));
    if (!entry || entry.platform !== 'tiktok') {
      res.status(400).send('Invalid or expired state');
      return;
    }

    // Exchange code for access token + refresh token
    const tokenResp = await fetch('https://open.tiktokapis.com/v2/oauth/token/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Cache-Control': 'no-cache',
      },
      body: new URLSearchParams({
        client_key: TIKTOK_CLIENT_KEY,
        client_secret: TIKTOK_CLIENT_SECRET,
        code: String(code),
        grant_type: 'authorization_code',
        redirect_uri: TIKTOK_REDIRECT_URI,
      }).toString(),
    });
    const tokenData: any = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      console.error('[TikTok OAuth] token error:', tokenData);
      res.redirect(`${ADMIN_RETURN_URL}?tab=social&oauth_error=${encodeURIComponent('TikTok token exchange failed')}`);
      return;
    }
    const accessToken = tokenData.access_token as string;
    const refreshToken = tokenData.refresh_token as string;
    const expiresIn = (tokenData.expires_in as number) || 24 * 3600;
    const openId = tokenData.open_id as string;

    // Fetch user info for display
    const userResp = await fetch('https://open.tiktokapis.com/v2/user/info/?fields=display_name,username', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const userData: any = await userResp.json();
    const displayName = userData?.data?.user?.display_name || userData?.data?.user?.username || null;

    await query(
      `INSERT INTO social_connections
        (platform, account_name, external_id, access_token, refresh_token, expires_at, scopes, connected_by)
       VALUES ('tiktok', $1, $2, $3, $4, NOW() + ($5 || ' seconds')::interval, $6, $7)
       ON CONFLICT (platform) DO UPDATE SET
         account_name  = EXCLUDED.account_name,
         external_id   = EXCLUDED.external_id,
         access_token  = EXCLUDED.access_token,
         refresh_token = EXCLUDED.refresh_token,
         expires_at    = EXCLUDED.expires_at,
         scopes        = EXCLUDED.scopes,
         connected_by  = EXCLUDED.connected_by,
         updated_at    = NOW()`,
      [displayName, openId, accessToken, refreshToken, String(expiresIn), TIKTOK_SCOPES, entry.adminUid]
    );

    res.redirect(`${ADMIN_RETURN_URL}?tab=social&connected=tiktok`);
  } catch (error: any) {
    console.error('[TikTok OAuth] callback error:', error);
    sendSlackAlert({
      severity: 'warning',
      title: 'TikTok OAuth callback failed',
      fields: {
        Error: error?.message || String(error),
        Note: 'Someone tried to connect a TikTok account and the OAuth round-trip broke. Check credentials and redirect URI configuration.',
      },
    }).catch(() => {});
    res.redirect(`${ADMIN_RETURN_URL}?tab=social&oauth_error=${encodeURIComponent(error.message || 'Unknown error')}`);
  }
});

// ═════════════════════════════════════════════════════════════════════
// Publishing functions (used from social.ts publish route)
// ═════════════════════════════════════════════════════════════════════

interface PublishResult {
  success: boolean;
  platform_post_id?: string;
  platform_post_url?: string;
  error?: string;
}

/** Get a connection by platform, or null if not connected. */
export async function getConnection(platform: string) {
  await ensureConnectionsTable();
  return queryOne('SELECT * FROM social_connections WHERE platform = $1', [platform]);
}

/**
 * Publish a photo or video to Instagram via the Graph API.
 *  - images: POST /{ig-id}/media with image_url
 *  - videos: POST /{ig-id}/media with media_type=REELS or VIDEO, video_url → poll → publish
 */
export async function publishToInstagram(
  post: { media_url: string; media_type: string; caption: string; media_duration_seconds: number | null },
  kind: 'instagram_feed' | 'instagram_reel'
): Promise<PublishResult> {
  const conn = await getConnection('instagram') as any;
  if (!conn) return { success: false, error: 'Instagram not connected' };
  const igUserId = conn.external_id;
  const token = conn.access_token;
  if (!igUserId || !token) return { success: false, error: 'Instagram connection missing credentials' };

  try {
    const createParams: Record<string, string> = { caption: post.caption || '', access_token: token };
    if (post.media_type === 'image') {
      createParams.image_url = post.media_url;
    } else {
      createParams.video_url = post.media_url;
      createParams.media_type = kind === 'instagram_reel' ? 'REELS' : 'VIDEO';
    }

    const createResp = await fetch(`https://graph.facebook.com/v19.0/${igUserId}/media`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(createParams).toString(),
    });
    const createData: any = await createResp.json();
    if (!createResp.ok || !createData.id) {
      return { success: false, error: createData.error?.message || 'Container creation failed' };
    }
    const creationId = createData.id as string;

    // For videos, poll until FINISHED (max ~5 minutes)
    if (post.media_type === 'video') {
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 10_000));
        const statusResp = await fetch(
          `https://graph.facebook.com/v19.0/${creationId}?fields=status_code&access_token=${encodeURIComponent(token)}`
        );
        const statusData: any = await statusResp.json();
        if (statusData.status_code === 'FINISHED') break;
        if (statusData.status_code === 'ERROR') {
          return { success: false, error: 'Instagram container processing failed' };
        }
      }
    }

    // Publish
    const publishResp = await fetch(`https://graph.facebook.com/v19.0/${igUserId}/media_publish`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ creation_id: creationId, access_token: token }).toString(),
    });
    const publishData: any = await publishResp.json();
    if (!publishResp.ok || !publishData.id) {
      return { success: false, error: publishData.error?.message || 'Publish failed' };
    }

    return {
      success: true,
      platform_post_id: publishData.id as string,
      platform_post_url: `https://www.instagram.com/p/${publishData.id}/`,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Instagram publish error' };
  }
}

/**
 * Publish a video to TikTok via the Content Posting API (Upload-to-Inbox flow).
 * The video is uploaded by URL (PULL_FROM_URL), so TikTok fetches it from our
 * Firebase Storage URL directly. The video lands in the creator's inbox/drafts
 * and the admin finalises the post in the native app.
 */
export async function publishToTikTok(post: {
  media_url: string;
  media_type: string;
  caption: string;
}): Promise<PublishResult> {
  const conn = await getConnection('tiktok') as any;
  if (!conn) return { success: false, error: 'TikTok not connected' };
  if (post.media_type !== 'video') return { success: false, error: 'TikTok requires video' };

  try {
    const initResp = await fetch('https://open.tiktokapis.com/v2/post/publish/inbox/video/init/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
        Authorization: `Bearer ${conn.access_token}`,
      },
      body: JSON.stringify({
        source_info: {
          source: 'PULL_FROM_URL',
          video_url: post.media_url,
        },
      }),
    });
    const initData: any = await initResp.json();
    if (!initResp.ok || initData.error?.code !== 'ok') {
      return { success: false, error: initData.error?.message || 'TikTok init failed' };
    }
    const publishId = initData.data?.publish_id;
    return {
      success: true,
      platform_post_id: publishId,
      // TikTok doesn't return a public URL until the admin finalises the post in-app
      platform_post_url: null as any,
    };
  } catch (err: any) {
    return { success: false, error: err?.message || 'TikTok publish error' };
  }
}

export default router;
