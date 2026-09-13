/**
 * Task 4 (marketing-email-core): one-click unsubscribe (RFC 8058).
 *
 * UNauthenticated — clicked directly from an email client, so there is no
 * session to check. The signed token (lib/unsubscribe.ts) IS the credential.
 *
 * GET /unsubscribe?token=...
 *   Renders a small confirm page with one form that POSTs the token back.
 *   Never changes state on GET (email-client link-prefetchers must not
 *   silently unsubscribe anyone).
 *
 * POST /unsubscribe
 *   Accepts the token from either an `application/x-www-form-urlencoded`
 *   `token` field (RFC 8058 List-Unsubscribe=One-Click, fired by mail
 *   clients with no page render) or a `?token=` query param (the confirm
 *   page's own form submit). Verifies the HMAC, flips
 *   users.marketing_opt_in to false, and appends exactly one
 *   user_consent_log row — but only on an actual state change, so repeat
 *   clicks (or a client retry) stay idempotent: no duplicate audit rows.
 *   Missing/invalid token → 400. Everything else → 200 HTML, so a mail
 *   client's one-click POST never sees a scary error page.
 *
 * Language: nl by default; `?lang=en` switches to English. No templating
 * dependency — pages are small inline HTML strings, brand colors only
 * (packages/config/src/brand-tokens.css). Copy follows the Novel voice
 * (docs/brand/VOICE-AND-TONE.md): no em/en dashes, no raw ISO dates.
 */
import { Router, type IRouter, type Request, type Response } from "express";
import express from "express";
import { withTransaction } from "@novel/db";
import { verifyUnsubscribeToken } from "../lib/unsubscribe.js";
import type { AppDeps } from "../app.js";

/* ── brand tokens (packages/config/src/brand-tokens.css — keep in sync) ── */
const VIOLET = "#7c3aed";
const INK = "#241439";
const CREAM = "#faf7fb";
const FONT = "system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";

type Lang = "nl" | "en";

function pickLang(req: Request): Lang {
  return req.query["lang"] === "en" ? "en" : "nl";
}

/** Shared centered-card shell — mirrors emailShell() in lib/marketing-email.ts. */
function page(title: string, bodyHtml: string, lang: Lang): string {
  return `<!doctype html>
<html lang="${lang}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head>
<body style="margin:0;padding:0;background-color:${CREAM};font-family:${FONT};">
<div style="max-width:420px;margin:64px auto;padding:32px;background-color:#ffffff;border-radius:22px;text-align:center;">
<div style="font-size:24px;font-weight:700;color:${VIOLET};margin-bottom:16px;">novel?</div>
${bodyHtml}
</div>
</body>
</html>`;
}

function confirmPage(lang: Lang, token: string): string {
  const copy =
    lang === "nl"
      ? {
          title: "Uitschrijven",
          heading: "Wil je geen marketingmails meer van ons?",
          body: "Een klik en we sturen je geen aanbiedingen of nieuws meer. Berichten over je eigen boekingen blijf je gewoon krijgen.",
          button: "Ja, schrijf me uit",
        }
      : {
          title: "Unsubscribe",
          heading: "Rather not get marketing mails from us anymore?",
          body: "One click and we will stop sending offers and news. You will still get messages about your own bookings.",
          button: "Yes, unsubscribe me",
        };
  const body = `
<h1 style="font-size:18px;color:${INK};margin:0 0 12px 0;">${copy.heading}</h1>
<p style="font-size:14px;color:${INK};line-height:1.6;margin:0 0 24px 0;">${copy.body}</p>
<form method="POST" action="/unsubscribe?lang=${lang}">
<input type="hidden" name="token" value="${escapeHtmlAttr(token)}">
<button type="submit" style="background-color:${VIOLET};color:#ffffff;border:none;border-radius:999px;padding:12px 28px;font-size:15px;font-weight:600;cursor:pointer;">${copy.button}</button>
</form>`;
  return page(copy.title, body, lang);
}

