import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createProxyMiddleware } from 'http-proxy-middleware';

const app = express();
app.set('trust proxy', true);
// Disable CSP — the gateway serves the SPA's index.html for /stories/:id
// (OG meta tag injection), and that HTML has inline scripts (GTM, JSON-LD,
// domain-redirect). Helmet's default CSP 'default-src self' blocks them,
// and also blocks the SPA's fetch calls to this same Cloud Run URL when
// served under kidsnovel.com. Other helmet protections stay on.
app.use(helmet({ contentSecurityPolicy: false }));

// CORS
const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173';
const allowedOrigins = frontendUrl.split(',').map((o: string) => o.trim());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true,
}));

// Rate limiting — generous to account for parallel API calls on list pages
// (home page loads all stories in parallel, profile loads balance + purchases + profile)
app.use(rateLimit({
  windowMs: 60_000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests' },
}));

// Health check
app.get('/health', (_req, res) => {
  res.json({ service: 'gateway', status: 'ok', timestamp: new Date().toISOString() });
});

// OG meta tag handler for shared stories.
// Firebase Hosting rewrites /stories/** to this Cloud Run service.
// For ALL requests (crawlers AND regular browsers), we fetch the SPA's
// index.html from Firebase Hosting CDN, inject story-specific OG meta tags,
// and serve the result. This gives crawlers proper OG tags AND lets regular
// browsers load the full SPA (React Router picks up the /stories/:id path).
let cachedIndexHtml: string | null = null;
let cacheTimestamp = 0;
const INDEX_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

async function getSpaIndexHtml(frontendBase: string): Promise<string | null> {
  const now = Date.now();
  if (cachedIndexHtml && now - cacheTimestamp < INDEX_CACHE_TTL) {
    return cachedIndexHtml;
  }
  try {
    const res = await fetch(`${frontendBase}/index.html`);
    if (res.ok) {
      cachedIndexHtml = await res.text();
      cacheTimestamp = now;
      return cachedIndexHtml;
    }
  } catch (err) {
    console.error('[og] Error fetching SPA index.html:', err);
  }
  return cachedIndexHtml; // Return stale cache if fetch fails
}

