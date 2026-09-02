// Shared email assembler. Per ADR-0002 this PREPARES a ready-to-send email; it NEVER sends.
// Used by scripts/build-email.mjs (CLI) and the interface publish route.
// Recipient = the webinar subscriber's captured email (ADR-0009).
import fs from "node:fs";
import path from "node:path";
import { paths, slugify } from "./paths.mjs";
import { getSubscription } from "./subscriptions.mjs";

const FALLBACK_TO = "thomas.cortebeeck93@gmail.com";

function esc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function inline(s) {
  return esc(s)
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
}
function mdToHtml(md) {
  const out = [];
  let inList = false;
  for (const line of md.split("\n")) {
    const t = line.trim();
    if (!t) { if (inList) { out.push("</ul>"); inList = false; } continue; }
    const h = t.match(/^(#{1,4})\s+(.+)$/);
    if (h) { if (inList) { out.push("</ul>"); inList = false; } out.push(`<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`); continue; }
    if (/^[-*]\s+/.test(t)) { if (!inList) { out.push("<ul>"); inList = true; } out.push(`<li>${inline(t.replace(/^[-*]\s+/, ""))}</li>`); continue; }
    if (inList) { out.push("</ul>"); inList = false; }
    out.push(`<p>${inline(t)}</p>`);
  }
  if (inList) out.push("</ul>");
  return out.join("\n");
}

// Markdown -> readable plain text (for the Gmail/mailto compose body).
function mdToText(md) {
  return String(md)
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1: $2")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Build the ready-to-send email for an account.
 * @returns {{ok, error?, to, subject, accountLink, gmail, mailto, emlPath, wrote}}
 */
export function buildEmail({ company, to, port } = {}) {
  const slug = slugify(company);
  const outDir = paths.output(slug);
  const mdPath = path.join(outDir, "email.md");
  if (!fs.existsSync(mdPath)) {
    return { ok: false, error: `missing ${mdPath}; run asset-account first` };
  }

  const sub = getSubscription(slug);
  const recipient = to || sub?.email || FALLBACK_TO;
  const PORT = port || process.env.PORT || "3000";

  let raw = fs.readFileSync(mdPath, "utf8");
  let subject = `A quick read on ${company}`;
  const fm = raw.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    const s = fm[1].match(/subject:\s*(.+)/i);
    if (s) subject = s[1].trim();
    raw = raw.slice(fm[0].length);
  }
  const h1 = raw.match(/^#\s+(.+)$/m);
  if (!fm && h1) subject = h1[1].trim();

  const accountLink =
    `http://localhost:${PORT}/account/${slug}` +
    `?utm_source=email&utm_medium=nurture&utm_campaign=${slug}-acquisition&utm_content=wi-score-link`;

  const bodyHtml = mdToHtml(raw);

  // Inline the composited data-in-image (PNG) via cid so it renders in the email.
  const heroImg = path.join(outDir, "account-image.png");
  let imgHtml = "";
  let relatedImage = null;
  if (fs.existsSync(heroImg)) {
    relatedImage = { cid: "accountimage", data: fs.readFileSync(heroImg), mime: "image/png" };
    imgHtml = `<p><img src="cid:accountimage" alt="${esc(company)} — Work Intelligence" style="max-width:100%;border-radius:8px"/></p>`;
  }

  // Brand per /brand/design-system/ (ink #0A0E17, mint #16D8B0, TECHW●LF wordmark).
  // Email clients rarely load webfonts, so the body falls back to a system stack;
  // the brand ink + mint button + wordmark carry the identity reliably.
  const html = `<!doctype html><html><body style="margin:0;background:#f6f8fb"><div style="font-family:'General Sans',-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#0a0e17;line-height:1.5;max-width:640px;margin:0 auto;padding:24px">
<p style="margin:0 0 20px;font-weight:600;font-size:18px;letter-spacing:0.04em;text-transform:uppercase;color:#0a0e17">TECHW<span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:#16d8b0;margin:0 1px"></span>LF</p>
${imgHtml}
${bodyHtml}
<hr style="border:none;border-top:1px solid #e6e9ef;margin:24px 0"/>
<p><a href="${accountLink}" style="background:#16d8b0;color:#0a0e17;padding:12px 22px;border-radius:999px;text-decoration:none;display:inline-block;font-weight:600">See ${esc(company)}'s Work Intelligence score</a></p>
<p style="margin:28px 0 0;font-size:12px;color:#6b7588">TechWolf — the data layer for the AI era of work.</p>
</div></body></html>`;

  const boundary = "techwolf-boundary-0001";
  const b64 = (buf) => buf.toString("base64").replace(/(.{76})/g, "$1\r\n");
  let eml = "";
  eml += `From: TechWolf <no-reply@techwolf.local>\r\nTo: ${recipient}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\n`;
  if (relatedImage) {
    eml += `Content-Type: multipart/related; boundary="${boundary}"\r\n\r\n`;
    eml += `--${boundary}\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n${html}\r\n\r\n`;
    eml += `--${boundary}\r\nContent-Type: ${relatedImage.mime}\r\nContent-Transfer-Encoding: base64\r\nContent-ID: <${relatedImage.cid}>\r\nContent-Disposition: inline\r\n\r\n${b64(relatedImage.data)}\r\n\r\n`;
    eml += `--${boundary}--\r\n`;
  } else {
    eml += `Content-Type: text/html; charset=UTF-8\r\n\r\n${html}\r\n`;
  }
  const emlPath = path.join(outDir, "email.eml");
  fs.writeFileSync(emlPath, eml, "utf8");

  // Full email copy as plain text for the compose links (Gmail/mailto bodies are
  // text-only — they can't carry the inline image; the .eml is the rich version).
  const plain = mdToText(raw) + `\n\n— TechWolf · the data layer for the AI era of work`;
  // `from` is the logged-in Gmail account; we pass authuser as a hint.
  const gmail =
    "https://mail.google.com/mail/?view=cm&fs=1&authuser=thomas.cortebeeck93@gmail.com" +
    `&to=${encodeURIComponent(recipient)}&su=${encodeURIComponent(subject)}` +
    `&body=${encodeURIComponent(plain)}`;
  const mailto = `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(plain)}`;

  return { ok: true, to: recipient, subject, accountLink, gmail, mailto, emlPath, wrote: `output/${slug}/email.eml` };
}