function donePage(lang: Lang): string {
  const copy =
    lang === "nl"
      ? {
          title: "Uitgeschreven",
          heading: "Je bent uitgeschreven",
          body: "Je krijgt geen marketingmails meer van novel?. Berichten over je eigen boekingen blijf je gewoon krijgen.",
        }
      : {
          title: "Unsubscribed",
          heading: "You are unsubscribed",
          body: "You will not get marketing mails from novel? anymore. You will still get messages about your own bookings.",
        };
  const body = `
<h1 style="font-size:18px;color:${INK};margin:0 0 12px 0;">${copy.heading}</h1>
<p style="font-size:14px;color:${INK};line-height:1.6;margin:0;">${copy.body}</p>`;
  return page(copy.title, body, lang);
}

function errorPage(lang: Lang): string {
  const copy =
    lang === "nl"
      ? { title: "Ongeldige link", heading: "Deze link werkt niet (meer)", body: "Vraag de mail opnieuw op of neem contact met ons op." }
      : { title: "Invalid link", heading: "This link does not work", body: "Ask for the mail again or get in touch with us." };
  const body = `
<h1 style="font-size:18px;color:${INK};margin:0 0 12px 0;">${copy.heading}</h1>
<p style="font-size:14px;color:${INK};line-height:1.6;margin:0;">${copy.body}</p>`;
  return page(copy.title, body, lang);
}

function escapeHtmlAttr(src: string): string {
  return src.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

export function unsubscribeRouter(deps: AppDeps): IRouter {
  const router = Router();

  // Scoped to this router only: RFC 8058 one-click POST arrives as
  // application/x-www-form-urlencoded, which the global express.json()
  // middleware (app.ts) does not parse.
  router.use(express.urlencoded({ extended: false }));

  // The global CSP (app.ts securityHeaders) is a JSON-API lockdown:
  // `form-action 'none'` would block this page's POST in a real browser and
  // the missing style-src would strip every inline style — but this page IS
  // a form. Re-set the header here (later setHeader wins) with the minimum
  // these two inline-styled HTML pages need, nothing more.
  router.use((_req: Request, res: Response, next) => {
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
    );
    next();
  });

  router.get("/", (req: Request, res: Response) => {
    const lang = pickLang(req);
    const token = req.query["token"];

    if (typeof token !== "string" || !token) {
      res.status(400).type("html").send(errorPage(lang));
      return;
    }

    // GET never touches the DB or verifies the HMAC — it only needs a
    // token-shaped string to render the confirm form. Verification (and any
    // state change) happens on the POST, so a mail client's link-preview
    // prefetch can never unsubscribe anyone.
    res.status(200).type("html").send(confirmPage(lang, token));
  });

  router.post("/", async (req: Request, res: Response, next) => {
    const lang = pickLang(req);
    const body = (req.body ?? {}) as { token?: unknown };
    const queryToken = req.query["token"];
    const token = typeof body.token === "string" && body.token ? body.token : queryToken;

    if (typeof token !== "string" || !token) {
      res.status(400).type("html").send(errorPage(lang));
      return;
    }

    const secret = deps.unsubscribeSecret;
    if (!secret) {
      res.status(503).type("html").send(errorPage(lang));
      return;
    }

    const userId = verifyUnsubscribeToken(token, secret);
    if (userId === null) {
      res.status(400).type("html").send(errorPage(lang));
      return;
    }

    try {
      await withTransaction(async (client) => {
        // WHERE marketing_opt_in <> false guards the audit row: the UPDATE
        // (and thus the RETURNING row) only fires on an actual true → false
        // flip, so a repeat click (or a mail-client retry of the one-click
        // POST) stays a 200 no-op with no duplicate consent-log row.
        const updated = await client.query<{ user_id: number }>(
          `UPDATE users
              SET marketing_opt_in = false, marketing_opt_in_at = now()
            WHERE user_id = $1 AND marketing_opt_in <> false
          RETURNING user_id`,
          [userId],
        );

        if ((updated.rows.length ?? 0) > 0) {
          // change_source set explicitly: the schema default is 'signup',
          // which would mislabel this audit row (CHECK extended in schema.sql
          // to allow 'unsubscribe').
          await client.query(
            `INSERT INTO user_consent_log (user_id, kind, marketing_opt_in, change_source)
             VALUES ($1, 'marketing', false, 'unsubscribe')`,
            [userId],
          );
        }
      });

      res.status(200).type("html").send(donePage(lang));
    } catch (err) {
      next(err);
    }
  });

  return router;
}