app.get('/stories/:storyId', async (req, res) => {
  const storyId = req.params.storyId;
  const frontendBase = (process.env.FRONTEND_URL || 'http://localhost:5173').split(',')[0].trim();

  // Fetch story metadata for OG tags
  let ogTitle = 'A KidsNovel Story';
  let ogDescription = 'A personalized children\'s storybook created with KidsNovel. Create your own at kidsnovel.com';
  let ogImage = `${frontendBase}/og-image.jpg`;
  const ogUrl = `${frontendBase}/stories/${storyId}`;

  try {
    const storyServiceUrl = process.env.STORY_PREVIEW_URL || 'http://localhost:8003';
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3000);
    try {
      const storyRes = await fetch(`${storyServiceUrl}/api/stories/${storyId}`, { signal: controller.signal });
      if (storyRes.ok) {
        const story = await storyRes.json() as any;
        if (story.is_public) {
          ogTitle = story.title || ogTitle;
          // Validate cover_url is a safe HTTPS URL before using it in OG tags
          if (story.cover_url && isSafeImageUrl(story.cover_url)) {
            ogImage = story.cover_url;
          }
        }
      }
    } finally {
      clearTimeout(timeoutId);
    }
  } catch (err) {
    console.error('[og] Error fetching story metadata:', err);
  }

  // Fetch and serve the SPA index.html with injected OG tags
  const indexHtml = await getSpaIndexHtml(frontendBase);
  if (indexHtml) {
    // Replace the default OG tags in index.html with story-specific ones
    const html = indexHtml
      .replace(/<meta property="og:title"[^>]*>/, `<meta property="og:title" content="${escapeHtml(ogTitle)} — A KidsNovel Story" />`)
      .replace(/<meta property="og:description"[^>]*>/, `<meta property="og:description" content="${escapeHtml(ogDescription)}" />`)
      .replace(/<meta property="og:image"[^>]*>/, `<meta property="og:image" content="${escapeHtml(ogImage)}" />`)
      .replace(/<meta property="og:url"[^>]*>/, `<meta property="og:url" content="${escapeHtml(ogUrl)}" />`)
      .replace(/<meta property="og:type"[^>]*>/, `<meta property="og:type" content="article" />`)
      .replace(/<meta name="twitter:title"[^>]*>/, `<meta name="twitter:title" content="${escapeHtml(ogTitle)} — A KidsNovel Story" />`)
      .replace(/<meta name="twitter:description"[^>]*>/, `<meta name="twitter:description" content="${escapeHtml(ogDescription)}" />`)
      .replace(/<meta name="twitter:image"[^>]*>/, `<meta name="twitter:image" content="${escapeHtml(ogImage)}" />`)
      .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(ogTitle)} — KidsNovel</title>`);

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.send(html);
    return;
  }

  // Fallback: serve minimal OG HTML with meta-refresh
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.send(`<!DOCTYPE html>
<html><head>
  <meta property="og:title" content="${escapeHtml(ogTitle)} — A KidsNovel Story" />
  <meta property="og:description" content="${escapeHtml(ogDescription)}" />
  <meta property="og:image" content="${escapeHtml(ogImage)}" />
  <meta property="og:url" content="${escapeHtml(ogUrl)}" />
  <meta http-equiv="refresh" content="0;url=${escapeHtml(ogUrl)}" />
</head><body><p>Loading...</p></body></html>`);
});

function escapeHtml(str: string): string {
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Only allow HTTPS URLs from known storage domains in OG image tags. */
function isSafeImageUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname;
    return host.endsWith('.googleapis.com') ||
           host.endsWith('.firebasestorage.app') ||
           host.endsWith('.storage.googleapis.com') ||
           host === 'kidsnovel.com';
  } catch {
    return false;
  }
}

// Service URL mapping — each path prefix routes to a service
const routes: Array<{ path: string; target: string; methods?: string[] }> = [
  { path: '/api/profile', target: process.env.AUTH_PROFILE_URL || 'http://localhost:8001' },
  { path: '/api/tokens', target: process.env.AUTH_PROFILE_URL || 'http://localhost:8001' },
  { path: '/api/referral', target: process.env.AUTH_PROFILE_URL || 'http://localhost:8001' },
  { path: '/api/characters', target: process.env.CHARACTERS_URL || 'http://localhost:8002' },
  { path: '/api/stories', target: process.env.STORY_PREVIEW_URL || 'http://localhost:8003' },
  { path: '/api/checkout', target: process.env.PAYMENTS_URL || 'http://localhost:8005' },
  { path: '/api/webhooks', target: process.env.PAYMENTS_URL || 'http://localhost:8005' },
  { path: '/api/purchases', target: process.env.PAYMENTS_URL || 'http://localhost:8005' },
  { path: '/api/tickets', target: process.env.SUPPORT_URL || 'http://localhost:8006' },
  { path: '/api/storage', target: process.env.STORAGE_URL || 'http://localhost:8007' },
  { path: '/api/admin', target: process.env.AUTH_PROFILE_URL || 'http://localhost:8001' },
];

// Proxy all routes — preserve the full original path (no stripping)
// Note: /api/stories/* including /approve is handled by 03-story-preview service
for (const route of routes) {
  app.use(route.path, createProxyMiddleware({
    target: route.target,
    changeOrigin: true,
    // Rewrite: prepend the mount path back so the target sees the full /api/xxx/... path
    pathRewrite: (_path, req) => (req as any).originalUrl || _path,
  }));
}

// Alias: /api/character-styles → /api/characters/styles
app.use('/api/character-styles', createProxyMiddleware({
  target: process.env.CHARACTERS_URL || 'http://localhost:8002',
  changeOrigin: true,
  pathRewrite: { '^/api/character-styles': '/api/characters/styles' },
}));

const port = parseInt(process.env.PORT || '8080');
app.listen(port, () => {
  console.log(`[gateway] running on port ${port}`);
});
