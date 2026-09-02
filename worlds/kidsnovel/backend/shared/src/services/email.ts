// Email service using Resend API
import { createHmac, timingSafeEqual } from 'crypto';

const RESEND_API_URL = 'https://api.resend.com';
const LOGO_URL = 'https://kidsnovel.com/kidsnovel-logo.png';
const TOKEN_ICON_URL = 'https://kidsnovel.com/kidsnovel-token.png';
const SITE_URL = 'https://kidsnovel.com';

/**
 * Sign an email address for unsubscribe so attackers can't mass-disable users
 * by guessing addresses. The backend re-computes the same HMAC and accepts
 * the request only if it matches. Token is URL-safe base64, 16 bytes entropy.
 *
 * If UNSUBSCRIBE_SECRET is not set (e.g. local dev), returns empty string and
 * the backend falls back to accepting unsigned requests — avoids breaking
 * older emails already in user inboxes.
 */
export function signUnsubscribe(email: string): string {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) return '';
  return createHmac('sha256', secret)
    .update(email.trim().toLowerCase())
    .digest('base64url')
    .slice(0, 22);
}

/** Verify a signature produced by signUnsubscribe. Returns true if valid OR if signing is disabled. */
export function verifyUnsubscribe(email: string, sig: string): boolean {
  const secret = process.env.UNSUBSCRIBE_SECRET;
  if (!secret) {
    console.warn('[unsubscribe] UNSUBSCRIBE_SECRET not set — accepting request without signature verification');
    return true;
  }
  const expected = signUnsubscribe(email);
  if (!expected || !sig || expected.length !== sig.length) return false;
  try {
    return timingSafeEqual(Buffer.from(expected), Buffer.from(sig));
  } catch {
    return false;
  }
}

/**
 * Build the full unsubscribe URL for an email address. Used both in the
 * visible footer link and in the List-Unsubscribe header. The URL points at
 * kidsnovel.com/api/profile/unsubscribe — a Firebase Hosting rewrite routes
 * /api/** to the gateway Cloud Run service, so Gmail's one-click POST can
 * reach the backend directly without exposing *.run.app URLs in headers.
 */
export function buildUnsubscribeUrl(email: string, campaign?: string): string {
  const params = new URLSearchParams({ email });
  const sig = signUnsubscribe(email);
  if (sig) params.set('sig', sig);
  if (campaign) params.set('c', campaign);
  return `${SITE_URL}/api/profile/unsubscribe?${params.toString()}`;
}

/**
 * Append UTM parameters to a URL so GA4 attributes traffic to the email campaign.
 * campaign = the email template name (e.g. "welcome", "purchase_confirmation").
 * content  = the link location within the email (e.g. "cta", "footer", "secondary").
 */
export function withUtm(url: string, campaign: string, content = 'body'): string {
  // Don't tag mailto:, tel:, or anchors
  if (!/^https?:\/\//i.test(url)) return url;
  const sep = url.includes('?') ? '&' : '?';
  const params = new URLSearchParams({
    utm_source: 'email',
    utm_medium: 'transactional',
    utm_campaign: campaign,
    utm_content: content,
  });
  return `${url}${sep}${params.toString()}`;
}

/** Strip HTML tags to produce a plain-text alternative. Keeps links inline. */
export function htmlToPlainText(html: string): string {
  return html
    // Render links as "text (url)"
    .replace(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, '$2 ($1)')
    // Line breaks for block elements
    .replace(/<\/(p|div|h[1-6]|li|tr|br)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    // Strip remaining tags
    .replace(/<[^>]+>/g, '')
    // Decode a few common entities
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    // Collapse excess whitespace
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

interface EmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
  from?: string;
  replyTo?: string;
  tags?: { name: string; value: string }[];
  /** Campaign/template identifier — used for the List-Unsubscribe category header. */
  campaign?: string;
}

interface EmailResult {
  id: string;
  success: boolean;
}

export async function sendEmail(options: EmailOptions): Promise<EmailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = options.from || 'KidsNovel <hello@kidsnovel.com>';
  const toList = Array.isArray(options.to) ? options.to : [options.to];

  if (!apiKey) {
    console.error(
      `[Email] CRITICAL: RESEND_API_KEY not configured — cannot send to ${toList.join(',')} ` +
      `("${options.subject}"). Set the env var on Cloud Run and redeploy.`
    );
    return { id: 'no-api-key', success: false };
  }

  // Build List-Unsubscribe headers (Gmail/Yahoo 2024 bulk-sender requirements).
  // These massively improve inbox placement vs. spam for new sender domains.
  // The URL points at kidsnovel.com/api/profile/unsubscribe, which Firebase
  // Hosting rewrites to the gateway Cloud Run service — Gmail's one-click POST
  // reaches the backend directly and immediately flips marketing_consent off.
  const primaryTo = toList[0];
  const unsubUrl = buildUnsubscribeUrl(primaryTo, options.campaign);
  const unsubMailto = `mailto:unsubscribe@kidsnovel.com?subject=unsubscribe%20${encodeURIComponent(primaryTo)}`;

  // Auto-generate plain-text alternative when not provided — another spam-score win.
  const textBody = options.text || htmlToPlainText(options.html);

  try {
    const resp = await fetch(`${RESEND_API_URL}/emails`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: toList,
        subject: options.subject,
        html: options.html,
        text: textBody,
        reply_to: options.replyTo || 'thomas.cortebeeck@kids-novel.com',
        tags: options.tags,
        headers: {
          'List-Unsubscribe': `<${unsubUrl}>, <${unsubMailto}>`,
          'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
          ...(options.campaign ? { 'X-Entity-Ref-ID': options.campaign } : {}),
        },
      }),
    });

    const data: any = await resp.json().catch(() => ({}));

    if (!resp.ok) {
      console.error(
        `[Email] Resend rejected send to ${toList.join(',')} from ${from} ` +
        `(status=${resp.status}): ${JSON.stringify(data)}`
      );
      return { id: '', success: false };
    }

    console.log(`[Email] Sent to ${toList.join(',')}: "${options.subject}" (id=${data.id})`);
    return { id: data.id, success: true };
  } catch (error) {
    console.error(
      `[Email] Network error sending to ${toList.join(',')}:`,
      (error as Error)?.message || error
    );
    return { id: '', success: false };
  }
}

