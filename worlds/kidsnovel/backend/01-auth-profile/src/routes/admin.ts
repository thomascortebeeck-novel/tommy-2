import { Router, Request, Response } from 'express';
import {
  query,
  queryOne,
  requireAuth,
  sendEmail,
  getCostConfig,
  updateCostConfig,
  sumSnapshots,
  refreshAllSnapshots,
  refreshStripeDay,
  getCostValue,
  ensureCostTables,
  sendSlackAlert,
} from '@kidsnovel/shared';
import { regeneratePageImage } from '../services/page-regeneration';

const router = Router();

const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '')
  .split(',')
  .map(e => e.trim())
  .filter(Boolean);

function isAdmin(req: Request): boolean {
  return ADMIN_EMAILS.includes(req.userEmail || '');
}

function logAdminAction(action: string, adminEmail: string, details: Record<string, unknown> = {}): void {
  console.log(JSON.stringify({ severity: 'INFO', type: 'admin_audit', action, adminEmail, ...details, timestamp: new Date().toISOString() }));
}

// GET /api/admin/stats — KPI dashboard data
router.get('/stats', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const range = (req.query.range as string) || '30d';
    const groupBy = (req.query.groupBy as string) || 'day';

    // Calculate date filter
    let interval = "30 days";
    if (range === '7d') interval = "7 days";
    else if (range === '30d') interval = "30 days";
    else if (range === '90d') interval = "90 days";
    else if (range === '1y') interval = "365 days";
    else if (range === 'all') interval = "10 years";

    // Determine date_trunc format
    const truncFormat = groupBy === 'week' ? 'week' : groupBy === 'month' ? 'month' : 'day';
    const dateFormat = groupBy === 'month' ? 'Mon YYYY' : groupBy === 'week' ? 'YYYY-"W"IW' : 'MM/DD';

    // Whitelist inputs so we can safely interpolate into date_trunc (which
    // doesn't accept parameters) without SQL-injection risk.
    const TRUNC_WHITELIST = { day: 'day', week: 'week', month: 'month' } as const;
    const FORMAT_WHITELIST: Record<string, string> = { day: 'MM/DD', week: 'YYYY-"W"IW', month: 'Mon YYYY' };
    const truncKey = (TRUNC_WHITELIST as any)[truncFormat] || 'day';
    const dateFmt = FORMAT_WHITELIST[truncKey];
    const INTERVAL_WHITELIST: Record<string, string> = {
      '7 days': '7 days', '30 days': '30 days', '90 days': '90 days', '365 days': '365 days', '10 years': '10 years',
    };
    const intervalSafe = INTERVAL_WHITELIST[interval] || '30 days';

    // All KPIs in ONE round-trip. Previously this endpoint fired 14 separate
    // queries (8 via Promise.all + 6 sequential), which blew past the f1-micro
    // Cloud SQL connection limit whenever any other service was also querying.
    // Now a single CTE+UNION query returns everything in ≤2 acquired connections.
    const [summaryRow] = await query(`
      SELECT
        (SELECT COUNT(*)::int FROM profiles)                                                           AS total_users,
        (SELECT COUNT(*)::int FROM characters WHERE source = 'user')                                   AS total_characters,
        (SELECT COUNT(*)::int FROM stories)                                                            AS total_stories,
        (SELECT COUNT(*)::int FROM stories WHERE story_status = 'completed')                           AS completed_stories,
        (SELECT COALESCE(SUM(tokens), 0)::int FROM purchases WHERE status = 'completed')               AS total_tokens_purchased,
        (SELECT COALESCE(SUM(amount_cents), 0)::int FROM purchases WHERE status = 'completed')         AS total_revenue_cents,
        (SELECT COUNT(DISTINCT user_id)::int FROM purchases WHERE status = 'completed')                AS paid_users,
        (SELECT COUNT(*)::int FROM story_feedback)                                                     AS feedback_total,
        (SELECT COALESCE(AVG(rating), 0)::float FROM story_feedback)                                   AS feedback_avg
    `);

    const [storiesOverTime, signupsOverTime, revenueOverTime, storiesByStatus, storiesByLanguage, topThemes, charactersByStyle] = await Promise.all([
      query(`
        SELECT to_char(date_trunc('${truncKey}', created_at), '${dateFmt}') AS period,
               COUNT(*)::int AS stories
        FROM stories
        WHERE created_at >= NOW() - INTERVAL '${intervalSafe}'
        GROUP BY date_trunc('${truncKey}', created_at)
        ORDER BY date_trunc('${truncKey}', created_at)
      `),
      query(`
        SELECT to_char(date_trunc('${truncKey}', created_at), '${dateFmt}') AS period,
               COUNT(*)::int AS signups
        FROM profiles
        WHERE created_at >= NOW() - INTERVAL '${intervalSafe}'
        GROUP BY date_trunc('${truncKey}', created_at)
        ORDER BY date_trunc('${truncKey}', created_at)
      `),
      query(`
        SELECT to_char(date_trunc('${truncKey}', created_at), '${dateFmt}') AS period,
               COALESCE(SUM(amount_cents), 0)::int AS revenue_cents,
               COUNT(*)::int AS purchases
        FROM purchases
        WHERE status = 'completed' AND created_at >= NOW() - INTERVAL '${intervalSafe}'
        GROUP BY date_trunc('${truncKey}', created_at)
        ORDER BY date_trunc('${truncKey}', created_at)
      `),
      query(`SELECT story_status AS status, COUNT(*)::int AS count FROM stories GROUP BY story_status ORDER BY count DESC`),
      query(`SELECT language, COUNT(*)::int AS count FROM stories GROUP BY language ORDER BY count DESC`),
      query(`SELECT theme, COUNT(*)::int AS count FROM stories WHERE theme IS NOT NULL GROUP BY theme ORDER BY count DESC LIMIT 10`),
      query(`
        SELECT cs.name AS style, COUNT(*)::int AS count
        FROM characters c LEFT JOIN character_styles cs ON cs.id = c.style_id
        WHERE c.source = 'user'
        GROUP BY cs.name ORDER BY count DESC
      `),
    ]);

    const users = { count: summaryRow?.total_users || 0 };
    const characters = { count: summaryRow?.total_characters || 0 };
    const stories = { count: summaryRow?.total_stories || 0 };
    const completedStories = { count: summaryRow?.completed_stories || 0 };
    const tokens = { count: summaryRow?.total_tokens_purchased || 0 };
    const revenue = { count: summaryRow?.total_revenue_cents || 0 };
    const paidUsers = { count: summaryRow?.paid_users || 0 };
    const feedback = { total: summaryRow?.feedback_total || 0, avg_score: summaryRow?.feedback_avg || 0 };

    res.json({
      // Summary
      total_users: users?.count || 0,
      total_characters: characters?.count || 0,
      total_stories: stories?.count || 0,
      completed_stories: completedStories?.count || 0,
      total_tokens_purchased: tokens?.count || 0,
      total_revenue: (revenue?.count || 0) / 100,
      avg_feedback_score: parseFloat(feedback?.avg_score || '0'),
      total_feedback: feedback?.total || 0,
      paid_users: paidUsers?.count || 0,
      conversion_rate: (users?.count || 0) > 0 ? ((paidUsers?.count || 0) / (users?.count || 1) * 100) : 0,

      // Time series
      stories_over_time: storiesOverTime,
      signups_over_time: signupsOverTime,
      revenue_over_time: revenueOverTime.map((r: any) => ({ ...r, revenue: r.revenue_cents / 100 })),

      // Breakdowns
      stories_by_status: storiesByStatus,
      stories_by_language: storiesByLanguage,
      top_themes: topThemes,
      characters_by_style: charactersByStyle,
    });
  } catch (error: any) {
    console.error('Admin stats error:', error);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/admin/users — list all users with stats
router.get('/users', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const users = await query(`
      SELECT p.user_id, p.first_name, p.last_name, p.name, p.email, p.gender, p.created_at,
             p.free_token_granted, p.marketing_consent,
             COALESCE((SELECT SUM(change) FROM tokens_ledger WHERE user_id = p.user_id), 0)::int as token_balance,
             COALESCE((SELECT COUNT(*) FROM stories WHERE user_id = p.user_id), 0)::int as story_count,
             COALESCE((SELECT COUNT(*) FROM characters WHERE user_id = p.user_id), 0)::int as character_count,
             (SELECT MAX(created_at) FROM stories WHERE user_id = p.user_id) as last_story_at,
             COALESCE((SELECT COUNT(*) FROM purchases WHERE user_id = p.user_id AND status = 'completed'), 0)::int as purchase_count,
             COALESCE((SELECT SUM(amount_cents) FROM purchases WHERE user_id = p.user_id AND status = 'completed'), 0)::int as total_spent_cents
      FROM profiles p
      ORDER BY p.created_at DESC
    `);

    res.json(users);
  } catch (error: any) {
    console.error('Admin users error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/admin/users/:id — detailed user profile with activity
router.get('/users/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const userId = req.params.id;
    const [profile, stories, characters, tickets, feedback, purchases, tokenHistory] = await Promise.all([
      queryOne('SELECT * FROM profiles WHERE user_id = $1', [userId]),
      query('SELECT id, title, story_status, language, child_age, pages_planned, cover_url, created_at FROM stories WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20', [userId]),
      query('SELECT id, name, style_id, target_age, gender, render_url, status, created_at FROM characters WHERE user_id = $1 ORDER BY created_at DESC', [userId]),
      query('SELECT id, title, status, priority, created_at FROM tickets WHERE user_id = $1 ORDER BY created_at DESC', [userId]),
      query('SELECT sf.story_id, sf.rating, sf.review, sf.created_at, s.title as story_title FROM story_feedback sf LEFT JOIN stories s ON s.id = sf.story_id WHERE sf.user_id = $1 ORDER BY sf.created_at DESC', [userId]).catch(() => []),
      query('SELECT id, amount_cents, tokens, status, created_at FROM purchases WHERE user_id = $1 ORDER BY created_at DESC', [userId]),
      query('SELECT change, reason, ref_type, created_at FROM tokens_ledger WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50', [userId]),
    ]);

    if (!profile) { res.status(404).json({ error: 'User not found' }); return; }

    const balance = await queryOne('SELECT COALESCE(SUM(change), 0)::int as balance FROM tokens_ledger WHERE user_id = $1', [userId]);

    res.json({
      profile,
      token_balance: balance?.balance || 0,
      stories,
      characters,
      tickets,
      feedback,
      purchases,
      token_history: tokenHistory,
    });
  } catch (error: any) {
    console.error('Admin user detail error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/admin/feedback — all feedback with user and story info
router.get('/feedback', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    // Auto-create table if needed
    await query(`CREATE TABLE IF NOT EXISTS public.story_feedback (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(), story_id TEXT NOT NULL, user_id TEXT NOT NULL,
      rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5), review TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE(story_id, user_id)
    )`);

    const feedback = await query(`
      SELECT sf.*, s.title as story_title, s.language, s.child_age,
             p.first_name, p.last_name, p.name as profile_name
      FROM story_feedback sf
      LEFT JOIN stories s ON s.id::text = sf.story_id
      LEFT JOIN profiles p ON p.user_id = sf.user_id
      ORDER BY sf.created_at DESC
    `);

    const stats = await queryOne(`
      SELECT COUNT(*)::int as total, COALESCE(AVG(rating), 0) as avg_rating,
             COUNT(*) FILTER (WHERE rating >= 4)::int as positive,
             COUNT(*) FILTER (WHERE rating <= 2)::int as negative
      FROM story_feedback
    `);

    res.json({ feedback, stats });
  } catch (error: any) {
    console.error('Admin feedback error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/admin/stories — all stories with user info
router.get('/stories', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const stories = await query(`
      SELECT s.id, s.title, s.story_status, s.language, s.child_age, s.theme, s.interest,
             s.pages_planned, s.cover_url, s.created_at, s.user_id,
             p.first_name, p.last_name, p.name as profile_name,
             (SELECT COUNT(*)::int FROM story_pages WHERE story_id = s.id) as page_count
      FROM stories s
      LEFT JOIN profiles p ON p.user_id = s.user_id
      ORDER BY s.created_at DESC
      LIMIT 100
    `);

    res.json(stories);
  } catch (error: any) {
    console.error('Admin stories error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/admin/characters — all characters with user info
router.get('/characters', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const characters = await query(`
      SELECT c.id, c.name, c.target_age, c.gender, c.render_url, c.source_image_url,
             c.status, c.source, c.created_at, c.user_id,
             cs.name as style_name,
             p.first_name, p.last_name, p.name as profile_name,
             (SELECT COUNT(*)::int FROM story_characters WHERE character_id = c.id) as stories_featured
      FROM characters c
      LEFT JOIN character_styles cs ON cs.id = c.style_id
      LEFT JOIN profiles p ON p.user_id = c.user_id
      WHERE c.source = 'user'
      ORDER BY c.created_at DESC
      LIMIT 100
    `);

    res.json(characters);
  } catch (error: any) {
    console.error('Admin characters error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// GET /api/admin/email/analytics — email analytics from Resend
router.get('/email/analytics', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const tag = req.query.tag as string;
    const resendKey = process.env.RESEND_API_KEY;
    if (!resendKey) {
      res.json({ emails: [], total: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0 });
      return;
    }

    // Fetch emails from Resend API, filtered by tag if provided
    const url = tag
      ? `https://api.resend.com/emails?tags[type]=${tag}`
      : 'https://api.resend.com/emails';

    const resp = await fetch(url, {
      headers: { 'Authorization': `Bearer ${resendKey}` },
    });

    if (!resp.ok) {
      const errText = await resp.text();
      console.error('[Resend] API error:', resp.status, errText);
      res.json({ emails: [], total: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0 });
      return;
    }

    const data: any = await resp.json();
    const emails = data.data || [];

    // Calculate metrics
    let delivered = 0, opened = 0, clicked = 0, bounced = 0;
    for (const email of emails) {
      const event = email.last_event || '';
      if (event === 'delivered' || event === 'opened' || event === 'clicked') delivered++;
      if (event === 'opened' || event === 'clicked') opened++;
      if (event === 'clicked') clicked++;
      if (event === 'bounced') bounced++;
    }

    res.json({
      emails: emails.slice(0, 50).map((e: any) => ({
        id: e.id,
        to: e.to,
        from: e.from,
        subject: e.subject,
        created_at: e.created_at,
        last_event: e.last_event,
      })),
      total: emails.length,
      delivered,
      opened,
      clicked,
      bounced,
    });
  } catch (error: any) {
    console.error('Email analytics error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/admin/email/broadcast — send email to users
router.post('/email/broadcast', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const { subject, body, audience } = req.body;
    if (!subject || !body) {
      res.status(400).json({ error: 'Subject and body required' });
      return;
    }

    // Get user emails based on audience
    let users: any[];
    switch (audience) {
      case 'active':
        users = await query(`SELECT email FROM profiles WHERE user_id IN (SELECT DISTINCT user_id FROM stories WHERE created_at >= NOW() - INTERVAL '30 days')`);
        break;
      case 'inactive':
        users = await query(`SELECT email FROM profiles WHERE user_id NOT IN (SELECT DISTINCT user_id FROM stories WHERE created_at >= NOW() - INTERVAL '30 days')`);
        break;
      case 'paid':
        users = await query(`SELECT email FROM profiles WHERE user_id IN (SELECT DISTINCT user_id FROM purchases WHERE status = 'completed')`);
        break;
      default:
        users = await query('SELECT email FROM profiles WHERE email IS NOT NULL');
    }

    const emails = users.map((u: any) => u.email).filter(Boolean);

    if (emails.length === 0) {
      res.json({ success: true, sent: 0 });
      return;
    }

    // Send via Resend (batch — Resend supports up to 100 recipients per call)
    const htmlBody = `
      <div style="font-family: 'Helvetica Neue', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background: #fffdf5;">
        <div style="text-align: center; margin-bottom: 24px;">
          <h1 style="font-size: 24px; color: #1a1a2e; margin: 0;">${subject}</h1>
        </div>
        <div style="font-size: 16px; color: #444; line-height: 1.6;">
          ${body}
        </div>
        <div style="text-align: center; margin: 32px 0;">
          <a href="https://kidsnovel.com/app/home" style="background: #b3d5f6; color: #1a1a2e; text-decoration: none; padding: 14px 32px; border-radius: 8px; font-weight: 600; font-size: 16px; display: inline-block;">Open KidsNovel</a>
        </div>
        <hr style="border: none; border-top: 1px solid #eee; margin: 24px 0;" />
        <p style="font-size: 12px; color: #aaa; text-align: center;">
          Novel · De Braekeleerstraat 1, 2018 Antwerpen, Belgium<br/>
          <a href="https://kidsnovel.com/privacy" style="color: #aaa;">Privacy Policy</a> · <a href="https://kidsnovel.com/terms" style="color: #aaa;">Terms</a>
        </p>
      </div>
    `;

    let sentCount = 0;
    // Send in batches of 50
    for (let i = 0; i < emails.length; i += 50) {
      const batch = emails.slice(i, i + 50);
      const result = await sendEmail({
        to: batch,
        subject,
        html: htmlBody,
        tags: [{ name: 'type', value: 'broadcast' }],
      });
      if (result.success) sentCount += batch.length;
    }

    logAdminAction('email.broadcast', req.userEmail || '', { subject, audience, sent: sentCount, total: emails.length });
    res.json({ success: true, sent: sentCount, total: emails.length });
  } catch (error: any) {
    console.error('Broadcast error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ── Email Automation CRUD ────────────────────────────────

async function ensureAutomationsTable() {
  await query(`CREATE TABLE IF NOT EXISTS public.email_automations (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    trigger_event TEXT NOT NULL,
    description TEXT,
    enabled BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  // Extend with editable template fields if not yet present
  await query(`ALTER TABLE public.email_automations ADD COLUMN IF NOT EXISTS subject TEXT`);
  await query(`ALTER TABLE public.email_automations ADD COLUMN IF NOT EXISTS body_html TEXT`);
}

// Variables available per automation type — shown in the admin editor
const TEMPLATE_VARIABLES: Record<string, string[]> = {
  welcome: ['first_name', 'email'],
  purchase: ['first_name', 'email', 'tokens', 'amount'],
  story_complete: ['first_name', 'email', 'story_title', 'story_id'],
  feedback_request: ['first_name', 'email', 'story_title'],
  app_review: ['first_name', 'email'],
};

// GET /api/admin/automations — list all automations
router.get('/automations', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureAutomationsTable();

    // Seed defaults if table is empty
    const existing = await query('SELECT COUNT(*)::int as count FROM email_automations');
    if ((existing[0] as any)?.count === 0) {
      const defaults = [
        { id: 'welcome', name: 'Welcome Email', trigger_event: 'account_creation', description: 'Sent when a new user signs up. Introduces the platform and gives 1 free token.' },
        { id: 'purchase', name: 'Purchase Confirmation', trigger_event: 'token_purchase', description: 'Sent after successful Stripe payment with token count and amount.' },
        { id: 'story_complete', name: 'Story Ready', trigger_event: 'story_generation_complete', description: 'Sent when a story finishes generating with a direct link to read.' },
        { id: 'feedback_request', name: 'Feedback Request', trigger_event: '24h_after_story', description: 'Ask for a review after reading a story.' },
        { id: 'app_review', name: 'App Store Review', trigger_event: 'after_3rd_story', description: 'Request to rate us on Google Play / App Store.' },
      ];
      for (const d of defaults) {
        await query('INSERT INTO email_automations (id, name, trigger_event, description, enabled) VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING',
          [d.id, d.name, d.trigger_event, d.description, ['welcome', 'purchase', 'story_complete'].includes(d.id)]);
      }
    }

    const automations = await query('SELECT * FROM email_automations ORDER BY created_at');
    res.json(automations);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/admin/automations/:id — toggle enabled, update name/description
router.patch('/automations/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const { enabled, name, description, trigger_event } = req.body;
    const auto = await queryOne(
      `UPDATE email_automations SET
        enabled = COALESCE($1, enabled), name = COALESCE($2, name),
        description = COALESCE($3, description), trigger_event = COALESCE($4, trigger_event),
        updated_at = NOW()
       WHERE id = $5 RETURNING *`,
      [enabled, name, description, trigger_event, req.params.id]
    );
    if (!auto) { res.status(404).json({ error: 'Automation not found' }); return; }
    res.json(auto);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/admin/automations — create new automation
router.post('/automations', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureAutomationsTable();
    const { id, name, trigger_event, description } = req.body;
    if (!id || !name || !trigger_event) { res.status(400).json({ error: 'id, name, trigger_event required' }); return; }
    const auto = await queryOne(
      'INSERT INTO email_automations (id, name, trigger_event, description, enabled) VALUES ($1, $2, $3, $4, false) RETURNING *',
      [id, name, trigger_event, description]
    );
    res.json(auto);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/admin/automations/:id — delete automation
router.delete('/automations/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await query('DELETE FROM email_automations WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/admin/automations/:id/template — get editable subject + body + available variables
router.get('/automations/:id/template', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureAutomationsTable();
    const auto = await queryOne('SELECT id, name, subject, body_html FROM email_automations WHERE id = $1', [req.params.id]);
    if (!auto) { res.status(404).json({ error: 'Automation not found' }); return; }

    // Load defaults from the built-in templates so admins always see a starting point
    const defaults: Record<string, { subject: string; body: string }> = {
      welcome: {
        subject: "{first_name}, welcome to KidsNovel — let's create something magical! ✨",
        body: `<h2>Welcome to the family! 🎉</h2>
<p>Hi {first_name},</p>
<p>We're thrilled you've joined KidsNovel! You've just unlocked a world where your family becomes the star of beautifully illustrated storybooks. 📖✨</p>
<p>Here's how it works — it's as easy as 1-2-3:</p>
<ul>
  <li>📸 <strong>Upload a photo</strong> — we'll turn it into an illustrated character</li>
  <li>🎨 <strong>Pick a style</strong> — 2D Storybook, 3D Cartoon, Watercolor, or Anime</li>
  <li>📖 <strong>Create a story</strong> — choose a theme and watch the magic happen</li>
</ul>
<p>You've received <strong>1 free token</strong> to get started. Go create your first character!</p>`,
      },
      purchase: {
        subject: "{first_name}, you've got {tokens} new tokens!",
        body: `<h2>Tokens added! 🎉</h2>
<p>Hi {first_name},</p>
<p>Your purchase of <strong>{tokens} tokens</strong> for <strong>{amount}</strong> is confirmed.</p>
<p>Each token creates one illustrated story page — time to create something amazing!</p>`,
      },
      story_complete: {
        subject: `{first_name}, "{story_title}" is ready to read! 📖✨`,
        body: `<h2>Your story is ready! 📖</h2>
<p>Hi {first_name},</p>
<p>Exciting news — <strong>"{story_title}"</strong> has been brought to life with beautiful illustrations!</p>
<p>Grab your little one, get cozy, and enjoy the story together.</p>`,
      },
    };

    const automationId = String(req.params.id);
    const def = defaults[automationId] || { subject: '', body: '' };
    res.json({
      id: auto.id,
      name: auto.name,
      subject: auto.subject || def.subject,
      body_html: auto.body_html || def.body,
      default_subject: def.subject,
      default_body_html: def.body,
      variables: TEMPLATE_VARIABLES[automationId] || ['first_name', 'email'],
      is_custom: !!(auto.subject || auto.body_html),
    });
  } catch (error: any) {
    console.error('Template fetch error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// PUT /api/admin/automations/:id/template — save custom subject + body
router.put('/automations/:id/template', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const { subject, body_html } = req.body;
    const auto = await queryOne(
      `UPDATE email_automations SET subject = $1, body_html = $2, updated_at = NOW() WHERE id = $3 RETURNING *`,
      [subject || null, body_html || null, req.params.id]
    );
    if (!auto) { res.status(404).json({ error: 'Automation not found' }); return; }
    res.json(auto);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ── Audience Segmentation ──────────────────────────────

// POST /api/admin/audience/preview — preview audience segment count + emails
router.post('/audience/preview', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const { filters } = req.body;
    const { where, params } = buildAudienceQuery(filters);

    const users = await query(`
      SELECT p.user_id, p.first_name, p.last_name, p.email, p.created_at
      FROM profiles p ${where}
      ORDER BY p.created_at DESC
    `, params);

    res.json({ count: users.length, users: users.slice(0, 20) });
  } catch (error: any) {
    console.error('Audience preview error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/admin/email/campaign — send batch email to audience segment
router.post('/email/campaign', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const { subject, body, filters } = req.body;
    if (!subject || !body) { res.status(400).json({ error: 'Subject and body required' }); return; }

    const { where, params } = buildAudienceQuery(filters);
    const users = await query(`SELECT p.email FROM profiles p ${where}`, params);
    const emails = users.map((u: any) => u.email).filter(Boolean);

    if (emails.length === 0) { res.json({ success: true, sent: 0 }); return; }

    const htmlBody = `
      <div style="font-family: 'Helvetica Neue', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px 24px; background: #fffdf5;">
        <div style="text-align: center; padding: 0 0 16px;"><img src="https://kidsnovel.com/assets/Kidsnovel_C_RGB-DdCJWLjr.png" alt="KidsNovel" style="height: 40px;" /></div>
        <div style="font-size: 16px; color: #444; line-height: 1.6;">${body}</div>
        <div style="text-align: center; margin: 28px 0;"><a href="https://kidsnovel.com/app/home" style="background: #b3d5f6; color: #1a1a2e; text-decoration: none; padding: 14px 36px; border-radius: 24px; font-weight: 600; font-size: 16px; display: inline-block;">Open KidsNovel</a></div>
        <hr style="border: none; border-top: 1px solid #f0ead6; margin: 24px 0;" />
        <p style="font-size: 12px; color: #aaa; text-align: center;">Made with ❤️ by the KidsNovel team<br/>Novel · De Braekeleerstraat 1, 2018 Antwerpen, Belgium<br/><a href="https://kidsnovel.com/privacy" style="color: #b3d5f6;">Privacy Policy</a> · <a href="https://kidsnovel.com/terms" style="color: #b3d5f6;">Terms</a></p>
      </div>
    `;

    let sentCount = 0;
    for (let i = 0; i < emails.length; i += 50) {
      const batch = emails.slice(i, i + 50);
      const result = await sendEmail({
        to: batch, subject, html: htmlBody,
        tags: [{ name: 'type', value: 'campaign' }],
      });
      if (result.success) sentCount += batch.length;
    }

    logAdminAction('email.campaign', req.userEmail || '', { subject, sent: sentCount, total: emails.length });
    res.json({ success: true, sent: sentCount, total: emails.length });
  } catch (error: any) {
    console.error('Campaign error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

function buildAudienceQuery(filters: any): { where: string; params: any[] } {
  const conditions: string[] = [];
  const params: any[] = [];
  let paramIdx = 1;

  if (!filters) return { where: '', params: [] };

  if (filters.created_after) {
    conditions.push(`p.created_at >= $${paramIdx++}`);
    params.push(filters.created_after);
  }
  if (filters.created_before) {
    conditions.push(`p.created_at <= $${paramIdx++}`);
    params.push(filters.created_before);
  }
  if (filters.min_stories !== undefined && filters.min_stories > 0) {
    conditions.push(`(SELECT COUNT(*) FROM stories WHERE user_id = p.user_id) >= $${paramIdx++}`);
    params.push(filters.min_stories);
  }
  if (filters.max_stories !== undefined) {
    conditions.push(`(SELECT COUNT(*) FROM stories WHERE user_id = p.user_id) <= $${paramIdx++}`);
    params.push(filters.max_stories);
  }
  if (filters.has_purchased === true) {
    conditions.push(`(SELECT COUNT(*) FROM purchases WHERE user_id = p.user_id AND status = 'completed') > 0`);
  }
  if (filters.has_purchased === false) {
    conditions.push(`(SELECT COUNT(*) FROM purchases WHERE user_id = p.user_id AND status = 'completed') = 0`);
  }
  if (filters.min_tokens !== undefined) {
    conditions.push(`COALESCE((SELECT SUM(change) FROM tokens_ledger WHERE user_id = p.user_id), 0) >= $${paramIdx++}`);
    params.push(filters.min_tokens);
  }
  if (filters.inactive_days) {
    const days = parseInt(filters.inactive_days, 10);
    if (!isNaN(days) && days > 0) {
      conditions.push(`(SELECT MAX(created_at) FROM stories WHERE user_id = p.user_id) < NOW() - ($${paramIdx++} * INTERVAL '1 day')`);
      params.push(days);
    }
  }
  if (filters.active_days) {
    const days = parseInt(filters.active_days, 10);
    if (!isNaN(days) && days > 0) {
      conditions.push(`(SELECT MAX(created_at) FROM stories WHERE user_id = p.user_id) >= NOW() - ($${paramIdx++} * INTERVAL '1 day')`);
      params.push(days);
    }
  }
  if (filters.marketing_consent === true) {
    conditions.push(`p.marketing_consent = true`);
  }

  const where = conditions.length > 0 ? `WHERE p.email IS NOT NULL AND ${conditions.join(' AND ')}` : 'WHERE p.email IS NOT NULL';
  return { where, params };
}

// ── Blog CRUD ──────────────────────────────────────────

// Auto-create blog_posts table
async function ensureBlogTable() {
  await query(`CREATE TABLE IF NOT EXISTS public.blog_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    description TEXT,
    content TEXT NOT NULL,
    author TEXT DEFAULT 'KidsNovel Team',
    published BOOLEAN DEFAULT false,
    published_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
}

// GET /api/admin/blog — list all blog posts (admin)
router.get('/blog', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureBlogTable();
    const posts = await query('SELECT * FROM blog_posts ORDER BY created_at DESC');
    res.json(posts);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// POST /api/admin/blog — create blog post
router.post('/blog', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureBlogTable();
    const { slug, title, description, content, author } = req.body;
    if (!slug || !title || !content) {
      res.status(400).json({ error: 'slug, title, and content are required' });
      return;
    }
    const post = await queryOne(
      `INSERT INTO blog_posts (slug, title, description, content, author) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [slug, title, description, content, author || 'KidsNovel Team']
    );
    res.json(post);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// PATCH /api/admin/blog/:id — update blog post
router.patch('/blog/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const { title, description, content, slug, published, author } = req.body;
    const post = await queryOne(
      `UPDATE blog_posts SET
        title = COALESCE($1, title), description = COALESCE($2, description),
        content = COALESCE($3, content), slug = COALESCE($4, slug),
        published = COALESCE($5, published), author = COALESCE($6, author),
        published_at = CASE WHEN $5 = true AND published_at IS NULL THEN NOW() ELSE published_at END,
        updated_at = NOW()
       WHERE id = $7 RETURNING *`,
      [title, description, content, slug, published, author, req.params.id]
    );
    if (!post) { res.status(404).json({ error: 'Post not found' }); return; }
    res.json(post);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// DELETE /api/admin/blog/:id — delete blog post
router.delete('/blog/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await query('DELETE FROM blog_posts WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ── Public Blog API ──────────────────────────────────────

// GET /api/admin/blog/public — list published posts (no auth needed)
router.get('/blog/public', async (_req: Request, res: Response) => {
  try {
    await ensureBlogTable();
    const posts = await query(
      'SELECT slug, title, description, author, published_at, created_at FROM blog_posts WHERE published = true ORDER BY published_at DESC'
    );
    res.json(posts);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// GET /api/admin/blog/public/:slug — get single published post (no auth)
router.get('/blog/public/:slug', async (req: Request, res: Response) => {
  try {
    await ensureBlogTable();
    const post = await queryOne(
      'SELECT * FROM blog_posts WHERE slug = $1 AND published = true',
      [req.params.slug]
    );
    if (!post) { res.status(404).json({ error: 'Post not found' }); return; }
    res.json(post);
  } catch (error: any) {
    res.status(500).json({ error: error.message });
  }
});

// ── Voucher System ──────────────────────────────────────

async function ensureVoucherTable() {
  await query(`CREATE TABLE IF NOT EXISTS public.vouchers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    tokens INTEGER NOT NULL,
    max_uses INTEGER DEFAULT 1,
    times_used INTEGER DEFAULT 0,
    expires_at TIMESTAMPTZ,
    created_by TEXT,
    is_active BOOLEAN DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await query(`CREATE TABLE IF NOT EXISTS public.voucher_redemptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    voucher_id UUID NOT NULL,
    user_id TEXT NOT NULL,
    tokens_granted INTEGER NOT NULL,
    redeemed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE(voucher_id, user_id)
  )`);
}

// GET /api/admin/vouchers — list all vouchers with usage stats
router.get('/vouchers', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureVoucherTable();
    const vouchers = await query(`
      SELECT v.*,
        (SELECT COUNT(*)::int FROM voucher_redemptions WHERE voucher_id = v.id) as redemptions
      FROM vouchers v ORDER BY v.created_at DESC
    `);
    res.json(vouchers);
  } catch (error: any) { res.status(500).json({ error: error.message }); }
});

// POST /api/admin/vouchers — create voucher(s)
router.post('/vouchers', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureVoucherTable();

    const { code, tokens, max_uses, expires_at, count } = req.body;
    if (!tokens || tokens < 1) { res.status(400).json({ error: 'tokens must be >= 1' }); return; }

    const created: any[] = [];

    if (count && count > 1) {
      // Generate multiple unique codes
      for (let i = 0; i < Math.min(count, 100); i++) {
        const uniqueCode = `${code || 'KIDS'}-${Math.random().toString(36).substring(2, 8).toUpperCase()}`;
        const v = await queryOne(
          'INSERT INTO vouchers (code, tokens, max_uses, expires_at, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING *',
          [uniqueCode, tokens, max_uses || 1, expires_at || null, req.userEmail]
        );
        if (v) created.push(v);
      }
    } else {
      if (!code) { res.status(400).json({ error: 'code is required' }); return; }
      const v = await queryOne(
        'INSERT INTO vouchers (code, tokens, max_uses, expires_at, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING *',
        [code.toUpperCase(), tokens, max_uses || 1, expires_at || null, req.userEmail]
      );
      if (v) created.push(v);
    }

    res.json({ created: created.length, vouchers: created });
  } catch (error: any) { res.status(500).json({ error: error.message }); }
});

// PATCH /api/admin/vouchers/:id — update voucher
router.patch('/vouchers/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const { is_active, expires_at, max_uses } = req.body;
    const v = await queryOne(
      `UPDATE vouchers SET is_active = COALESCE($1, is_active), expires_at = COALESCE($2, expires_at), max_uses = COALESCE($3, max_uses), updated_at = NOW() WHERE id = $4 RETURNING *`,
      [is_active, expires_at, max_uses, req.params.id]
    );
    if (!v) { res.status(404).json({ error: 'Voucher not found' }); return; }
    res.json(v);
  } catch (error: any) { res.status(500).json({ error: error.message }); }
});

// DELETE /api/admin/vouchers/:id — delete voucher
router.delete('/vouchers/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await query('DELETE FROM voucher_redemptions WHERE voucher_id = $1', [req.params.id]);
    await query('DELETE FROM vouchers WHERE id = $1', [req.params.id]);
    res.json({ success: true });
  } catch (error: any) { res.status(500).json({ error: error.message }); }
});

// POST /api/admin/vouchers/redeem — redeem a voucher (called by users, not admin-only)
router.post('/vouchers/redeem', requireAuth, async (req: Request, res: Response) => {
  try {
    const { code } = req.body;
    const userId = req.userId!;
    if (!code) { res.status(400).json({ error: 'Voucher code is required' }); return; }
    await ensureVoucherTable();

    const voucher = await queryOne(
      'SELECT * FROM vouchers WHERE code = $1 AND is_active = true',
      [code.toUpperCase().trim()]
    );

    if (!voucher) { res.status(404).json({ error: 'Invalid voucher code' }); return; }
    if (voucher.expires_at && new Date(voucher.expires_at) < new Date()) {
      res.status(400).json({ error: 'This voucher has expired' }); return;
    }
    if (voucher.times_used >= voucher.max_uses) {
      res.status(400).json({ error: 'This voucher has been fully redeemed' }); return;
    }

    // Check if user already redeemed this voucher
    const existing = await queryOne(
      'SELECT id FROM voucher_redemptions WHERE voucher_id = $1 AND user_id = $2',
      [voucher.id, userId]
    );
    if (existing) { res.status(400).json({ error: "You've already used this voucher" }); return; }

    // Grant tokens
    const balance = await queryOne('SELECT COALESCE(SUM(change), 0)::int as bal FROM tokens_ledger WHERE user_id = $1', [userId]);
    await query(
      'INSERT INTO tokens_ledger (user_id, change, reason, balance_after, ref_type) VALUES ($1, $2, $3, $4, $5)',
      [userId, voucher.tokens, `Voucher: ${voucher.code}`, (balance?.bal || 0) + voucher.tokens, 'voucher']
    );

    // Record redemption
    await query(
      'INSERT INTO voucher_redemptions (voucher_id, user_id, tokens_granted) VALUES ($1, $2, $3)',
      [voucher.id, userId, voucher.tokens]
    );
    await query('UPDATE vouchers SET times_used = times_used + 1 WHERE id = $1', [voucher.id]);

    res.json({ success: true, tokens: voucher.tokens, message: `${voucher.tokens} tokens added to your account!` });
  } catch (error: any) {
    console.error('Voucher redeem error:', error);
    sendSlackAlert({
      severity: 'warning',
      title: 'Voucher redemption failed',
      fields: {
        'User ID': req.userId || 'unknown',
        'Voucher code': req.body?.code || 'unknown',
        Error: error?.message || String(error),
        Note: 'User tried to redeem a voucher and got a 500. Check logs and consider manually granting tokens if legitimate.',
      },
    }).catch(() => {});
    res.status(500).json({ error: error.message });
  }
});

// =============================================================================
// Cost tracking routes — see backend/shared/src/services/cost-tracking.ts
// =============================================================================

// Helpers for MTD queries
function mtdRange(): { from: string; to: string; daysElapsed: number; daysInMonth: number } {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const from = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  const to = now.toISOString().slice(0, 10);
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const daysElapsed = now.getUTCDate();
  return { from, to, daysElapsed, daysInMonth };
}

/**
 * GET /api/admin/costs/overview
 *
 * Returns the headline cost dashboard for the current month. Combines:
 *   - Fixed infra costs (prorated to days elapsed in the month)
 *   - Stripe fees MTD (from snapshots) + projected EoM
 *   - OpenRouter cumulative spend MTD (from snapshots) + projected EoM
 *   - Variable cost estimates from DB counts (stories × unit price, etc.)
 *     used when the API snapshot isn't available yet
 *   - Stripe revenue MTD (from snapshots) for margin calculation
 */
router.get('/costs/overview', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureCostTables();

    const { from, to, daysElapsed, daysInMonth } = mtdRange();
    const monthFraction = daysElapsed / daysInMonth;

    // Fetch all unit prices in one query
    const configRows = await getCostConfig();
    const cfg: Record<string, number> = {};
    for (const r of configRows) cfg[r.key] = Number(r.value_eur);

    // Fixed costs — prorate to days elapsed
    const fixedKeys = Object.keys(cfg).filter(k => k.startsWith('fixed.'));
    const fixedMonthly = fixedKeys.reduce((sum, k) => sum + cfg[k], 0);
    const fixedMtd = fixedMonthly * monthFraction;

    // Stripe MTD + projection
    const stripeFeesMtd = await sumSnapshots('stripe', 'fees_eur', from, to);
    const stripeRevenueMtd = await sumSnapshots('stripe', 'revenue_eur', from, to);
    const stripeFeesEom = monthFraction > 0 ? stripeFeesMtd / monthFraction : 0;
    const stripeRevenueEom = monthFraction > 0 ? stripeRevenueMtd / monthFraction : 0;

    // OpenRouter MTD: cumulative_spend_eur is cumulative, not daily. Compute the
    // delta between the first and last snapshot in the month — that's the spend.
    const orRows = await query<{ snapshot_date: string; value_num: string }>(
      `SELECT snapshot_date, value_num
       FROM cost_snapshots
       WHERE provider='openrouter' AND metric='cumulative_spend_eur'
         AND snapshot_date BETWEEN $1 AND $2
       ORDER BY snapshot_date`,
      [from, to]
    );
    let openRouterMtd = 0;
    if (orRows.length >= 2) {
      openRouterMtd = Number(orRows[orRows.length - 1].value_num) - Number(orRows[0].value_num);
    }
    // Fallback: estimate from DB if we don't have snapshots yet
    const storiesThisMonth = await queryOne<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM stories WHERE story_status='completed' AND created_at >= $1`,
      [from]
    );
    const charactersThisMonth = await queryOne<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM characters WHERE source='user' AND created_at >= $1`,
      [from]
    );
    const estimatedAiMtd =
      (storiesThisMonth?.count || 0) * (cfg['ai.cost_per_story'] || 0.15) +
      (charactersThisMonth?.count || 0) * (cfg['ai.cost_per_character'] || 0.003);
    // Prefer snapshot delta, fall back to estimate
    const aiMtd = openRouterMtd > 0 ? openRouterMtd : estimatedAiMtd;
    const aiEom = monthFraction > 0 ? aiMtd / monthFraction : 0;

    const totalMtd = fixedMtd + stripeFeesMtd + aiMtd;
    const totalEom = fixedMonthly + stripeFeesEom + aiEom;
    const marginMtd = stripeRevenueMtd > 0 ? ((stripeRevenueMtd - totalMtd) / stripeRevenueMtd) * 100 : 0;
    const marginEom = stripeRevenueEom > 0 ? ((stripeRevenueEom - totalEom) / stripeRevenueEom) * 100 : 0;

    res.json({
      month: from.slice(0, 7),
      daysElapsed,
      daysInMonth,
      costs: {
        fixed: { mtd: round(fixedMtd), eom: round(fixedMonthly), monthly: round(fixedMonthly) },
        stripe_fees: { mtd: round(stripeFeesMtd), eom: round(stripeFeesEom) },
        ai: {
          mtd: round(aiMtd),
          eom: round(aiEom),
          source: openRouterMtd > 0 ? 'openrouter_api' : 'db_estimate',
          stories_this_month: storiesThisMonth?.count || 0,
          characters_this_month: charactersThisMonth?.count || 0,
        },
        total: { mtd: round(totalMtd), eom: round(totalEom) },
      },
      revenue: {
        stripe: { mtd: round(stripeRevenueMtd), eom: round(stripeRevenueEom) },
      },
      margin: { mtd_pct: round(marginMtd), eom_pct: round(marginEom) },
    });
  } catch (error: any) {
    console.error('Admin costs overview error:', error);
    res.status(500).json({ error: error.message });
  }
});

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/** GET /api/admin/costs/config — all unit prices */
router.get('/costs/config', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    res.json(await getCostConfig());
  } catch (error: any) {
    console.error('Admin costs config error:', error);
    res.status(500).json({ error: error.message });
  }
});

/** PUT /api/admin/costs/config/:key — update a single unit price */
router.put('/costs/config/:key', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const key = String(req.params.key);
    const value = Number(req.body?.value_eur);
    if (!Number.isFinite(value) || value < 0) {
      res.status(400).json({ error: 'value_eur must be a non-negative number' });
      return;
    }
    await updateCostConfig(key, value, req.userEmail || 'admin');
    logAdminAction('costs.config.update', req.userEmail || '', { key, value_eur: value });
    res.json({ success: true, key, value_eur: value });
  } catch (error: any) {
    console.error('Admin costs config update error:', error);
    res.status(500).json({ error: error.message });
  }
});

/** GET /api/admin/costs/stripe/transactions?days=30 — daily Stripe fees breakdown */
router.get('/costs/stripe/transactions', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);
    const rows = await query(`
      SELECT snapshot_date,
             MAX(CASE WHEN metric='fees_eur'    THEN value_num ELSE 0 END)::float AS fees,
             MAX(CASE WHEN metric='revenue_eur' THEN value_num ELSE 0 END)::float AS revenue
      FROM cost_snapshots
      WHERE provider='stripe' AND snapshot_date >= CURRENT_DATE - $1::int
      GROUP BY snapshot_date
      ORDER BY snapshot_date
    `, [days]);
    res.json(rows);
  } catch (error: any) {
    console.error('Admin costs stripe error:', error);
    res.status(500).json({ error: error.message });
  }
});

/** GET /api/admin/costs/ai/by-model — estimated AI spend by model from DB counts */
router.get('/costs/ai/by-model', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const { from } = mtdRange();
    const [stories, pages, chars, costPerStory, costPerChar] = await Promise.all([
      queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM stories WHERE story_status=\'completed\' AND created_at >= $1', [from]),
      queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM story_pages WHERE created_at >= $1', [from]),
      queryOne<{ count: number }>('SELECT COUNT(*)::int AS count FROM characters WHERE source=\'user\' AND created_at >= $1', [from]),
      getCostValue('ai.cost_per_story'),
      getCostValue('ai.cost_per_character'),
    ]);
    res.json({
      period: { from, to: new Date().toISOString().slice(0, 10) },
      breakdown: [
        { model: 'Claude Sonnet 4 (stories)',      count: stories?.count || 0, unit_price: costPerStory, subtotal: round((stories?.count || 0) * costPerStory) },
        { model: 'Gemini 2.5 Flash Image (chars)', count: chars?.count || 0,   unit_price: costPerChar,  subtotal: round((chars?.count || 0) * costPerChar) },
      ],
      total_pages_this_month: pages?.count || 0,
    });
  } catch (error: any) {
    console.error('Admin costs ai error:', error);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/admin/costs/refresh
 *
 * Trigger a refresh of cost snapshots for a given date (defaults to yesterday).
 *
 * Two auth modes:
 *   1. Admin user via Firebase (for the manual "refresh" button in the UI)
 *   2. Cron via X-Cron-Secret header matching COST_REFRESH_SECRET env (for
 *      Cloud Scheduler). Bypass requireAuth so the scheduler doesn't need an
 *      Identity token flow.
 */
router.post('/costs/refresh', async (req: Request, res: Response, next) => {
  const cronSecret = process.env.COST_REFRESH_SECRET;
  const providedSecret = req.header('X-Cron-Secret');
  if (cronSecret && providedSecret === cronSecret) {
    return doRefresh(req, res);
  }
  // Otherwise fall through to the admin-authenticated path
  return requireAuth(req, res, () => {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    doRefresh(req, res);
  });
});

async function doRefresh(req: Request, res: Response): Promise<void> {
  try {
    // Default to yesterday UTC (full day of data available)
    let date = String(req.query?.date || req.body?.date || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const y = new Date(Date.now() - 86400_000);
      date = y.toISOString().slice(0, 10);
    }
    const result = await refreshAllSnapshots(date);
    console.log('[cost-refresh]', JSON.stringify(result));
    // If any provider failed, surface it to Slack so the daily cron doesn't
    // silently rot. Individual provider failures are non-fatal to the refresh
    // itself — refreshAllSnapshots catches them and returns an errors array.
    if (result.errors.length > 0) {
      sendSlackAlert({
        severity: 'warning',
        title: 'Daily cost refresh had errors',
        fields: {
          Date: result.date,
          Errors: result.errors.join(' | '),
          Note: 'Some providers failed to refresh. Cost dashboard will fall back to DB estimates for missing data.',
        },
      }).catch(() => {});
    }
    res.json(result);
  } catch (error: any) {
    console.error('Admin costs refresh error:', error);
    sendSlackAlert({
      severity: 'critical',
      title: 'Daily cost refresh crashed',
      fields: {
        Error: error?.message || String(error),
        Note: 'The refresh pipeline itself threw — not a provider-level failure. Check Cloud Run logs.',
      },
      actionUrl: 'https://console.cloud.google.com/run/detail/europe-west1/kidsnovel-01-auth-profile/logs?project=kidsnovel-6080e',
      actionLabel: 'Open logs',
    }).catch(() => {});
    res.status(500).json({ error: error.message });
  }
}

/**
 * POST /api/admin/costs/backfill-stripe?days=30
 *
 * Iterates day-by-day over the last N days and writes cost_snapshots for
 * each. Safe to run multiple times — individual days are upserted.
 * Admin-gated (no cron secret path) because it's a one-off maintenance op.
 */
router.post('/costs/backfill-stripe', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const days = Math.min(Math.max(Number(req.query.days) || 30, 1), 365);

    const results: Array<{ date: string; fees: number; revenue: number; count: number; error?: string }> = [];
    for (let i = 1; i <= days; i++) {
      const d = new Date(Date.now() - i * 86400_000);
      const date = d.toISOString().slice(0, 10);
      try {
        const r = await refreshStripeDay(date);
        results.push({ date, ...r });
      } catch (err: any) {
        results.push({ date, fees: 0, revenue: 0, count: 0, error: err?.message || String(err) });
      }
    }

    const totals = results.reduce(
      (acc, r) => ({ fees: acc.fees + r.fees, revenue: acc.revenue + r.revenue, count: acc.count + r.count }),
      { fees: 0, revenue: 0, count: 0 }
    );
    res.json({ days, totals, days_with_activity: results.filter(r => r.count > 0).length, results });
  } catch (error: any) {
    console.error('Admin costs backfill error:', error);
    res.status(500).json({ error: error.message });
  }
});

// =============================================================================
// Monitoring runs — stores + retrieves Playwright smoke test results
// =============================================================================

async function ensureMonitoringTable() {
  await query(`CREATE TABLE IF NOT EXISTS public.monitoring_runs (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    environment  TEXT NOT NULL,
    triggered_by TEXT NOT NULL DEFAULT 'cron',
    status       TEXT NOT NULL,
    tests        JSONB NOT NULL DEFAULT '[]',
    passed       INTEGER NOT NULL DEFAULT 0,
    failed       INTEGER NOT NULL DEFAULT 0,
    duration_ms  INTEGER,
    run_at       TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
}

/**
 * POST /api/admin/monitoring/runs
 *
 * Called by GitHub Actions after each Playwright run. Authenticated via
 * X-Monitoring-Secret header (MONITORING_API_SECRET env var). Stores the
 * results and fires a Slack alert on failure.
 */
router.post('/monitoring/runs', async (req: Request, res: Response) => {
  const secret = process.env.MONITORING_API_SECRET;
  const provided = req.header('X-Monitoring-Secret');
  if (!secret || provided !== secret) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  try {
    await ensureMonitoringTable();
    const { environment, triggered_by, status, tests, passed, failed, duration_ms } = req.body;

    if (!environment || !status || !Array.isArray(tests)) {
      res.status(400).json({ error: 'environment, status, and tests[] are required' });
      return;
    }

    const run = await queryOne(
      `INSERT INTO monitoring_runs (environment, triggered_by, status, tests, passed, failed, duration_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [environment, triggered_by || 'cron', status, JSON.stringify(tests), passed || 0, failed || 0, duration_ms || null]
    );

    // Alert on failure
    if (status === 'fail' || status === 'partial') {
      const failedTests = tests.filter((t: any) => !t.passed);
      await sendSlackAlert({
        severity: status === 'fail' ? 'critical' : 'warning',
        title: `Playwright monitor ${status === 'fail' ? 'FAILED' : 'partial fail'} — ${environment}`,
        fields: {
          Environment: environment,
          'Passed / Total': `${passed} / ${(passed || 0) + (failed || 0)}`,
          'Failed tests': failedTests.map((t: any) => t.name).join(', ') || 'unknown',
          'Duration': duration_ms ? `${(duration_ms / 1000).toFixed(1)}s` : '—',
          'Triggered by': triggered_by || 'cron',
        },
        actionUrl: 'https://github.com/thomascortebeeck-kidsnovel/kidsnovel-232100a0/actions',
        actionLabel: 'View run',
      }).catch(() => {});
    }

    res.json({ ok: true, id: run?.id });
  } catch (error: any) {
    console.error('Monitoring run store error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/admin/monitoring/results
 *
 * Returns the last 50 monitoring runs (both environments). Admin-gated.
 */
router.get('/monitoring/results', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    await ensureMonitoringTable();

    const limit = Math.min(Number(req.query.limit) || 50, 200);
    const env = req.query.env as string | undefined;

    const rows = await query(
      `SELECT * FROM monitoring_runs ${env ? 'WHERE environment = $2' : ''} ORDER BY run_at DESC LIMIT $1`,
      env ? [limit, env] : [limit]
    );

    res.json(rows);
  } catch (error: any) {
    console.error('Monitoring results error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/admin/monitoring/trigger
 *
 * Triggers the GitHub Actions playwright-monitor workflow via workflow_dispatch.
 * Admin-gated. Requires GITHUB_MONITORING_TOKEN env var (PAT with actions:write).
 */
router.post('/monitoring/trigger', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const ghToken = process.env.GITHUB_MONITORING_TOKEN;
    if (!ghToken) {
      res.status(503).json({ error: 'GITHUB_MONITORING_TOKEN not configured' });
      return;
    }

    const resp = await fetch(
      'https://api.github.com/repos/thomascortebeeck-kidsnovel/kidsnovel-232100a0/actions/workflows/playwright-monitor.yml/dispatches',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${ghToken}`,
          Accept: 'application/vnd.github+json',
          'X-GitHub-Api-Version': '2022-11-28',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ref: 'main', inputs: { triggered_by: req.userEmail || 'admin' } }),
      }
    );

    if (!resp.ok) {
      const text = await resp.text();
      console.error('[monitoring/trigger] GitHub API error:', resp.status, text);
      res.status(502).json({ error: `GitHub API returned ${resp.status}` });
      return;
    }

    console.log(`[monitoring/trigger] workflow dispatched by ${req.userEmail}`);
    res.json({ ok: true, message: 'Workflow dispatched — check GitHub Actions in ~30s' });
  } catch (error: any) {
    console.error('Monitoring trigger error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

/**
 * GET /api/admin/monitoring/stuck-stories
 *
 * Returns stories stuck in generation states for >10 minutes.
 * Used by the Monitoring tab and by the daily cron check.
 */
router.get('/monitoring/stuck-stories', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

    const stuck = await query(`
      SELECT id, user_id, title, story_status, updated_at,
             EXTRACT(EPOCH FROM (now() - updated_at))::int AS stuck_seconds
      FROM stories
      WHERE story_status IN ('content_generating', 'characters_generating', 'cover_generating', 'pages_generating', 'approved')
        AND updated_at < now() - INTERVAL '10 minutes'
      ORDER BY updated_at ASC
    `);

    res.json({ stuck_count: stuck.length, stories: stuck });
  } catch (error: any) {
    console.error('Stuck stories error:', error.message);
    res.status(500).json({ error: error.message });
  }
});

/**
 * POST /api/admin/monitoring/cron-check
 *
 * Daily health check: fires Slack alerts for stuck stories and batch failures.
 * Called by Cloud Scheduler (or GitHub Actions) via X-Cron-Secret.
 */
router.post('/monitoring/cron-check', async (req: Request, res: Response, next) => {
  const cronSecret = process.env.COST_REFRESH_SECRET;
  const provided = req.header('X-Cron-Secret');
  const monSecret = process.env.MONITORING_API_SECRET;
  const monProvided = req.header('X-Monitoring-Secret');

  if (
    !(cronSecret && provided === cronSecret) &&
    !(monSecret && monProvided === monSecret)
  ) {
    return requireAuth(req, res, () => {
      if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
      doCronCheck(req, res);
    });
  }
  return doCronCheck(req, res);
});

async function doCronCheck(_req: Request, res: Response): Promise<void> {
  const results: Record<string, any> = {};
  try {
    // Check 1: stuck stories
    const stuck = await query(`
      SELECT id, story_status, EXTRACT(EPOCH FROM (now() - updated_at))::int AS stuck_seconds
      FROM stories
      WHERE story_status IN ('content_generating', 'characters_generating', 'cover_generating', 'pages_generating', 'approved')
        AND updated_at < now() - INTERVAL '10 minutes'
    `);
    results.stuck_stories = stuck.length;

    if (stuck.length > 0) {
      await sendSlackAlert({
        severity: 'critical',
        title: `${stuck.length} stor${stuck.length === 1 ? 'y' : 'ies'} stuck in generation`,
        fields: {
          Count: String(stuck.length),
          Statuses: [...new Set(stuck.map((s: any) => s.story_status))].join(', '),
          'Longest stuck': `${Math.round(stuck[0].stuck_seconds / 60)} min`,
          Note: 'These stories have been in a generating state for >10 minutes. Manual intervention may be needed.',
        },
        actionUrl: 'https://kidsnovel.com/admin/dashboard',
        actionLabel: 'Open admin',
      }).catch(() => {});
    }

    // Check 2: failed stories in last 24h
    const [{ count: failedCount }] = await query<{ count: number }>(
      `SELECT COUNT(*)::int AS count FROM stories WHERE story_status = 'error' AND updated_at >= now() - INTERVAL '24 hours'`
    );
    results.failed_stories_24h = failedCount;

    if (failedCount >= 3) {
      await sendSlackAlert({
        severity: 'warning',
        title: `${failedCount} stories failed in the last 24h`,
        fields: {
          'Failed count': String(failedCount),
          Window: 'Last 24 hours',
          Note: 'Threshold: 3+ failures in 24h. Check if AI provider is having issues.',
        },
        actionUrl: 'https://console.cloud.google.com/run/detail/europe-west1/kidsnovel-04-story-generation/logs?project=kidsnovel-6080e',
        actionLabel: 'Open generation logs',
      }).catch(() => {});
    }

    console.log('[monitoring/cron-check]', JSON.stringify(results));
    res.json({ ok: true, ...results });
  } catch (error: any) {
    console.error('Monitoring cron check error:', error.message);
    res.status(500).json({ error: error.message });
  }
}

/**
 * POST /api/admin/alerts/test
 *
 * Sends a test alert to Slack so you can verify the webhook URL is configured
 * correctly and the channel receives messages. Bypasses the rate limiter so
 * you can hammer it if you're debugging. Admin-gated.
 */
router.post('/alerts/test', requireAuth, async (req: Request, res: Response) => {
  try {
    if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }
    const severity = (String(req.body?.severity || 'info') as 'info' | 'warning' | 'critical');
    const validSeverities = ['info', 'warning', 'critical'];
    if (!validSeverities.includes(severity)) {
      res.status(400).json({ error: `severity must be one of ${validSeverities.join(', ')}` });
      return;
    }
    const ok = await sendSlackAlert({
      severity,
      title: `Test alert from ${req.userEmail || 'admin'}`,
      fields: {
        Message: String(req.body?.message || 'Slack integration is working'),
        'Triggered by': req.userEmail || 'unknown',
        Environment: process.env.K_SERVICE || 'unknown',
      },
      bypassRateLimit: true,
    });
    res.json({ sent: ok, note: ok ? 'Check your Slack channel' : 'Alert was NOT sent — SLACK_WEBHOOK_URL may be missing or rate-limited. Check backend logs.' });
  } catch (error: any) {
    console.error('Admin alerts test error:', error);
    res.status(500).json({ error: error.message });
  }
});

// POST /api/admin/stories/:storyId/pages/:pageNo/regenerate
// Regenerates the image for a specific story page, preserving the old image
// in previous_image_url so it can be restored if needed.
router.post('/stories/:storyId/pages/:pageNo/regenerate', requireAuth, async (req: Request, res: Response) => {
  if (!isAdmin(req)) { res.status(403).json({ error: 'Admin access required' }); return; }

  const storyId = req.params.storyId as string;
  const pageNo = parseInt(req.params.pageNo as string, 10);
  if (isNaN(pageNo) || pageNo < 1) {
    res.status(400).json({ error: 'Invalid page number' }); return;
  }

  try {
    logAdminAction('regenerate_page_image', req.userEmail || 'unknown', { storyId, pageNo });
    const newImageUrl = await regeneratePageImage(storyId, pageNo);
    res.json({ ok: true, image_url: newImageUrl });
  } catch (error: any) {
    console.error('[Admin] Page regeneration failed:', error);
    res.status(500).json({ error: error.message });
  }
});

export default router;