// ── Shared email wrapper with KidsNovel branding ──────────

function brandedEmail(content: string, userEmail?: string, campaign = 'generic'): string {
  const unsubscribeUrl = userEmail
    ? buildUnsubscribeUrl(userEmail, campaign)
    : `${SITE_URL}/unsubscribe`;

  return `
    <div style="font-family: 'Helvetica Neue', Arial, sans-serif; max-width: 560px; margin: 0 auto; background: #fffdf5;">
      <!-- Header with logo -->
      <div style="text-align: center; padding: 32px 24px 16px;">
        <a href="${withUtm(SITE_URL, campaign, 'header_logo')}" style="text-decoration: none; color: #1a1a2e; font-size: 22px; font-weight: 700;">
          <img src="${LOGO_URL}" alt="KidsNovel" width="160" style="height: auto; max-width: 160px; display: inline-block; border: 0;" />
        </a>
      </div>

      <!-- Content -->
      <div style="padding: 0 32px 32px;">
        ${content}
      </div>

      <!-- Footer -->
      <div style="padding: 24px 32px; border-top: 1px solid #f0ead6; text-align: center;">
        <p style="font-size: 12px; color: #aaa; margin: 0 0 8px;">
          Made with ❤️ by the KidsNovel team
        </p>
        <p style="font-size: 11px; color: #ccc; margin: 0 0 8px;">
          Novel · De Braekeleerstraat 1, 2018 Antwerpen, Belgium<br/>
          <a href="${withUtm(`${SITE_URL}/privacy`, campaign, 'footer')}" style="color: #b3d5f6;">Privacy Policy</a> ·
          <a href="${withUtm(`${SITE_URL}/terms`, campaign, 'footer')}" style="color: #b3d5f6;">Terms</a> ·
          <a href="${unsubscribeUrl}" style="color: #b3d5f6;">Unsubscribe</a>
        </p>
      </div>
    </div>
  `;
}

/** Substitute {variable} placeholders with values, falling back to "there" for missing names */
export function renderTemplate(template: string, vars: Record<string, string | number | undefined>): string {
  return template.replace(/\{(\w+)\}/g, (_match, key) => {
    const v = vars[key];
    if (v === undefined || v === null || v === '') {
      if (key === 'first_name' || key === 'name') return 'there';
      return '';
    }
    return String(v);
  });
}

/** Build a complete email from a custom subject + body (body gets wrapped in branded shell) */
export function customTemplateEmail(
  subject: string,
  bodyHtml: string,
  vars: Record<string, string | number | undefined>,
  userEmail?: string,
  campaign = 'custom'
): { subject: string; html: string } {
  return {
    subject: renderTemplate(subject, vars),
    html: brandedEmail(renderTemplate(bodyHtml, vars), userEmail, campaign),
  };
}

function ctaButton(text: string, url: string): string {
  return `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin: 28px auto;">
      <tr>
        <td style="background: #b3d5f6; border-radius: 24px;" align="center">
          <a href="${url}" style="display: inline-block; padding: 14px 36px; color: #1a1a2e; text-decoration: none; font-weight: 600; font-size: 16px; white-space: nowrap;">${text}</a>
        </td>
      </tr>
    </table>
  `;
}

// ── Email Templates (warm, playful, parent-focused tone) ──

export function welcomeEmail(userName: string, userEmail?: string): { subject: string; html: string } {
  const firstName = (userName || '').trim();
  const campaign = 'welcome';
  const subject = firstName
    ? `${firstName}, welcome to KidsNovel — let's create something magical! ✨`
    : "Welcome to KidsNovel — let's create something magical! ✨";

  return {
    subject,
    html: brandedEmail(`
      <h2 style="font-size: 24px; color: #1a1a2e; text-align: center; margin: 0 0 20px;">Welcome to the family! 🎉</h2>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">Hi ${firstName || 'there'},</p>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">
        We're thrilled you've joined KidsNovel! You've just unlocked a world where your family becomes the star of beautifully illustrated storybooks. 📖✨
      </p>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">Here's how it works — it's as easy as 1-2-3:</p>

      <div style="background: white; border-radius: 12px; padding: 20px; margin: 16px 0;">
        <p style="font-size: 15px; color: #444; margin: 8px 0;">📸 <strong>Upload a photo</strong> — we'll turn it into an illustrated character</p>
        <p style="font-size: 15px; color: #444; margin: 8px 0;">🎨 <strong>Pick a style</strong> — 2D Storybook, 3D Cartoon, Watercolor, or Anime</p>
        <p style="font-size: 15px; color: #444; margin: 8px 0;">📖 <strong>Create a story</strong> — choose a theme and watch the magic happen</p>
      </div>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">
        You've received <strong>1 free token</strong> to get started. That's enough to create your first character — go ahead, give it a try! <img src="${TOKEN_ICON_URL}" alt="token" width="18" height="18" style="vertical-align: middle; display: inline-block;" />
      </p>

      ${ctaButton('Create Your First Character', withUtm(`${SITE_URL}/app/characters/new`, campaign, 'cta'))}

      <p style="font-size: 14px; color: #888; text-align: center;">
        Questions? Just reply to this email — we'd love to hear from you!
      </p>
    `, userEmail, campaign),
  };
}

export function purchaseConfirmationEmail(userName: string, tokens: number, amount: string, userEmail?: string, referralBonus?: number): { subject: string; html: string } {
  const firstName = (userName || '').trim();
  const campaign = 'purchase_confirmation';
  const bonus = referralBonus || 0;
  const totalTokens = tokens + bonus;
  const bonusBlock = bonus > 0 ? `
      <div style="background: #e2ddf7; border-radius: 16px; padding: 20px; text-align: center; margin: 12px 0;">
        <div style="font-size: 18px; font-weight: 700; color: #1a1a2e;">🎁 +${bonus} Referral Bonus Tokens</div>
        <div style="font-size: 14px; color: #555; margin-top: 6px;">Thanks for joining through a friend's link!</div>
      </div>
      <p style="font-size: 16px; color: #444; line-height: 1.7; text-align: center;">
        <strong>Total added: ${totalTokens} tokens</strong>
      </p>` : '';
  return {
    subject: firstName
      ? `${firstName}, you've got ${totalTokens} new tokens!${bonus > 0 ? ' (includes referral bonus 🎁)' : ''}`
      : `You've got ${totalTokens} new tokens! Time to create something amazing`,
    html: brandedEmail(`
      <h2 style="font-size: 24px; color: #1a1a2e; text-align: center; margin: 0 0 20px;">Tokens added! 🎉</h2>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">Hi ${firstName || 'there'},</p>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">
        Great news — your purchase went through! Here's what's been added to your account:
      </p>

      <div style="background: white; border-radius: 16px; padding: 28px; text-align: center; margin: 20px 0; border: 2px solid #fbf2a6;">
        <img src="${TOKEN_ICON_URL}" alt="KidsNovel token" width="56" height="56" style="display: block; margin: 0 auto 12px;" />
        <div style="font-size: 28px; font-weight: 700; color: #1a1a2e;">${tokens} Tokens</div>
        <div style="font-size: 15px; color: #888; margin-top: 4px;">${amount}</div>
      </div>

      ${bonusBlock}

      <p style="font-size: 16px; color: #444; line-height: 1.7;">
        Each token creates one illustrated story page — so you've got plenty of adventures ahead! What will your family's next story be about? 🏴‍☠️🦄🚀
      </p>

      ${ctaButton('Start a New Story', withUtm(`${SITE_URL}/app/stories/new`, campaign, 'cta'))}
    `, userEmail, campaign),
  };
}

export function referralRewardReferrerEmail(userName: string, friendName: string, userEmail?: string): { subject: string; html: string } {
  const firstName = (userName || '').trim();
  const friend = (friendName || '').trim() || 'your friend';
  const campaign = 'referral_reward';
  return {
    subject: firstName
      ? `${firstName}, you earned 10 free tokens! Your referral worked!`
      : `You earned 10 free tokens! Your referral worked!`,
    html: brandedEmail(`
      <h2 style="font-size: 24px; color: #1a1a2e; text-align: center; margin: 0 0 20px;">You've got bonus tokens! 🎁</h2>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">Hi ${firstName || 'there'},</p>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">
        Great news — <strong>${friend}</strong> just made their first purchase on KidsNovel, and because you referred them, you've both earned <strong>10 free tokens</strong>! 🎉
      </p>

      <div style="background: white; border-radius: 16px; padding: 28px; text-align: center; margin: 20px 0; border: 2px solid #fbf2a6;">
        <img src="${TOKEN_ICON_URL}" alt="KidsNovel token" width="56" height="56" style="display: block; margin: 0 auto 12px;" />
        <div style="font-size: 28px; font-weight: 700; color: #1a1a2e;">+10 Tokens</div>
        <div style="font-size: 15px; color: #888; margin-top: 4px;">Added to your account</div>
      </div>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">
        That's 10 more illustrated pages for your next adventure! Keep sharing your link — every friend who buys tokens earns you both a bonus. 💛
      </p>

      ${ctaButton('Create a New Story', withUtm(`${SITE_URL}/app/stories/new`, campaign, 'cta'))}

      <p style="font-size: 14px; color: #888; text-align: center;">
        <a href="${withUtm(`${SITE_URL}/app/referral`, campaign, 'secondary')}" style="color: #b3d5f6;">Share your referral link again</a>
      </p>
    `, userEmail, campaign),
  };
}

export function referralRewardRefereeEmail(userName: string, userEmail?: string): { subject: string; html: string } {
  const firstName = (userName || '').trim();
  const campaign = 'referral_reward';
  return {
    subject: firstName
      ? `${firstName}, you've got 10 bonus tokens from your referral!`
      : `You've got 10 bonus tokens from your referral!`,
    html: brandedEmail(`
      <h2 style="font-size: 24px; color: #1a1a2e; text-align: center; margin: 0 0 20px;">Bonus tokens unlocked! 🎁</h2>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">Hi ${firstName || 'there'},</p>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">
        Because you signed up through a friend's referral, we've added <strong>10 bonus tokens</strong> to your account — on top of the tokens you just purchased! 🎉
      </p>

      <div style="background: white; border-radius: 16px; padding: 28px; text-align: center; margin: 20px 0; border: 2px solid #fbf2a6;">
        <img src="${TOKEN_ICON_URL}" alt="KidsNovel token" width="56" height="56" style="display: block; margin: 0 auto 12px;" />
        <div style="font-size: 28px; font-weight: 700; color: #1a1a2e;">+10 Tokens</div>
        <div style="font-size: 15px; color: #888; margin-top: 4px;">Referral bonus</div>
      </div>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">
        That's even more illustrated pages to bring your family's stories to life! What will your next adventure be about? 🚀🦄
      </p>

      ${ctaButton('Start a New Story', withUtm(`${SITE_URL}/app/stories/new`, campaign, 'cta'))}
    `, userEmail, campaign),
  };
}

export function storyCompleteEmail(userName: string, storyTitle: string, storyId: string, userEmail?: string): { subject: string; html: string } {
  const firstName = (userName || '').trim();
  const campaign = 'story_complete';
  return {
    subject: firstName
      ? `${firstName}, "${storyTitle}" is ready to read! 📖✨`
      : `"${storyTitle}" is ready to read! 📖✨`,
    html: brandedEmail(`
      <h2 style="font-size: 24px; color: #1a1a2e; text-align: center; margin: 0 0 20px;">Your story is ready! 📖</h2>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">Hi ${firstName || 'there'},</p>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">
        Exciting news — <strong>"${storyTitle}"</strong> has been brought to life with beautiful illustrations! 🎨
      </p>

      <p style="font-size: 16px; color: #444; line-height: 1.7;">
        Grab your little one, get cozy, and enjoy the story together. You can also download a PDF to print and keep forever! 💝
      </p>

      ${ctaButton('Read Your Story Now', withUtm(`${SITE_URL}/app/stories/${storyId}`, campaign, 'cta'))}

      <p style="font-size: 14px; color: #888; text-align: center;">
        Loved it? <a href="${withUtm(`${SITE_URL}/app/stories/new`, campaign, 'secondary')}" style="color: #b3d5f6;">Create another adventure!</a>
      </p>
    `, userEmail, campaign),
  };
}
