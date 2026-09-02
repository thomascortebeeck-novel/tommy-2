// techwolf — Account Insight Engine: local web interface.
// Two surfaces (ADR-0009): a PUBLIC webinar signup (Acquisition) and an ADMIN console.
// ADR-0010: the admin splits into two symmetric scopes — ACCOUNTS and MARKET — under
// /admin/accounts/* and /admin/market/*, each with its cockpit, dashboard, and learn.
// The app orchestrates the AI skills via the local `claude` CLI (ADR-0008): a signup
// auto-fires account analysis; a Market "Analyse" click fires market analysis. Both
// non-blocking. "Publish" PREPARES output (email / LinkedIn post); a human transmits it
// (ADR-0002). Asset approval is the human-in-the-loop gate over the tone review (ADR-0006).
import express from "express";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { marked } from "marked";
import { paths, slugify, ROOT } from "../lib/paths.mjs";
import { appendEvent, readEvents, bandFor, weightForSeniority } from "../lib/store.mjs";
import {
  addSubscription,
  updateSubscription,
  listWithStatus,
  getSubscription,
  getStatus,
  setStatus,
  STATUS,
  removeSubscription,
  clearAllSubscriptions,
} from "../lib/subscriptions.mjs";
import {
  SALES_REPS,
  repById,
  ensureAssigned,
  notifyConversion,
  readNotifications,
  unreadCount,
  markAllNotificationsRead,
  clearNotifications,
} from "../lib/sales.mjs";
import {
  listMarketsWithStatus,
  getMarket,
  getMarketStatus,
  setMarketStatus,
  resetMarket,
} from "../lib/markets.mjs";
import {
  runAnalyse,
  runAssets,
  runAnalyseMarket,
  runAssetsMarket,
} from "../lib/orchestrator.mjs";
import { buildEmail } from "../lib/email.mjs";
import { runLearn } from "../lib/learn.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Load a git-ignored .env (no dependency) so secrets like CLAUDE_CODE_OAUTH_TOKEN
// reach the `claude` CLI the orchestrator spawns. Existing env vars win.
try {
  const envFile = path.join(ROOT, ".env");
  if (fs.existsSync(envFile)) {
    for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !line.trim().startsWith("#") && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
      }
    }
  }
} catch {}

const PORT = process.env.PORT || 3000;

const app = express();
app.use(express.urlencoded({ extended: true }));

// Static, read-only mounts.
app.use("/static", express.static(path.join(__dirname, "public")));
app.use("/output", express.static(path.join(ROOT, "output"))); // .eml, images reachable

// Persona middleware: resolve the active demo role + path, and keep a lead out of /admin.
app.use((req, res, next) => {
  req.role = parseRole(req);
  _role = req.role;
  _path = req.originalUrl || req.path || "/";
  if (req.path.startsWith("/admin") && req.role === "lead") return res.redirect("/");
  next();
});

// Switch persona (always-visible widget) — sets the cookie, lands on that role's home.
app.get("/persona/:role", (req, res) => {
  const role = ROLES[req.params.role] ? req.params.role : "lead";
  res.setHeader("Set-Cookie", `tw_role=${role}; Path=/; Max-Age=31536000; SameSite=Lax`);
  _role = role;
  res.redirect(ROLES[role].home);
});

// ---------- helpers ----------

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function titleCaseFromSlug(slug) {
  return String(slug)
    .split("-")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function readFileSafe(p) {
  try {
    return fs.readFileSync(p, "utf8");
  } catch {
    return null;
  }
}

function readJsonSafe(p) {
  const raw = readFileSafe(p);
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function existsSafe(p) {
  try {
    return fs.existsSync(p);
  } catch {
    return false;
  }
}

/** Display company name: prefer the subscription record, else de-slugify. */
function companyName(slug) {
  const sub = getSubscriptionSafe(slug);
  if (sub && sub.company) return sub.company;
  return titleCaseFromSlug(slug);
}

function getSubscriptionSafe(slug) {
  try {
    return getSubscription(slug);
  } catch {
    return null;
  }
}

// Account-level seniority multiplier = the most senior contact (V2 scoring).
function accountWeight(sub) {
  if (!sub) return 1;
  const ws = (sub.contacts || []).map((c) => weightForSeniority(c.seniority));
  ws.push(weightForSeniority(sub.seniority));
  return Math.max(1, ...ws);
}

function getStatusSafe(slug) {
  try {
    return getStatus(slug);
  } catch {
    return { status: STATUS.SUBSCRIBED, updatedAt: null };
  }
}

/** Display market label: prefer the registry record, else de-slugify. */
function marketLabel(slug) {
  const m = getMarketSafe(slug);
  if (m && m.label) return m.label;
  return titleCaseFromSlug(slug);
}

function getMarketSafe(slug) {
  try {
    return getMarket(slug);
  } catch {
    return null;
  }
}

function getMarketStatusSafe(slug) {
  try {
    return getMarketStatus(slug);
  } catch {
    return { status: STATUS.QUEUED, updatedAt: null };
  }
}

const WEBINAR_DEFAULT = "Make skills work: AI & your workforce";

// ---------- demo personas (lead | marketing | sales) ----------
// The app is demoed from three viewpoints. The active persona is a cookie, switched
// from an always-visible widget (bottom-right). Single-operator demo, so the current
// request's role/path are stashed module-side for the shell to read.
const ROLES = {
  lead: { label: "Lead", desc: "Webinar visitor", home: "/" },
  marketing: { label: "Marketing admin", desc: "Builds & publishes", home: "/admin/accounts" },
  sales: { label: "Sales admin", desc: "Works the assigned lead", home: "/admin/sales" },
};
let _role = "lead";
let _path = "/";

function parseRole(req) {
  const m = (req.headers.cookie || "").match(/(?:^|;\s*)tw_role=([^;]+)/);
  const r = m ? decodeURIComponent(m[1]) : "lead";
  return ROLES[r] ? r : "lead";
}
// A lead only ever sees the public surface; marketing + sales see the admin.
function canView(role, p) {
  if (role === "lead") return !p.startsWith("/admin");
  return true;
}

// ---------- branded page shell ----------

function personaWidget(role, currentPath) {
  const next = encodeURIComponent(currentPath || "/");
  const opts = Object.entries(ROLES)
    .map(([id, r]) => `<a class="persona-opt${role === id ? " active" : ""}" href="/persona/${id}?next=${next}">
        <span class="persona-dot"></span>
        <span class="persona-text"><strong>${esc(r.label)}</strong><span class="persona-desc">${esc(r.desc)}</span></span>
      </a>`)
    .join("");
  return `<aside class="persona-switch" aria-label="Demo persona switcher">
    <p class="persona-title">Demo — viewing as</p>
    <div class="persona-opts">${opts}</div>
  </aside>`;
}

function shell({ title, body, refresh = false, activeNav = "", head = "" }) {
  const role = _role;
  const nav = (key, href, label) =>
    `<a href="${href}"${activeNav === key ? ' class="active"' : ""}>${label}</a>`;
  // Role-aware nav: lead sees only the webinar; marketing/sales see their admin entry.
  let navLinks = nav("webinar", "/", "Webinar");
  if (role === "marketing") navLinks += nav("admin", "/admin/accounts", "Admin");
  if (role === "sales") navLinks += nav("admin", "/admin/sales", "Sales");
  let bell = "";
  if (role !== "lead") {
    let n = 0;
    try { n = unreadCount(); } catch {}
    bell = `<a class="notif-bell${n > 0 ? " has-unread" : ""}" href="/admin/notifications" aria-label="Notifications" title="Sales notifications">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
      ${n > 0 ? `<span class="notif-dot">${n}</span>` : ""}
    </a>`;
  }
  const cta = role === "lead"
    ? `<a class="btn btn-pill nav-cta" href="/">Save my seat</a>`
    : `<a class="btn btn-pill nav-cta" href="${role === "sales" ? "/admin/sales" : "/admin/accounts"}">Let's talk</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${refresh ? '<meta http-equiv="refresh" content="4">' : ""}
<title>${esc(title)}</title>
${head}
<link rel="preconnect" href="https://api.fontshare.com" crossorigin>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600,700&display=swap" rel="stylesheet">
<link href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/static/style.css">
</head>
<body>
<header class="site-header">
  <a class="brand wordmark" href="/">Techw<span class="dot" aria-hidden="true"></span>lf</a>
  <nav class="site-nav">
    ${navLinks}
  </nav>
  ${bell}
  ${cta}
</header>
<main>
${body}
</main>
<footer class="site-footer">
  <span class="footer-brand wordmark">Techw<span class="dot" aria-hidden="true"></span>lf</span>
  <span class="footer-tag">The data layer for the AI era of work</span>
</footer>
${personaWidget(role, _path)}
<script>
// Keep <details> (e.g. "How this was generated") open across the auto-refresh
// that runs while a job is in flight — persist each one's state in localStorage.
(function () {
  try {
    var key = function (d) {
      var s = d.querySelector("summary");
      return "tw-det:" + location.pathname + ":" + ((s && s.textContent) || "").trim().slice(0, 80);
    };
    document.querySelectorAll("details").forEach(function (d) {
      var k = key(d);
      if (localStorage.getItem(k) === "1") d.open = true;
      d.addEventListener("toggle", function () {
        try { localStorage.setItem(k, d.open ? "1" : "0"); } catch (e) {}
      });
    });
  } catch (e) {}
})();
</script>
</body>
</html>`;
}

// ---------- status helpers ----------

const STATUS_LABELS = {
  subscribed: "Subscribed",
  queued: "Queued",
  analysing: "Analysing",
  analysed: "Analysed",
  assets_building: "Building assets",
  assets_ready: "Assets ready",
  approved: "Approved",
  published: "Published",
  error: "Error",
};

function statusBadge(status) {
  const s = String(status || "subscribed");
  return `<span class="badge badge-${esc(s)}">${esc(STATUS_LABELS[s] || s)}</span>`;
}

// Tab switcher shown at the top of both admin tabs (ADR-0010).
function adminTabs(active) {
  const tab = (key, href, label) =>
    `<a href="${href}" class="admin-tab${active === key ? " active" : ""}">${label}</a>`;
  return `<div class="admin-tabs">
    ${tab("accounts", "/admin/accounts", "Accounts")}
    ${tab("market", "/admin/market", "Market")}
  </div>`;
}

function waitingCard(message, hint) {
  return `<div class="card waiting">
    <div class="spinner" aria-hidden="true"></div>
    <p class="waiting-msg">${esc(message)}</p>
    <p class="muted">${esc(hint)}</p>
    <p class="muted small">This page refreshes automatically.</p>
  </div>`;
}

// Small italic note describing a job's cadence/trigger type.
function cadence(text) {
  return `<p class="cadence muted small" style="font-style:italic;margin-top:8px">${esc(text)}</p>`;
}

// Render the review.json flags table (shared by account + market review panels).
function flagsTable(review) {
  const flags = Array.isArray(review?.flags) ? review.flags : Array.isArray(review) ? review : [];
  if (flags.length === 0) {
    return `<p class="ok-note">No flags raised by the tone &amp; claim-discipline review.</p>`;
  }
  return `<table class="data-table flags">
    <thead><tr><th>Rule</th><th>Severity</th><th>Message</th><th>Fix</th></tr></thead>
    <tbody>${flags
      .map((f) => {
        const sev = String(f.severity || "").toLowerCase();
        const cls = sev === "error" ? "row-error" : sev === "warning" || sev === "warn" ? "row-warn" : "";
        return `<tr class="${cls}">
          <td class="mono small">${esc(f.rule || f.issue || "")}</td>
          <td><span class="sev sev-${esc(sev)}">${esc(f.severity || "")}</span></td>
          <td>${esc(f.message || f.issue || "")}</td>
          <td>${esc(f.suggested_fix || f.suggestedFix || f.fix || "")}</td>
        </tr>`;
      })
      .join("")}</tbody>
  </table>`;
}

// Scope-filtered engagement dashboard, folded into each admin tab (ADR-0010).
// Engagement dashboard (folded into each admin tab). Per-lead scoring + bands
// (Cold <50 / Warm 50–100 / Strong >100), engaged-leads headline metric, channel
// breakdown, a communication-type filter, and the learn summaries (ADR-0009/0010).
function dashboardBlock(scope, learnAction, filter = "all") {
  const isMkt = scope === "market";
  const base = isMkt ? "/admin/market" : "/admin/accounts";
  const outFor = isMkt ? paths.marketOutput : paths.output;
  const nameFor = isMkt ? marketLabel : companyName;

  let events = [];
  try { events = readEvents().filter((e) => (e.scope || "account") === scope); } catch {}
  const channels = [...new Set(events.map((e) => e.utm?.utm_source).filter(Boolean))];
  const fev = filter === "all" ? events : events.filter((e) => (e.utm?.utm_source || "") === filter);

  // Per-lead aggregation = the scoring system per company/market.
  const byCo = {};
  for (const e of fev) {
    const c = e.company || "unknown";
    (byCo[c] ||= { slug: c, score: 0, views: 0, conv: 0, sources: {} });
    byCo[c].score += Number(e.score) || 0;
    if (e.type === "page_view") byCo[c].views++;
    if (e.type === "lets_talk") byCo[c].conv++;
    const s = e.utm?.utm_content;
    if (s) byCo[c].sources[s] = (byCo[c].sources[s] || 0) + 1;
  }
  const leads = Object.values(byCo)
    .map((l) => ({ ...l, band: bandFor(l.score), topSource: Object.entries(l.sources).sort((a, b) => b[1] - a[1])[0]?.[0] || "—" }))
    .sort((a, b) => b.score - a.score);

  const strong = leads.filter((l) => l.score > 100).length;
  const warm = leads.filter((l) => l.score >= 50 && l.score <= 100).length;
  const cold = leads.filter((l) => l.score < 50).length;
  const conv = fev.filter((e) => e.type === "lets_talk").length;
  const views = fev.filter((e) => e.type === "page_view").length;

  // Channel = communication type (utm_source: email / linkedin / …).
  const chan = {};
  for (const e of fev) {
    const s = e.utm?.utm_source || "(direct)";
    (chan[s] ||= { views: 0, conv: 0, score: 0 });
    if (e.type === "page_view") chan[s].views++;
    if (e.type === "lets_talk") chan[s].conv++;
    chan[s].score += Number(e.score) || 0;
  }

  const noun = isMkt ? "Market" : "Lead";
  const filterPills = channels.length
    ? `<div class="filter-pills"><span class="muted small">Channel:</span>
        <a class="pill${filter === "all" ? " active" : ""}" href="${base}">All</a>
        ${channels.map((c) => `<a class="pill${filter === c ? " active" : ""}" href="${base}?channel=${encodeURIComponent(c)}">${esc(c)}</a>`).join("")}
      </div>`
    : "";

  const leadRows = leads
    .map((l) => `<tr>
      <td><strong>${esc(nameFor(l.slug))}</strong></td>
      <td class="num">${l.views}</td>
      <td class="num">${l.conv}</td>
      <td class="num">${convPct(l.views, l.conv)}</td>
      <td><span class="band-tag band-${l.band.toLowerCase()}">${l.band}</span></td>
      <td>${esc(l.topSource)}</td>
    </tr>`)
    .join("");

  const chanRows = Object.entries(chan)
    .map(([c, v]) => `<tr><td>${esc(c)}</td><td class="num">${v.views}</td><td class="num">${v.conv}</td><td class="num">${convPct(v.views, v.conv)}</td></tr>`)
    .join("");

  // Learnings for every known sub/market in scope (so advice shows after Run learn,
  // even before any engagement is captured) — feedback h.
  let knownSlugs = [];
  try { knownSlugs = (isMkt ? listMarketsWithStatus() : listWithStatus()).map((x) => x.slug); } catch {}
  const learnSlugs = [...new Set([...leads.map((l) => l.slug), ...knownSlugs])];
  const learnings = learnSlugs
    .map((s) => {
      const md = readFileSafe(path.join(outFor(s), "learn-summary.md"));
      return md ? `<details class="card learn-item"><summary><strong>${esc(nameFor(s))}</strong> — advice</summary><div class="prose small">${marked.parse(md)}</div></details>` : "";
    })
    .filter(Boolean)
    .join("");

  return `<div class="panel-head">
    <div><h2 style="margin:0">${isMkt ? "Market" : "Accounts"} dashboard</h2></div>
    <form method="post" action="${esc(learnAction)}"><button type="submit" class="btn btn-secondary btn-small">Run learn</button></form>
  </div>
  ${filterPills}
  <div class="stat-cards">
    <div class="stat-card"><div class="stat-big band-cold">${cold}</div><div class="stat-label">Cold (&lt;50)</div></div>
    <div class="stat-card"><div class="stat-big band-warm">${warm}</div><div class="stat-label">Warm (50–100)</div></div>
    <div class="stat-card"><div class="stat-big band-strong">${strong}</div><div class="stat-label">Strong (&gt;100) — hand to sales</div></div>
  </div>
  <div class="stat-cards">
    <div class="stat-card"><div class="stat-big">${views}</div><div class="stat-label">Page views</div></div>
    <div class="stat-card"><div class="stat-big">${conv}</div><div class="stat-label">"Let's talk" conversions</div></div>
    <div class="stat-card"><div class="stat-big">${convPct(views, conv)}</div><div class="stat-label">Conversion rate (conversions / views)</div></div>
  </div>
  ${leads.length
    ? `<div class="card"><h2>${isMkt ? "Market" : "Lead"} scoring</h2>
        <table class="data-table"><thead><tr><th>${noun}</th><th>Views</th><th>Conversions</th><th>Conv. rate</th><th>Band</th><th>Top source</th></tr></thead><tbody>${leadRows}</tbody></table></div>`
    : ""}
  ${Object.keys(chan).length ? `<div class="card"><h2>By channel</h2>
    <table class="data-table"><thead><tr><th>Channel</th><th>Views</th><th>Conversions</th><th>Conv. rate</th></tr></thead><tbody>${chanRows}</tbody></table>
    <p class="muted small">Channel = the email link / LinkedIn post / ad that drove the visit (utm_source).</p></div>` : ""}
  ${learnings ? `<div class="card"><h2>Advice — what to do next</h2><p class="muted small">From the learn skill, per channel (SEO · ${isMkt ? "LinkedIn · Google Ads" : "email"}). Click to expand.</p>${learnings}</div>` : ""}`;
}

// Expandable "how this was generated" — the governing SKILL.md, as context.
function skillContext(skillName) {
  const md = readFileSafe(path.join(ROOT, ".claude", "skills", skillName, "SKILL.md"));
  if (!md) return "";
  const bodyMd = md.replace(/^---\n[\s\S]*?\n---\n?/, "");
  return `<details class="skill-context card"><summary>How this was generated — the <code>${esc(skillName)}</code> skill</summary><div class="prose small">${marked.parse(bodyMd)}</div></details>`;
}

// Conversion rate = conversions / page views, as a percent string.
function convPct(views, conv) {
  if (!views) return "—";
  return `${Math.round((conv / views) * 100)}%`;
}

// ---------- three-phase cockpit model (Analysis → Assets → Publish) ----------
// The operator-facing pipeline is named after the skills, not the in-flight
// machine states: Analysis, Assets, Publish (feedback b). Analysing / building
// are loading conditions within a phase, not steps of their own.
const PHASES = [
  { id: "analysis", label: "Analysis" },
  { id: "assets", label: "Assets" },
  { id: "publish", label: "Publish" },
];

// Map a pipeline status to { reached, current, loading, building }.
// reached = highest phase index the operator may open; current = phase holding
// the live action; loading = analysis still running; building = assets running.
function phaseInfo(state, scope) {
  switch (state) {
    case STATUS.SUBSCRIBED:
    case STATUS.QUEUED:
      // accounts auto-analyse on signup (loading); markets wait for the Analyse click.
      return { reached: 0, current: "analysis", loading: scope !== "market" };
    case STATUS.ANALYSING:
      return { reached: 0, current: "analysis", loading: true };
    case STATUS.ANALYSED:
      return { reached: 0, current: "analysis" };
    case STATUS.ASSETS_BUILDING:
      return { reached: 1, current: "assets", building: true };
    case STATUS.ASSETS_READY:
      return { reached: 1, current: "assets" };
    case STATUS.APPROVED:
    case STATUS.PUBLISHED:
      return { reached: 2, current: "publish" };
    default:
      return { reached: 0, current: "analysis" };
  }
}

// Clickable 3-step nav. `viewable` = phase ids the operator can open now.
function phaseNav(base, current, viewing, viewable) {
  const curIdx = PHASES.findIndex((p) => p.id === current);
  return `<ol class="stepper phase-nav">${PHASES.map((p, i) => {
    const can = viewable.includes(p.id);
    const cls = p.id === viewing ? "current" : i < curIdx || can ? "done" : "";
    const inner = `<span class="dot"></span>${esc(p.label)}`;
    return `<li class="${cls}">${can && p.id !== viewing ? `<a href="${esc(base)}?step=${p.id}">${inner}</a>` : inner}</li>`;
  }).join("")}</ol>`;
}

// Top-right chip: a spinner while a job runs, else the status badge.
function topChip(state, info) {
  if (info.loading) return `<span class="chip-run"><span class="chip-spin"></span>Analysing…</span>`;
  if (info.building) return `<span class="chip-run"><span class="chip-spin"></span>Building assets…</span>`;
  return statusBadge(state);
}

// No-JS radio tabset. tabs = [{label, html}] (falsy entries skipped); first active.
let _tabUid = 0;
function tabset(tabs) {
  const valid = tabs.filter(Boolean);
  if (valid.length === 0) return "";
  if (valid.length === 1) return valid[0].html;
  const uid = `ts${_tabUid++}`;
  const inputs = valid.map((t, i) => `<input type="radio" name="${uid}" id="${uid}-${i}"${i === 0 ? " checked" : ""}>`).join("");
  const labels = valid.map((t, i) => `<label for="${uid}-${i}">${esc(t.label)}</label>`).join("");
  const panels = valid.map((t) => `<div class="tabpanel">${t.html}</div>`).join("");
  return `<div class="tabset">${inputs}<div class="tablist">${labels}</div><div class="tabpanels">${panels}</div></div>`;
}

// SEO meta card (from seo.json) — the tags generated for the landing page (feedback f).
function seoCard(dir, pageUrl) {
  const seo = readJsonSafe(path.join(dir, "seo.json"));
  if (!seo) return "";
  const kw = Array.isArray(seo.keywords) ? seo.keywords.join(", ") : seo.keywords || "";
  const rows = [
    ["Title tag", seo.title],
    ["Meta description", seo.description],
    ["Meta keywords", kw],
    ["Canonical", seo.canonical || pageUrl],
    ["OG title", seo.ogTitle || seo.title],
    ["OG description", seo.ogDescription || seo.description],
  ].filter(([, v]) => v);
  return `<div class="card seo-card">
    <h3>SEO meta tags</h3>
    <p class="muted small">Generated for the landing page and injected into its <code>&lt;head&gt;</code>.</p>
    <table class="data-table seo-list"><tbody>${rows.map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(v)}</td></tr>`).join("")}</tbody></table>
  </div>`;
}

// Read seo.json into a shell() head block (meta description/keywords/OG, feedback f).
function seoHead(dir, pageUrl) {
  const seo = readJsonSafe(path.join(dir, "seo.json"));
  if (!seo) return "";
  const kw = Array.isArray(seo.keywords) ? seo.keywords.join(", ") : seo.keywords || "";
  return [
    seo.description ? `<meta name="description" content="${esc(seo.description)}">` : "",
    kw ? `<meta name="keywords" content="${esc(kw)}">` : "",
    `<link rel="canonical" href="${esc(seo.canonical || pageUrl)}">`,
    `<meta property="og:title" content="${esc(seo.ogTitle || seo.title || "")}">`,
    seo.ogDescription || seo.description ? `<meta property="og:description" content="${esc(seo.ogDescription || seo.description)}">` : "",
    `<meta property="og:type" content="website">`,
  ].filter(Boolean).join("\n");
}

// Google Ads keyword plan tab (from keywords.json) — feedback e.
function keywordsTab(dir, pageUrl) {
  const kw = readJsonSafe(path.join(dir, "keywords.json"));
  if (!kw) return null;
  const campaign = kw.campaign || "—";
  const groups = Array.isArray(kw.adGroups) ? kw.adGroups : [];
  const kwRows = groups
    .flatMap((g) =>
      (g.keywords || []).map(
        (k) => `<tr>
          <td>${esc(k.text || k)}</td>
          <td><span class="band-tag band-cold">${esc(k.matchType || "broad")}</span></td>
          <td class="mono small">${esc(campaign)}</td>
          <td>${esc(g.name || "")}</td>
        </tr>`
      )
    )
    .join("");
  const adCards = groups
    .map((g) => {
      const ad = g.ad || {};
      return `<div class="card ad-card">
        <h3>${esc(g.name || "Ad group")}</h3>
        ${g.structure ? `<p class="muted small">Structure: <em>${esc(g.structure)}</em></p>` : ""}
        <p class="kv"><span>Headlines</span><span>${(ad.headlines || []).map((h) => `<code>${esc(h)}</code>`).join("")}</span></p>
        <p class="kv"><span>Descriptions</span><span>${(ad.descriptions || []).map((d) => `<code>${esc(d)}</code>`).join("")}</span></p>
        <p class="kv"><span>Landing page</span><code class="break">${esc(ad.landingPage || pageUrl)}</code></p>
      </div>`;
    })
    .join("");
  const html = `<div class="card">
      <h2>Google Ads keyword plan</h2>
      <p class="muted small">Campaign <code>${esc(campaign)}</code> — keywords derived from the analysis (combinations like topic + role + intent verb), grouped into ad groups.</p>
      <table class="data-table"><thead><tr><th>Keyword</th><th>Match</th><th>Campaign</th><th>Ad group</th></tr></thead><tbody>${kwRows}</tbody></table>
    </div>
    <div><h2 style="margin-top:1.75rem">Ads (per ad group)</h2><p class="muted small">3 headlines + 2 descriptions + landing page each.</p>${adCards}</div>`;
  return { label: "Google Ads", html };
}

// ---------- review scoring (feedback 3) ----------
function scoreBar(label, val) {
  const v = Math.max(0, Math.min(100, Math.round(Number(val) || 0)));
  const cls = v >= 80 ? "good" : v >= 60 ? "mid" : "low";
  return `<div class="score-row"><div class="score-head"><span>${esc(label)}</span><strong>${v}</strong></div><div class="score-track"><div class="score-fill score-${cls}" style="width:${v}%"></div></div></div>`;
}

// "Review" panel: scores (tone / SEO-GEO / channel) + suggested improvements,
// with the deterministic claim-discipline flags tucked underneath.
function reviewCard(review, channelLabel) {
  const scores = review?.scores || {};
  const sugg = Array.isArray(review?.suggestions) ? review.suggestions : [];
  const hasScores = scores.tone != null || scores.seo != null || scores.channel != null;
  const bars = hasScores
    ? `<div class="score-grid">
        ${scores.tone != null ? scoreBar("Tone of voice", scores.tone) : ""}
        ${scores.seo != null ? scoreBar("SEO / GEO", scores.seo) : ""}
        ${scores.channel != null ? scoreBar(channelLabel, scores.channel) : ""}
      </div>`
    : "";
  const suggestions = sugg.length
    ? `<h3 style="margin-top:1.25rem">Suggested improvements</h3><ul class="sugg-list">${sugg
        .map((s) => `<li><strong>${esc(s.dimension || "")}:</strong> ${esc(s.text || s)}</li>`)
        .join("")}</ul>`
    : "";
  return `<div class="card">
    <h2>Review</h2>
    <p class="muted small">Automated quality review at the end of asset generation — scored across tone, search, and channel, with concrete suggestions.</p>
    ${bars || `<p class="ok-note">No flags raised by the tone &amp; claim-discipline review.</p>`}
    ${suggestions}
    <details class="skill-context" style="margin-top:1rem"><summary>Claim-discipline flags</summary>${flagsTable(review)}</details>
  </div>`;
}

// ---------- account CRM / sales hand-off (feedback 4 & 6) ----------
// Link an account to its sector market: by sector slug, else the only market.
function marketForAccount(sub) {
  if (sub?.sector) {
    const m = getMarketSafe(slugify(sub.sector));
    if (m) return m;
  }
  let all = [];
  try { all = listMarketsWithStatus(); } catch {}
  return all.length === 1 ? all[0] : null;
}

function accountEngagement(slug) {
  let evts = [];
  try { evts = readEvents().filter((e) => e.company === slug && (e.scope || "account") === "account"); } catch {}
  const views = evts.filter((e) => e.type === "page_view").length;
  const conv = evts.filter((e) => e.type === "lets_talk").length;
  const score = evts.reduce((s, e) => s + (Number(e.score) || 0), 0);
  return { evts, views, conv, score, band: bandFor(score), converted: conv > 0 };
}

const SENIORITY_LABELS = { "c-level": "C-level / Founder", vp: "VP / Director", manager: "Manager", ic: "Individual contributor" };

function contactCard(sub, rep) {
  const contacts = Array.isArray(sub?.contacts) && sub.contacts.length
    ? sub.contacts
    : sub?.email
    ? [{ email: sub.email, jobTitle: "", name: "", seniority: "ic" }]
    : [];
  const rows = contacts
    .map((c) => {
      const w = weightForSeniority(c.seniority);
      return `<tr><td>${esc(c.name || "—")}</td><td>${esc(SENIORITY_LABELS[c.seniority] || "—")} <span class="muted small">×${w}</span></td><td>${esc(c.jobTitle || "—")}</td><td class="mono">${esc(c.email || "—")}</td></tr>`;
    })
    .join("");
  return `<div class="card">
    <h2>Contacts</h2>
    <p class="muted small">People from this account who registered — an account can have several. Seniority sets the V2 score multiplier (C-level ×2, VP/Director ×1.5, Manager ×1.25, IC ×1).</p>
    <table class="data-table"><thead><tr><th>Name</th><th>Seniority</th><th>Job description</th><th>Email</th></tr></thead><tbody>${rows || `<tr><td colspan="4" class="muted">No contacts yet.</td></tr>`}</tbody></table>
    <p class="kv" style="margin-top:1rem"><span>Assigned AE</span>${rep ? `<span class="rep-chip">${esc(rep.name)}</span> <span class="muted small">${esc(rep.title)} · ${esc(rep.email)}</span>` : `<span class="muted small">Unassigned — assigned automatically on "Let's talk".</span>`}</p>
  </div>`;
}

function engagementCard(slug, eng) {
  const rows = eng.evts
    .slice()
    .reverse()
    .slice(0, 12)
    .map((e) => `<tr>
      <td>${e.type === "lets_talk" ? `<span class="band-tag band-strong">Let's talk</span>` : "Page view"}</td>
      <td>${esc(e.utm?.utm_source || "(direct)")}</td>
      <td>${esc(e.utm?.utm_content || "—")}</td>
      <td>${esc(e.utm?.utm_campaign || "—")}</td>
      <td class="mono small">${e.ts ? new Date(e.ts).toLocaleString() : ""}</td>
    </tr>`)
    .join("");
  return `<div class="card">
    <h2>Engagement &amp; attribution</h2>
    <div class="stat-cards">
      <div class="stat-card"><div class="stat-big">${eng.score}</div><div class="stat-label">Score · <span class="band-tag band-${eng.band.toLowerCase()}">${eng.band}</span></div></div>
      <div class="stat-card"><div class="stat-big">${eng.views}</div><div class="stat-label">Page views</div></div>
      <div class="stat-card"><div class="stat-big">${convPct(eng.views, eng.conv)}</div><div class="stat-label">Conversion rate</div></div>
    </div>
    ${eng.evts.length
      ? `<table class="data-table"><thead><tr><th>Signal</th><th>Source</th><th>Content (UTM)</th><th>Campaign</th><th>When</th></tr></thead><tbody>${rows}</tbody></table>
        <p class="muted small">How they engaged — the UTM trail behind each visit and the conversion.</p>`
      : `<p class="muted small">No engagement captured yet. Open the account link to record a view.</p>`}
  </div>`;
}

function sectorContextCard(market) {
  if (!market) return "";
  const brief = readJsonSafe(path.join(paths.marketOutput(market.slug), "market-brief.json"));
  const insights = Array.isArray(brief?.insights) ? brief.insights.slice(0, 3) : [];
  const bullets = insights
    .map((i) => `<li><strong>${esc(i.title || "")}</strong>${i.stat ? `<br><span class="muted small">${esc(i.stat)}</span>` : ""}</li>`)
    .join("");
  return `<div class="card">
    <h2>Sector context — for the sales talk</h2>
    <p class="muted">This account sits in <a href="/admin/market/${esc(market.slug)}"><strong>${esc(market.label)}</strong></a>. The AE gets the live market read as extra context.</p>
    ${brief?.headline ? `<p><em>${esc(brief.headline)}</em></p>` : ""}
    ${bullets ? `<ul>${bullets}</ul>` : ""}
    <p><a class="btn btn-secondary" href="/admin/market/${esc(market.slug)}">Open ${esc(market.label)} radar &rarr;</a></p>
  </div>`;
}

function handoverCard(sub, rep, eng, market, slug) {
  const conv = eng.evts.find((e) => e.type === "lets_talk");
  const firstName = rep ? esc(rep.name.split(" ")[0]) : "the AE";
  return `<div class="card handover">
    <p class="eyebrow">Sales hand-off · auto-delivered</p>
    <h2>${esc(sub.company)} is a hot lead — handed to ${rep ? esc(rep.name) : "sales"}</h2>
    <p class="muted">Score ${eng.score} (<strong>${eng.band}</strong>) with a "Let's talk" conversion. Everything ${firstName} needs is bundled below.</p>
    <ul>
      <li><strong>Why now:</strong> converted on the <code>${esc(conv?.utm?.utm_content || "account")}</code> link — the highest-value engagement signal (120).</li>
      <li><strong>The account read:</strong> <a href="/admin/accounts/${esc(slug)}?step=analysis">Insight Brief</a> — three layers: market → AI-impact → skills gap.</li>
      ${market ? `<li><strong>Sector trends to open with:</strong> <a href="/admin/market/${esc(market.slug)}">${esc(market.label)} radar</a>.</li>` : ""}
      <li><strong>Contacts:</strong> ${(sub.contacts || []).length || 1} on file (see Contacts below).</li>
    </ul>
  </div>`;
}

// Pre-generated intro email for the AE's first outreach (step 1), personalised.
function buildSalesIntro(sub, rep) {
  const contact = (sub.contacts || [])[0] || {};
  const first = (contact.name || "").split(" ")[0] || "there";
  const repName = rep?.name || "the TechWolf team";
  const repTitle = rep?.title || "TechWolf";
  const sectorBit = sub.sector ? ` in ${sub.sector.toLowerCase()}` : "";
  const subject = `Following up on your TechWolf read — ${sub.company}`;
  const body = `Hi ${first},

Thanks for registering for our webinar and taking a look at the ${sub.company} Work Intelligence read — and for clicking through to talk. That's exactly the conversation I enjoy.

In 15 minutes I can walk you through what the public data shows about AI's impact on your roles${sectorBit}, and the one question it can't answer — what skills your people actually have versus what they'll need.

Are you free for a short call this week?

Best,
${repName}
${repTitle}`;
  const to = sub.email || "";
  const gmail =
    "https://mail.google.com/mail/?view=cm&fs=1" +
    `&to=${encodeURIComponent(to)}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const mailto = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return { subject, body, gmail, mailto, to };
}

// Communication history timeline (feedback): the full sequence of touches.
// Engagement points come only from page views (+25) and "Let's talk" (+120);
// webinar signup and the email don't score (they're touches, not buying signals).
function communicationHistory(slug, sub, status, eng) {
  const items = [];
  for (const c of sub.contacts && sub.contacts.length ? sub.contacts : [{ email: sub.email, name: "", subscribedAt: sub.subscribedAt }]) {
    items.push({ ts: c.subscribedAt || sub.subscribedAt, kind: "signup", title: "Registered for the webinar", detail: `${esc(c.name || c.email || "Contact")} · "${esc(sub.webinar || WEBINAR_DEFAULT)}"`, delta: 0 });
  }
  const st = String(status?.status || "");
  if (st === "approved" || st === "published") {
    items.push({ ts: status.updatedAt, kind: "email", title: "Nurture email prepared", detail: "Three-layer email with the Work Intelligence score link — ready for the operator to send", delta: 0 });
  }
  for (const e of eng.evts) {
    if (e.type === "page_view") items.push({ ts: e.ts, kind: "view", title: "Visited the landing page", detail: `via ${esc(e.utm?.utm_source || "direct")}${e.utm?.utm_content ? ` · ${esc(e.utm.utm_content)}` : ""}`, delta: Number(e.score) || 0 });
    if (e.type === "lets_talk") items.push({ ts: e.ts, kind: "convert", title: 'Clicked "Let\'s talk"', detail: `the high-intent conversion${e.utm?.utm_content ? ` · ${esc(e.utm.utm_content)}` : ""}`, delta: Number(e.score) || 0 });
  }
  items.sort((a, b) => String(a.ts || "").localeCompare(String(b.ts || "")));
  const lis = items
    .map((it) => `<li class="tl-item tl-${it.kind}">
        <span class="tl-dot"></span>
        <div class="tl-body">
          <div class="tl-head"><strong>${it.title}</strong></div>
          <div class="muted small">${it.detail}${it.ts ? ` · ${new Date(it.ts).toLocaleString()}` : ""}</div>
        </div>
        ${it.delta ? `<span class="tl-score">+${it.delta} pts</span>` : `<span class="tl-nopts">no points</span>`}
      </li>`)
    .join("");
  return `<div class="card">
    <h2>Communication history</h2>
    <p class="muted small">Every touch so far, in sequence. <strong>Points</strong> accrue from page views (+25) and "Let's talk" (+120, seniority-weighted) — webinar signup and the email are touches that don't score.</p>
    <ol class="timeline">${lis || `<li class="muted">No activity yet.</li>`}</ol>
    <p class="kv" style="margin-top:1rem"><span>Total score</span><strong>${eng.score}</strong> <span class="band-tag band-${eng.band.toLowerCase()}">${eng.band}</span></p>
  </div>`;
}

// The AE's next steps — an ordered, sequenced play (feedback).
function salesNextSteps(sub, rep, market, slug) {
  const intro = buildSalesIntro(sub, rep);
  const contact = (sub.contacts || [])[0] || {};
  const liUrl = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent((contact.name || sub.company) + " " + sub.company)}`;
  const postMd = market ? readFileSafe(path.join(paths.marketOutput(market.slug), "linkedin-post.md")) : null;
  const postSnippet = postMd ? marked.parse(postMd.split("\n").slice(0, 8).join("\n")) : "";
  return `<div class="card next-steps">
    <h2>Next steps — your play</h2>
    <p class="muted small">Work these in order. The account is yours now.</p>
    <ol class="step-list">
      <li>
        <div class="step-head"><span class="step-n">1</span><strong>Contact the lead for a call</strong></div>
        <p class="muted small">A first-touch email is pre-drafted with ${esc((contact.name || "").split(" ")[0] || "their name")}'s name and the sector hook.</p>
        <div class="action-row">
          <a class="btn btn-pill" href="${esc(intro.gmail)}" target="_blank" rel="noopener">Open intro email in Gmail</a>
          <a class="btn btn-secondary" href="${esc(intro.mailto)}">Open in mail client</a>
        </div>
        <details class="skill-context"><summary>Preview the draft</summary><pre class="email-draft">${esc(intro.body)}</pre></details>
      </li>
      <li>
        <div class="step-head"><span class="step-n">2</span><strong>Add the lead on LinkedIn</strong></div>
        <p class="muted small">Send a connection request the same day — warm while the intent is fresh.</p>
        <div class="action-row"><a class="btn btn-linkedin" href="${esc(liUrl)}" target="_blank" rel="noopener">Find ${esc(contact.name || sub.company)} on LinkedIn</a></div>
      </li>
      <li>
        <div class="step-head"><span class="step-n">3</span><strong>Post the ${market ? esc(market.label) : "sector"} read organically</strong></div>
        <p class="muted small">Share the sector LinkedIn post to your network — social proof around the conversation.</p>
        ${postSnippet ? `<div class="prose small post-snippet">${postSnippet}</div>` : ""}
        ${market ? `<div class="action-row"><a class="btn btn-secondary" href="/admin/market/${esc(market.slug)}?step=publish" target="_blank" rel="noopener">Open the ${esc(market.label)} post &rarr;</a></div>` : ""}
      </li>
    </ol>
  </div>`;
}

function accountCrm(slug, sub) {
  if (!sub) return "";
  const eng = accountEngagement(slug);
  let rep = sub.assignedTo ? repById(sub.assignedTo) : null;
  if (!rep && eng.converted) { try { rep = ensureAssigned(slug); } catch {} }
  const market = marketForAccount(sub);
  const handover = eng.converted || eng.band === "Strong" ? handoverCard(sub, rep, eng, market, slug) : "";
  return `<div class="crm-section">
    <div class="panel-head" style="margin-top:2.5rem"><div><h2 style="margin:0">Account record</h2></div></div>
    ${handover}
    ${contactCard(sub, rep)}
    ${engagementCard(slug, eng)}
    ${sectorContextCard(market)}
  </div>`;
}

// ============================================================
// PUBLIC — webinar signup (Acquisition)
// ============================================================

// ---------- GET / — webinar landing ----------
app.get("/", (req, res) => {
  const body = `
<section class="hero">
  <div class="hero-copy">
    <p class="eyebrow">Live webinar</p>
    <h1>What AI actually does to your workforce</h1>
    <p class="subcopy">A 30-minute, evidence-led session on where the market is moving, what AI does
    to the roles you're scaling, and the one question public data can't answer about your people.</p>
    <ul class="hero-bullets">
      <li><span class="check">&#10003;</span> Where the market is moving — and how your hiring compares</li>
      <li><span class="check">&#10003;</span> What AI does to your roles: the automate / augment / human split</li>
      <li><span class="check">&#10003;</span> The skills-gap question only your own data can answer</li>
    </ul>
  </div>
  <div class="hero-card">
    <form method="post" action="/subscribe" class="signup-form">
      <p class="card-eyebrow">Save your seat</p>
      <div class="form-row">
        <div><label for="firstName">First name</label><input id="firstName" name="firstName" type="text" placeholder="Jane" required></div>
        <div><label for="lastName">Last name</label><input id="lastName" name="lastName" type="text" placeholder="Doe" required></div>
      </div>
      <label for="company">Company name</label>
      <input id="company" name="company" type="text" value="Bank of America" required>
      <label for="email">Work email</label>
      <input id="email" name="email" type="email" placeholder="you@company.com" required>
      <label for="sector">Sector</label>
      <input id="sector" name="sector" type="text" value="Banking" list="sector-options" placeholder="e.g. Banking" required>
      <datalist id="sector-options">
        <option value="Banking"></option><option value="Insurance"></option>
        <option value="Retail"></option><option value="Healthcare"></option><option value="Technology"></option>
      </datalist>
      <label for="seniority">Seniority</label>
      <select id="seniority" name="seniority" required>
        <option value="c-level">C-level / Founder</option>
        <option value="vp">VP / Director</option>
        <option value="manager">Manager</option>
        <option value="ic" selected>Individual contributor</option>
      </select>
      <label for="jobTitle">Job description</label>
      <textarea id="jobTitle" name="jobTitle" rows="3" placeholder="e.g. Leads workforce planning &amp; reskilling for retail banking"></textarea>
      <input type="hidden" name="webinar" value="${esc(WEBINAR_DEFAULT)}">
      <button type="submit" class="btn btn-pill btn-block">Save my seat</button>
      <p class="card-fineprint">We'll send the joining link to your work email.</p>
    </form>
  </div>
</section>`;
  res.send(shell({ title: "Webinar — techwolf", body, activeNav: "webinar" }));
});

// ---------- POST /subscribe ----------
app.post("/subscribe", (req, res) => {
  const company = (req.body.company || "").trim() || "Bank of America";
  const email = (req.body.email || "").trim();
  const webinar = (req.body.webinar || "").trim() || WEBINAR_DEFAULT;
  const sector = (req.body.sector || "").trim();
  const jobTitle = (req.body.jobTitle || "").trim();
  const seniority = (req.body.seniority || "ic").trim();
  const name = [req.body.firstName, req.body.lastName].map((s) => (s || "").trim()).filter(Boolean).join(" ");
  const slug = slugify(company);
  try {
    addSubscription({ company, email, webinar, sector, jobTitle, seniority, name });
    runAnalyse(slug, company); // ADR-0008/0009: signup auto-fires analysis.
  } catch (err) {
    return res.status(500).send(
      shell({
        title: "Error",
        body: `<section class="panel"><div class="card"><p class="error">Could not register: ${esc(
          err.message
        )}</p></div></section>`,
      })
    );
  }
  res.redirect(`/thanks/${slug}`);
});

// ---------- GET /thanks/:slug ----------
app.get("/thanks/:slug", (req, res) => {
  const slug = slugify(req.params.slug);
  const sub = getSubscriptionSafe(slug);
  const company = companyName(slug);
  const webinar = sub?.webinar || WEBINAR_DEFAULT;
  const body = `
<section class="confirm">
  <div class="card confirm-card">
    <p class="eyebrow">You're registered</p>
    <h1>See you at the webinar</h1>
    <p class="subcopy">Thanks${sub?.email ? `, we'll reach <strong>${esc(sub.email)}</strong>` : ""}.
    Your seat for <strong>&ldquo;${esc(webinar)}&rdquo;</strong> is saved${
    company ? ` for <strong>${esc(company)}</strong>` : ""
  }. We'll be in touch with the joining link shortly.</p>
    <p class="actions"><a class="btn btn-secondary" href="/admin">Operator: open admin console &rarr;</a></p>
  </div>
</section>`;
  res.send(shell({ title: "You're registered — techwolf", body }));
});

// ============================================================
// ADMIN console — two tabs (Accounts | Market), ADR-0010
// ============================================================

// ---------- GET /admin → Accounts tab ----------
app.get("/admin", (req, res) => res.redirect("/admin/accounts"));
// Back-compat: the old standalone dashboard now lives in the Accounts tab.
app.get("/dashboard", (req, res) => res.redirect("/admin/accounts"));

// ---------- GET /admin/notifications — sales hand-off alerts (feedback 7) ----------
app.get("/admin/notifications", (req, res) => {
  const items = readNotifications(50);
  const list = items.length
    ? items
        .map((n) => {
          const when = n.ts ? new Date(n.ts).toLocaleString() : "";
          const rep = n.repId ? repById(n.repId) : null;
          const href = n.scope === "market" ? `/admin/market/${esc(n.slug)}` : `/admin/accounts/${esc(n.slug)}`;
          return `<a class="card notif-row" href="${href}">
        <div class="notif-icon">${n.type === "conversion" ? "🎯" : "🔔"}</div>
        <div><strong>${esc(n.title)}</strong>
          <p class="muted small" style="margin:.25rem 0 0">${esc(n.body)}</p>
          <p class="muted small" style="margin:.25rem 0 0">${rep ? `${esc(rep.name)} · ` : ""}${esc(when)}</p>
        </div>
      </a>`;
        })
        .join("")
    : `<div class="card empty"><p>No notifications yet.</p><p class="muted">A "Let's talk" conversion pings the assigned AE here.</p></div>`;
  const body = `<section class="panel">
    ${adminTabs("accounts")}
    <div class="panel-head">
      <div><h1>Notifications</h1><p class="muted small">Sales hand-off alerts — newest first. Opening this page marks them read.</p></div>
      <div class="action-row">${
        items.length
          ? `<form method="post" action="/admin/notifications/clear" onsubmit="return confirm('Clear all notifications? This cannot be undone.')"><button type="submit" class="btn btn-small" style="background:var(--red);color:#fff">Clear all</button></form>`
          : ""
      }</div>
    </div>
    <div class="notif-list">${list}</div>
  </section>`;
  res.send(shell({ title: "Notifications — Admin", body, activeNav: "admin" }));
  // Mark read AFTER rendering this view (so the just-arrived ones still show as the reason you came).
  try { markAllNotificationsRead(); } catch {}
});

// ---------- POST /admin/notifications/clear — reset all notifications ----------
app.post("/admin/notifications/clear", (req, res) => {
  try { clearNotifications(); } catch {}
  res.redirect("/admin/notifications");
});

// ---------- GET /admin/sales — sales workspace (assigned accounts) ----------
app.get("/admin/sales", (req, res) => {
  let subs = [];
  try { subs = listWithStatus(); } catch {}
  const rows = subs
    .map((s) => {
      const eng = accountEngagement(s.slug);
      let rep = s.assignedTo ? repById(s.assignedTo) : null;
      if (!rep && eng.converted) { try { rep = ensureAssigned(s.slug); } catch {} }
      return { s, eng, rep };
    })
    .sort((a, b) => Number(b.eng.converted) - Number(a.eng.converted) || b.eng.score - a.eng.score);

  const table = rows.length
    ? `<table class="data-table">
        <thead><tr><th>Account</th><th>Contact</th><th>Score</th><th>Band</th><th>Assigned AE</th><th>Stage</th><th></th></tr></thead>
        <tbody>${rows
          .map(({ s, eng, rep }) => {
            const contact = (s.contacts || [])[0] || {};
            return `<tr>
              <td><strong>${esc(s.company)}</strong><br><span class="muted small">${esc(s.sector || "")}</span></td>
              <td>${esc(contact.name || s.email || "—")}</td>
              <td class="num">${eng.score}</td>
              <td><span class="band-tag band-${eng.band.toLowerCase()}">${eng.band}</span></td>
              <td>${rep ? esc(rep.name) : `<span class="muted small">—</span>`}</td>
              <td>${eng.converted ? `<span class="band-tag band-strong">Converted</span>` : `<span class="muted small">Nurturing</span>`}</td>
              <td class="row-actions"><a class="btn btn-small" href="/admin/accounts/${esc(s.slug)}">Open &rarr;</a></td>
            </tr>`;
          })
          .join("")}</tbody>
      </table>`
    : `<div class="card empty"><p>No accounts yet.</p><p class="muted">Leads arrive here once marketing runs the flow and a lead converts.</p></div>`;

  const body = `<section class="panel">
    <div class="panel-head"><div><p class="eyebrow">Sales workspace</p><h1>My accounts</h1><p class="muted small">Hand-offs from marketing — converted leads first. Open one for the CRM record, the full communication history, and your next steps.</p></div></div>
    ${table}
    ${dashboardBlock("account", "/admin/accounts/learn", req.query.channel || "all")}
  </section>`;
  res.send(shell({ title: "Sales — Admin", body, refresh: true, activeNav: "admin" }));
});

// ============================================================
// ADMIN — ACCOUNTS tab
// ============================================================

// ---------- GET /admin/accounts — subscriptions + accounts dashboard ----------
app.get("/admin/accounts", (req, res) => {
  let subs = [];
  try {
    subs = listWithStatus();
  } catch {
    subs = [];
  }

  // Conversions per account → lazily assign an AE so the column reflects reality.
  const convByCo = {};
  try {
    for (const e of readEvents()) {
      if ((e.scope || "account") !== "account") continue;
      if (e.type === "lets_talk") convByCo[e.company] = (convByCo[e.company] || 0) + 1;
    }
  } catch {}

  let table;
  if (subs.length === 0) {
    table = `<div class="card empty">
      <p>No accounts yet.</p>
      <p class="muted">Register on the <a href="/">webinar page</a> to create the first one.</p>
    </div>`;
  } else {
    table = `<table class="data-table">
      <thead><tr><th>Account</th><th>Email</th><th>Source</th><th>Status</th><th>Assigned AE</th><th>Subscribed</th><th></th></tr></thead>
      <tbody>${subs
        .map((s) => {
          const when = s.subscribedAt ? new Date(s.subscribedAt).toLocaleString() : "—";
          let rep = s.assignedTo ? repById(s.assignedTo) : null;
          if (!rep && (convByCo[s.slug] || 0) > 0) { try { rep = ensureAssigned(s.slug); } catch {} }
          const assigned = rep ? `<span class="rep-chip">${esc(rep.name)}</span>` : `<span class="muted small">Unassigned</span>`;
          return `<tr>
          <td><strong>${esc(s.company)}</strong>${s.sector ? `<div class="muted small">${esc(s.sector)}</div>` : ""}</td>
          <td class="mono">${esc(s.email || "—")}</td>
          <td>${esc(s.webinar || "—")}</td>
          <td>${statusBadge(s.status)}</td>
          <td>${assigned}</td>
          <td class="mono small">${esc(when)}</td>
          <td class="row-actions" style="white-space:nowrap">
            <a class="btn btn-small" href="/admin/accounts/${esc(s.slug)}">Open &rarr;</a>
            <form method="post" action="/admin/accounts/${esc(s.slug)}/remove" style="display:inline" onsubmit="return confirm('Remove ${esc(s.company)} and its generated assets?')">
              <button type="submit" class="btn btn-small" style="background:var(--red);color:#fff">Remove</button>
            </form>
          </td>
        </tr>`;
        })
        .join("")}</tbody>
    </table>`;
  }

  const body = `
<section class="panel">
  ${adminTabs("accounts")}
  ${dashboardBlock("account", "/admin/accounts/learn", req.query.channel || "all")}
  <div class="panel-head" style="margin-top:2.75rem">
    <div>
      <h1>Accounts</h1>
    </div>
    <div class="action-row">
      ${
        subs.length
          ? `<form method="post" action="/admin/accounts/clean-all" style="display:inline" onsubmit="return confirm('Clean the slate? This removes ALL subscriptions, generated assets, and events. Cannot be undone.')"><button type="submit" class="btn btn-small" style="background:var(--red);color:#fff">Clean slate</button></form>`
          : ""
      }
    </div>
  </div>
  ${table}
</section>`;
  res.send(shell({ title: "Accounts — Admin", body, refresh: true, activeNav: "admin" }));
});

// ---------- accounts dashboard learn (all accounts) ----------
app.post("/admin/accounts/learn", (req, res) => {
  try {
    runLearn(null, "account");
  } catch {
    /* never crash */
  }
  res.redirect("/admin/accounts");
});

// ---------- account reset / clean-slate ----------
app.post("/admin/accounts/clean-all", (req, res) => {
  try {
    clearAllSubscriptions();
  } catch {}
  res.redirect("/admin/accounts");
});

// ---------- GET /admin/accounts/:slug — account cockpit ----------
app.get("/admin/accounts/:slug", (req, res) => {
  const slug = slugify(req.params.slug);
  const sub = getSubscriptionSafe(slug);
  const status = getStatusSafe(slug);
  const state = status.status || STATUS.SUBSCRIBED;
  const company = companyName(slug);
  const dir = paths.output(slug);

  const briefMd = readFileSafe(path.join(dir, "insight-brief.md"));
  const emailMd = readFileSafe(path.join(dir, "email.md"));
  const review = readJsonSafe(path.join(dir, "review.json"));
  const hasAssets = emailMd != null && review != null;
  const hasEml = existsSafe(path.join(dir, "email.eml"));

  // --- Sales-admin view: CRM + history + next steps (feedback). No marketing cockpit.
  if (req.role === "sales") {
    if (!sub) return res.redirect("/admin/sales");
    const eng = accountEngagement(slug);
    let rep = sub.assignedTo ? repById(sub.assignedTo) : null;
    if (!rep && eng.converted) { try { rep = ensureAssigned(slug); } catch {} }
    const market = marketForAccount(sub);
    const salesHead = `
    <div class="panel-head">
      <div>
        <p class="eyebrow"><a href="/admin/sales">Sales</a> / account</p>
        <h1>${esc(company)}</h1>
        <p class="muted small">${esc(sub.sector || "")}${sub.email ? ` &middot; ${esc(sub.email)}` : ""}</p>
      </div>
      ${eng.converted ? `<span class="band-tag band-${eng.band.toLowerCase()}">${eng.band} &middot; ${eng.score}</span>` : statusBadge(state)}
    </div>`;
    const lead = eng.converted || eng.band === "Strong"
      ? handoverCard(sub, rep, eng, market, slug)
      : `<div class="card notice">This account hasn't converted yet. It's assigned to you automatically the moment the lead clicks <strong>"Let's talk"</strong> on the landing page.</div>`;
    const salesBody = `<section class="panel">
      ${salesHead}
      ${lead}
      ${eng.converted ? salesNextSteps(sub, rep, market, slug) : ""}
      ${communicationHistory(slug, sub, status, eng)}
      ${contactCard(sub, rep)}
      ${engagementCard(slug, eng)}
      ${sectorContextCard(market)}
    </section>`;
    return res.send(shell({ title: `${company} — Sales`, body: salesBody, activeNav: "admin" }));
  }

  const base = `/admin/accounts/${esc(slug)}`;
  const info = phaseInfo(state, "account");

  // Which phases the operator can open right now, and which one we're viewing.
  const viewable = [];
  if (briefMd != null || info.loading) viewable.push("analysis");
  if (hasAssets || info.building) viewable.push("assets"); // Assets is reachable while it builds
  if (info.reached >= 2) viewable.push("publish");
  if (viewable.length === 0) viewable.push("analysis");
  // Default to the current phase (so "create assets" lands on the Assets build screen);
  // the brief stays one click away on the Analysis step.
  let viewing = info.current;
  if (req.query.step && viewable.includes(req.query.step)) viewing = req.query.step;

  const head = `
  <div class="panel-head">
    <div>
      <p class="eyebrow"><a href="/admin/accounts">Accounts</a> / cockpit</p>
      <h1>${esc(company)}</h1>
      <p class="muted small">${esc(sub?.email || "")} &middot; ${esc(sub?.webinar || "")}</p>
    </div>
    ${state === STATUS.ERROR ? statusBadge(state) : topChip(state, info)}
  </div>
  ${phaseNav(base, info.current, viewing, viewable)}`;

  let panel;
  if (state === STATUS.ERROR) {
    const job = status.job === "assets" ? "assets" : "analyse";
    const retryAction = job === "assets" ? `${base}/create-assets` : `${base}/retry-analyse`;
    panel = `<div class="card card-error">
      <h2>Something went wrong</h2>
      <p class="error">${esc(status.error || "Unknown error.")}</p>
      <form method="post" action="${retryAction}"><button type="submit" class="btn">Retry ${esc(job)}</button></form>
    </div>`;
  } else if (viewing === "publish") {
    panel = publishPanel(slug, company, sub, status, hasEml);
  } else if (viewing === "assets") {
    panel = info.building
      ? waitingCard("Building the Asset Pack", "asset-account is writing the nurture email and the branded landing page, then running the tone-review gate.")
      : hasAssets
      ? assetReviewPanel(slug, company, emailMd, review, { readOnly: state !== STATUS.ASSETS_READY })
      : waitingCard("Finishing the Asset Pack", "Writing the email, landing page, and review.");
  } else {
    // analysis phase
    if (info.loading) {
      panel =
        waitingCard("Analysing the account", "analyse-account is fetching Work Intelligence and reading the Market Intelligence file, then writing the Insight Brief.") +
        cadence("Trigger-based — started automatically on webinar signup.");
    } else if (briefMd != null) {
      const showApprove = state === STATUS.ANALYSED;
      const buildNote = info.building
        ? `<div class="card notice"><span class="chip-spin"></span> Building the Asset Pack from this brief — this view refreshes automatically.</div>`
        : "";
      panel = `${buildNote}<div class="card brief-card">
      <h2>Insight Brief</h2>
      <p class="muted">The Market + Work Intelligence sources combined into one read${showApprove ? " — review, then approve to start asset creation" : "."}</p>
      <div class="prose">${marked.parse(briefMd)}</div>
    </div>
    ${showApprove ? `<form method="post" action="${base}/create-assets" class="approve-form"><button type="submit" class="btn btn-pill">Approve brief &amp; create assets</button></form>${cadence("Trigger-based — asset generation (email + landing page) runs in the background via the claude CLI (~2–3 min).")}` : ""}`;
    } else {
      panel = waitingCard("Analysing the account", "Writing the Insight Brief.");
    }
  }

  const refresh = info.loading || info.building;
  const resetControl = `<form method="post" action="${base}/remove" style="margin-top:1.25rem" onsubmit="return confirm('Remove ${esc(company)} and its generated assets, then start over?')">
    <button type="submit" class="btn btn-small" style="background:var(--red);color:#fff">Remove this account (reset)</button>
    ${cadence("Clears the subscription, assets, and events for a clean re-test. Keeps the cached Higgsfield base.")}
  </form>`;
  // The "how this was generated" skill context is ALWAYS shown (even while loading),
  // so it can be walked through live. The CRM/account-record is sales-only (feedback 1).
  const skillForPhase = viewing === "analysis" ? "analyse-account" : "asset-account";
  const body = `<section class="panel">${head}${panel}${resetControl}${skillContext(skillForPhase)}</section>`;
  res.send(shell({ title: `${company} — Admin`, body, refresh, activeNav: "admin" }));
});

function assetReviewPanel(slug, company, emailMd, review, opts = {}) {
  const dir = paths.output(slug);
  const pageUrl = `/account/${esc(slug)}`;
  const imgTag = existsSafe(path.join(dir, "account-image.png"))
    ? `<img class="account-hero-image" style="display:block;width:100%;max-width:640px;margin:14px 0;border-radius:14px" src="/output/${encodeURIComponent(slug)}/account-image.png" alt="${esc(company)} — Work Intelligence">`
    : "";

  const seoTab = {
    label: "SEO / Landing page",
    html: `<div class="card">
        <h2>Landing page</h2>
        <p class="muted">The branded account page carrying the three-layer analysis.</p>
        ${imgTag}
        <p><a class="btn btn-secondary" href="${pageUrl}" target="_blank" rel="noopener">Preview landing page &rarr;</a></p>
      </div>
      ${seoCard(dir, `http://localhost:${PORT}/account/${slug}`)}`,
  };
  const emailTab =
    emailMd != null
      ? { label: "Email", html: `<div class="card"><h2>Nurture email</h2><div class="prose email-preview">${marked.parse(emailMd)}</div></div>` }
      : null;

  const actions = opts.readOnly
    ? `<p class="muted small">Approved — assets locked. Open the <strong>Publish</strong> step to send the email.</p>`
    : `<div class="action-row">
        <form method="post" action="/admin/accounts/${esc(slug)}/approve"><button type="submit" class="btn btn-pill">Approve &amp; publish</button></form>
        <form method="post" action="/admin/accounts/${esc(slug)}/reject"><button type="submit" class="btn btn-secondary">Disapprove (rebuild)</button></form>
      </div>
      ${cadence("Manual gate — approving prepares the email (you press send, ADR-0002). Disapprove re-runs asset generation.")}`;

  return `${tabset([seoTab, emailTab])}
  ${reviewCard(review, "Email")}
  ${actions}`;
}

function publishPanel(slug, company, sub, status, hasEml) {
  const recipient = status.to || sub?.email || "";
  const result = (() => {
    try {
      return buildEmail({ company, to: recipient || undefined, port: PORT });
    } catch {
      return null;
    }
  })();

  const to = result?.to || recipient || "—";
  const subject = result?.subject || `A quick read on ${company}`;
  const accountLink =
    result?.accountLink ||
    `http://localhost:${PORT}/account/${slug}?utm_source=email&utm_medium=nurture&utm_campaign=${slug}-acquisition&utm_content=wi-score-link`;
  const gmail = result?.gmail;
  const mailto = result?.mailto;
  const emlReady = hasEml || existsSafe(path.join(paths.output(slug), "email.eml"));

  return `<div class="card notice">
    <strong>You press send.</strong> The engine prepares the email; a human transmits it (ADR-0002).
    Nothing is sent automatically.
  </div>
  ${cadence("Manual job — publishing prepares the email; the AI never transmits it.")}
  <div class="card">
    <h2>Ready-to-send email</h2>
    <p class="kv"><span>To</span><code>${esc(to)}</code></p>
    <p class="kv"><span>Subject</span><code>${esc(subject)}</code></p>
    <div class="action-row">
      ${gmail ? `<a class="btn btn-pill" href="${esc(gmail)}" target="_blank" rel="noopener">Open in Gmail</a>` : ""}
      ${mailto ? `<a class="btn btn-secondary" href="${esc(mailto)}">Open in mail client</a>` : ""}
      ${
        emlReady
          ? `<a class="btn btn-secondary" href="/output/${esc(slug)}/email.eml" download>Download .eml</a>`
          : `<span class="muted small">No email.eml on disk.</span>`
      }
    </div>
    <p class="muted small">"Open in Gmail" prefills the full email <em>copy</em>, from your logged-in Gmail (<code>thomas.cortebeeck93@gmail.com</code>). Gmail compose can't carry the inline image — for the rich version with the image, <strong>Download .eml</strong> and open it in your mail client.</p>
  </div>
  <div class="card">
    <h2>Account link</h2>
    <p class="muted">Carries the traffic-source UTM the "Let's talk" conversion inherits unchanged.</p>
    <p class="kv"><span>URL</span><code class="break">${esc(accountLink)}</code></p>
    <p><a class="btn btn-secondary" href="/account/${esc(slug)}" target="_blank" rel="noopener">Open landing page &rarr;</a></p>
  </div>`;
}

// ---------- POST /admin/accounts/:slug/create-assets ----------
app.post("/admin/accounts/:slug/create-assets", (req, res) => {
  const slug = slugify(req.params.slug);
  const company = companyName(slug);
  try {
    runAssets(slug, company);
  } catch {
    setStatusSafe(slug, STATUS.ERROR, { error: "Could not start asset generation.", job: "assets" });
  }
  res.redirect(`/admin/accounts/${slug}?step=assets`);
});

// ---------- account manual learn (one account) ----------
app.post("/admin/accounts/:slug/learn", (req, res) => {
  const slug = slugify(req.params.slug);
  try {
    runLearn(slug, "account");
  } catch {
    // never crash; the cockpit just shows no summary
  }
  res.redirect(`/admin/accounts/${slug}`);
});

// ---------- account reset: remove one account ----------
app.post("/admin/accounts/:slug/remove", (req, res) => {
  const slug = slugify(req.params.slug);
  try {
    removeSubscription(slug);
  } catch {}
  res.redirect("/admin/accounts");
});

// ---------- account retry analyse (error recovery) ----------
app.post("/admin/accounts/:slug/retry-analyse", (req, res) => {
  const slug = slugify(req.params.slug);
  const company = companyName(slug);
  try {
    runAnalyse(slug, company);
  } catch {
    setStatusSafe(slug, STATUS.ERROR, { error: "Could not restart analysis.", job: "analyse" });
  }
  res.redirect(`/admin/accounts/${slug}`);
});

// ---------- POST /admin/accounts/:slug/approve ----------
app.post("/admin/accounts/:slug/approve", (req, res) => {
  const slug = slugify(req.params.slug);
  const company = companyName(slug);
  try {
    const dir = paths.output(slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "approved.json"),
      JSON.stringify({ approvedAt: new Date().toISOString() }, null, 2),
      "utf8"
    );
    const result = buildEmail({ company, port: PORT }); // PREPARES the email (ADR-0002), never sends.
    setStatusSafe(slug, STATUS.PUBLISHED, { to: result?.to });
  } catch (err) {
    return res.status(500).send(
      shell({
        title: "Error",
        body: `<section class="panel"><div class="card"><p class="error">Approve failed: ${esc(
          err.message
        )}</p></div></section>`,
      })
    );
  }
  res.redirect(`/admin/accounts/${slug}`);
});

// ---------- POST /admin/accounts/:slug/reject ----------
app.post("/admin/accounts/:slug/reject", (req, res) => {
  const slug = slugify(req.params.slug);
  setStatusSafe(slug, STATUS.ANALYSED, { job: "analyse" });
  res.redirect(`/admin/accounts/${slug}`);
});

function setStatusSafe(slug, status, extra) {
  try {
    setStatus(slug, status, extra);
  } catch {
    /* ignore */
  }
}

function setMarketStatusSafe(slug, status, extra) {
  try {
    setMarketStatus(slug, status, extra);
  } catch {
    /* ignore */
  }
}

// ============================================================
// ADMIN — MARKET tab (mirrors Accounts), ADR-0010
// ============================================================

// ---------- GET /admin/market — markets list + market dashboard ----------
app.get("/admin/market", (req, res) => {
  let markets = [];
  try {
    markets = listMarketsWithStatus();
  } catch {
    markets = [];
  }

  let table;
  if (markets.length === 0) {
    table = `<div class="card empty">
      <p>No markets discovered yet.</p>
      <p class="muted">Add a <code>data/&lt;sector&gt;-market-intelligence.md</code> file to register one.</p>
    </div>`;
  } else {
    table = `<table class="data-table market-table">
      <thead><tr><th>Market</th><th>Region</th><th>Status</th><th></th></tr></thead>
      <tbody>${markets
        .map((m) => {
          return `<tr>
          <td><strong>${esc(m.label || m.slug)}</strong></td>
          <td>${esc(m.region || "—")}</td>
          <td>${statusBadge(m.status)}</td>
          <td class="row-actions" style="white-space:nowrap">
            <form method="post" action="/admin/market/${esc(m.slug)}/analyse" style="display:inline">
              <button type="submit" class="btn btn-small">Analyse</button>
            </form>
            <a class="btn btn-small" href="/admin/market/${esc(m.slug)}">Open &rarr;</a>
            <form method="post" action="/admin/market/${esc(m.slug)}/reset" style="display:inline" onsubmit="return confirm('Reset ${esc(m.label || m.slug)} and its generated assets?')">
              <button type="submit" class="btn btn-small" style="background:var(--red);color:#fff">Reset</button>
            </form>
          </td>
        </tr>`;
        })
        .join("")}</tbody>
    </table>`;
  }

  const body = `
<section class="panel">
  ${adminTabs("market")}
  ${dashboardBlock("market", "/admin/market/learn", req.query.channel || "all")}
  <div class="panel-head" style="margin-top:2.75rem">
    <div>
      <h1>Markets</h1>
      <p class="muted small">Sector radars from Market Intelligence &rarr; landing page + LinkedIn post + Google Ads.</p>
    </div>
  </div>
  ${table}
</section>`;
  res.send(shell({ title: "Market — Admin", body, refresh: true, activeNav: "admin" }));
});

// ---------- market dashboard learn (all markets) ----------
app.post("/admin/market/learn", (req, res) => {
  try {
    runLearn(null, "market");
  } catch {
    /* never crash */
  }
  res.redirect("/admin/market");
});

// ---------- GET /admin/market/:slug — market cockpit ----------
app.get("/admin/market/:slug", (req, res) => {
  const slug = slugify(req.params.slug);
  const status = getMarketStatusSafe(slug);
  const state = status.status || STATUS.QUEUED;
  const label = marketLabel(slug);
  const market = getMarketSafe(slug);
  const dir = paths.marketOutput(slug);

  const briefMd = readFileSafe(path.join(dir, "market-brief.md"));
  const postMd = readFileSafe(path.join(dir, "linkedin-post.md"));
  const review = readJsonSafe(path.join(dir, "review.json"));
  const hasImage = existsSafe(path.join(dir, "market-image.png"));
  const imgTag = hasImage
    ? `<img class="account-hero-image" style="display:block;width:100%;max-width:780px;margin:18px 0 0;border-radius:14px" src="/output/market/${encodeURIComponent(slug)}/market-image.png" alt="${esc(label)} — market read">`
    : "";

  const base = `/admin/market/${esc(slug)}`;
  const info = phaseInfo(state, "market");
  const hasMktAssets = review != null && (postMd != null || existsSafe(path.join(dir, "landing-page.html")));

  const viewable = [];
  if (briefMd != null || info.loading || state === STATUS.QUEUED) viewable.push("analysis");
  if (hasMktAssets || info.building) viewable.push("assets"); // Assets is reachable while it builds
  if (info.reached >= 2) viewable.push("publish");
  if (viewable.length === 0) viewable.push("analysis");
  let viewing = info.current;
  if (req.query.step && viewable.includes(req.query.step)) viewing = req.query.step;

  const head = `
  <div class="panel-head">
    <div>
      <p class="eyebrow"><a href="/admin/market">Market</a> / cockpit</p>
      <h1>${esc(label)}</h1>
      <p class="muted small">${esc(market?.region || "")}${market?.sector ? ` &middot; ${esc(market.sector)}` : ""}</p>
    </div>
    ${state === STATUS.ERROR ? statusBadge(state) : topChip(state, info)}
  </div>
  ${phaseNav(base, info.current, viewing, viewable)}`;

  let panel;
  if (state === STATUS.ERROR) {
    panel = `<div class="card card-error">
      <h2>Something went wrong</h2>
      <p class="error">${esc(status.error || "Unknown error.")}</p>
      <form method="post" action="${base}/analyse"><button type="submit" class="btn">Retry analyse</button></form>
    </div>`;
  } else if (viewing === "publish") {
    panel = marketPublishPanel(slug, label, postMd, imgTag);
  } else if (viewing === "assets") {
    panel = info.building
      ? waitingCard("Building the Market Asset Pack", "asset-market is writing the branded sector landing page, the LinkedIn post, and the Google Ads keyword plan, then running the tone-review gate.")
      : hasMktAssets
      ? marketAssetReviewPanel(slug, label, postMd, review, imgTag, { readOnly: state !== STATUS.ASSETS_READY })
      : waitingCard("Finishing the Market Asset Pack", "Writing the landing page, post, keywords, and review.");
  } else {
    // analysis phase
    if (state === STATUS.QUEUED) {
      panel = `<div class="card">
        <h2>Ready to analyse</h2>
        <p class="muted">This market is discovered from its Market Intelligence file but not yet analysed. Run the analysis to write the Market Insight Brief.</p>
        <form method="post" action="${base}/analyse" class="approve-form"><button type="submit" class="btn btn-pill">Analyse</button></form>
        ${cadence("Trigger-based — markets are 1:many and operator-driven (no acquisition trigger).")}
      </div>`;
    } else if (info.loading) {
      panel = waitingCard("Analysing the market", "analyse-market is reading the Market Intelligence file and writing the Market Insight Brief.");
    } else if (briefMd != null) {
      const showApprove = state === STATUS.ANALYSED;
      const buildNote = info.building
        ? `<div class="card notice"><span class="chip-spin"></span> Building the Market Asset Pack from this brief — this view refreshes automatically.</div>`
        : "";
      panel = `${buildNote}<div class="card brief-card">
        <h2>Market Insight Brief</h2>
        <p class="muted">The most interesting, publishable insights from the Market Intelligence file${showApprove ? " — review, then approve to start asset creation" : "."}</p>
        <div class="prose">${marked.parse(briefMd)}</div>
      </div>
      ${showApprove ? `<form method="post" action="${base}/create-assets" class="approve-form"><button type="submit" class="btn btn-pill">Approve brief &amp; create assets</button></form>${cadence("Trigger-based — asset generation (landing page + LinkedIn post + Google Ads keywords) runs in the background via the claude CLI (~2–3 min).")}` : ""}`;
    } else {
      panel = waitingCard("Analysing the market", "Writing the Market Insight Brief.");
    }
  }

  const refresh = info.loading || info.building;
  const resetControl = `<form method="post" action="${base}/reset" style="margin-top:1.25rem" onsubmit="return confirm('Reset ${esc(label)} and its generated assets, then start over?')">
    <button type="submit" class="btn btn-small" style="background:var(--red);color:#fff">Remove this market (reset)</button>
    ${cadence("Clears the generated assets, status, and events for a clean re-test. Keeps the cached Higgsfield base.")}
  </form>`;
  const skillForPhase = viewing === "analysis" ? "analyse-market" : "asset-market";
  const body = `<section class="panel">${head}${panel}${resetControl}${skillContext(skillForPhase)}</section>`;
  res.send(shell({ title: `${label} — Market`, body, refresh, activeNav: "admin" }));
});

function marketAssetReviewPanel(slug, label, postMd, review, imgTag, opts = {}) {
  const dir = paths.marketOutput(slug);
  const pageUrl = `/market/${esc(slug)}`;
  const fullPageUrl = `http://localhost:${PORT}/market/${slug}`;

  const seoTab = {
    label: "SEO / Landing page",
    html: `<div class="card">
        <h2>Landing page</h2>
        <p class="muted">The branded sector page the LinkedIn post and ads link to.</p>
        ${imgTag}
        <p style="margin-top:14px"><a class="btn btn-secondary" href="${pageUrl}" target="_blank" rel="noopener">Preview landing page &rarr;</a></p>
      </div>
      ${seoCard(dir, fullPageUrl)}`,
  };
  const liTab =
    postMd != null
      ? { label: "LinkedIn", html: `<div class="card"><h2>LinkedIn post</h2>${imgTag}<div class="prose email-preview">${marked.parse(postMd)}</div></div>` }
      : null;
  const adsTab = keywordsTab(dir, fullPageUrl);

  const actions = opts.readOnly
    ? `<p class="muted small">Approved — assets locked. Open the <strong>Publish</strong> step to post to LinkedIn.</p>`
    : `<div class="action-row">
        <form method="post" action="/admin/market/${esc(slug)}/approve"><button type="submit" class="btn btn-pill">Approve &amp; publish</button></form>
        <form method="post" action="/admin/market/${esc(slug)}/reject"><button type="submit" class="btn btn-secondary">Disapprove (rebuild)</button></form>
      </div>
      ${cadence("Manual gate — approving publishes the page and prepares the LinkedIn post + ads (you post them). Disapprove returns to the brief.")}`;

  return `${tabset([seoTab, liTab, adsTab])}
  ${reviewCard(review, "LinkedIn & Google Ads")}
  ${actions}`;
}

function marketPublishPanel(slug, label, postMd, imgTag) {
  const dir = paths.marketOutput(slug);
  const kw = readJsonSafe(path.join(dir, "keywords.json"));
  const campaign = kw?.campaign || `${slug}-radar`;
  const adGroups = Array.isArray(kw?.adGroups) ? kw.adGroups : [];
  const kwCount = adGroups.reduce((n, g) => n + (g.keywords?.length || 0), 0);
  const googleAdsCard = kw
    ? `<div class="card">
        <h2>Google Ads — ready to launch</h2>
        <p class="muted">The keyword plan from asset generation, ready to push into a search campaign.</p>
        <p class="kv"><span>Campaign</span><code>${esc(campaign)}</code></p>
        <p class="kv"><span>Plan</span><span>${adGroups.length} ad groups · ${kwCount} keywords · ${adGroups.length} responsive ads</span></p>
        <div class="action-row">
          <a class="btn btn-google" href="https://ads.google.com/aw/campaigns/new" target="_blank" rel="noopener">Publish to Google Ads</a>
        </div>
        <p class="muted small">Demo button — opens Google Ads. Review the keyword plan on the Assets &rarr; Google Ads tab; the engine never auto-launches spend.</p>
      </div>`
    : "";
  return `<div class="card notice">
    <strong>You publish these.</strong> The engine drafts the LinkedIn post (with image), the page, and the Google Ads
    plan; a human publishes (no automated posting or ad spend). The landing page is already live.
  </div>
  ${cadence("Manual job — the AI never posts to LinkedIn.")}
  <div class="card">
    <h2>Landing page — LIVE</h2>
    <p class="muted">The branded sector page is live and ready to receive traffic.</p>
    ${imgTag}
    <p class="kv" style="margin-top:14px"><span>URL</span><code class="break">http://localhost:${PORT}/market/${esc(slug)}</code></p>
    <p><a class="btn btn-secondary" href="/market/${esc(slug)}" target="_blank" rel="noopener">Open landing page &rarr;</a></p>
  </div>
  <div class="card">
    <h2>LinkedIn post — ready to publish</h2>
    <p class="muted">Copy this and post it. The post links to the live landing page above.</p>
    <p class="kv"><span>Campaign</span><code>${esc(campaign)}</code></p>
    ${imgTag}
    ${postMd != null ? `<div class="prose email-preview">${marked.parse(postMd)}</div>` : `<p class="muted">No LinkedIn post on disk.</p>`}
    <div class="action-row">
      <a class="btn btn-linkedin" href="https://www.linkedin.com/feed/?shareActive=true" target="_blank" rel="noopener">Publish to LinkedIn</a>
    </div>
    <p class="muted small">Demo button — opens LinkedIn's composer so you paste &amp; publish (and attach the image above). The engine never auto-posts.</p>
  </div>
  ${googleAdsCard}`;
}

// ---------- POST /admin/market/:slug/analyse ----------
app.post("/admin/market/:slug/analyse", (req, res) => {
  const slug = slugify(req.params.slug);
  const label = marketLabel(slug);
  try {
    runAnalyseMarket(slug, label);
  } catch {
    setMarketStatusSafe(slug, STATUS.ERROR, { error: "Could not start market analysis.", job: "analyse" });
  }
  res.redirect(`/admin/market/${slug}`);
});

// ---------- POST /admin/market/:slug/create-assets ----------
app.post("/admin/market/:slug/create-assets", (req, res) => {
  const slug = slugify(req.params.slug);
  const label = marketLabel(slug);
  try {
    runAssetsMarket(slug, label);
  } catch {
    setMarketStatusSafe(slug, STATUS.ERROR, { error: "Could not start market asset generation.", job: "assets" });
  }
  res.redirect(`/admin/market/${slug}?step=assets`);
});

// ---------- POST /admin/market/:slug/approve ----------
app.post("/admin/market/:slug/approve", (req, res) => {
  const slug = slugify(req.params.slug);
  try {
    const dir = paths.marketOutput(slug);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "approved.json"),
      JSON.stringify({ approvedAt: new Date().toISOString() }, null, 2),
      "utf8"
    );
    setMarketStatusSafe(slug, STATUS.PUBLISHED);
  } catch (err) {
    return res.status(500).send(
      shell({
        title: "Error",
        body: `<section class="panel"><div class="card"><p class="error">Approve failed: ${esc(
          err.message
        )}</p></div></section>`,
      })
    );
  }
  res.redirect(`/admin/market/${slug}`);
});

// ---------- POST /admin/market/:slug/reject ----------
app.post("/admin/market/:slug/reject", (req, res) => {
  const slug = slugify(req.params.slug);
  setMarketStatusSafe(slug, STATUS.ANALYSED, { job: "analyse" });
  res.redirect(`/admin/market/${slug}`);
});

// ---------- market manual learn (one market) ----------
app.post("/admin/market/:slug/learn", (req, res) => {
  const slug = slugify(req.params.slug);
  try {
    runLearn(slug, "market");
  } catch {
    // never crash
  }
  res.redirect(`/admin/market/${slug}`);
});

// ---------- POST /admin/market/:slug/reset ----------
app.post("/admin/market/:slug/reset", (req, res) => {
  const slug = slugify(req.params.slug);
  try {
    resetMarket(slug);
  } catch {}
  res.redirect("/admin/market");
});

// ============================================================
// ACCOUNT LANDING + capture (Activation)
// ============================================================

// ---------- GET /account/:slug ----------
app.get("/account/:slug", (req, res) => {
  const slug = slugify(req.params.slug);
  const company = companyName(slug);
  const dir = paths.output(slug);

  const utm = {
    utm_source: req.query.utm_source || "",
    utm_medium: req.query.utm_medium || "",
    utm_campaign: req.query.utm_campaign || "",
    utm_content: req.query.utm_content || "",
    utm_term: req.query.utm_term || "",
  };
  const referrer = req.get("referer") || req.get("referrer") || null;

  try {
    appendEvent({ type: "page_view", scope: "account", company: slug, utm, referrer, weight: accountWeight(getSubscriptionSafe(slug)), seniority: getSubscriptionSafe(slug)?.seniority });
  } catch {
    // never crash the page on an event-write failure
  }

  const visitId = crypto.randomUUID();
  const hiddenUtm = Object.entries(utm)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("\n      ");

  const letsTalk = `
  <section class="lets-talk-cta">
    <p class="eyebrow">The reason to talk</p>
    <h2>Schedule a call</h2>
    <p class="subcopy">Fifteen minutes on what your Work Intelligence score means for the roles you're scaling.</p>
    <form method="post" action="/lets-talk/${esc(slug)}" class="lets-talk-form">
      ${hiddenUtm}
      <input type="hidden" name="visitId" value="${esc(visitId)}">
      <button type="submit" class="btn btn-pill btn-lg">Let's talk</button>
    </form>
  </section>`;

  // Hero data-in-image (PNG composited by asset-account), shown if present.
  const accountImg = existsSafe(path.join(dir, "account-image.png"))
    ? `<img class="account-hero-image" style="display:block;width:100%;max-width:780px;margin:28px 0 0;border-radius:14px" src="/output/${encodeURIComponent(slug)}/account-image.png" alt="${esc(company)} — Work Intelligence">`
    : "";

  const customHtml = readFileSafe(path.join(dir, "account-page.html"));
  let body;
  if (customHtml != null) {
    body = `
  <section class="account-hero">
    <p class="eyebrow">Account read</p>
    <h1>${esc(company)}</h1>
    <p class="subcopy">Where AI is reshaping the work — and the one question worth a conversation.</p>
    ${accountImg}
  </section>
  <section class="layer-cards">${customHtml}</section>
  ${letsTalk}`;
  } else {
    body = `
  <section class="account-hero">
    <p class="eyebrow">Account read</p>
    <h1>${esc(company)}</h1>
    <p class="subcopy">A short, account-specific read on where AI is reshaping the work.</p>
    ${accountImg}
  </section>
  ${letsTalk}`;
  }
  res.send(shell({ title: `${company} — your account read`, body, head: seoHead(dir, `http://localhost:${PORT}/account/${slug}`) }));
});

// ---------- POST /lets-talk/:slug ----------
app.post("/lets-talk/:slug", (req, res) => {
  const slug = slugify(req.params.slug);
  const company = companyName(slug);
  const utm = {
    utm_source: req.body.utm_source || "",
    utm_medium: req.body.utm_medium || "",
    utm_campaign: req.body.utm_campaign || "",
    utm_content: req.body.utm_content || "",
    utm_term: req.body.utm_term || "",
  };
  try {
    appendEvent({ type: "lets_talk", scope: "account", company: slug, utm, visitId: req.body.visitId || null, weight: accountWeight(getSubscriptionSafe(slug)), seniority: getSubscriptionSafe(slug)?.seniority });
    notifyConversion({ slug, company, scope: "account" }); // assign an AE + notify them
  } catch {
    // swallow — thank-you still shows
  }

  const body = `
<section class="confirm">
  <div class="card confirm-card">
    <p class="eyebrow">Your call is scheduled</p>
    <h1>Talk soon.</h1>
    <p class="subcopy">We'll be in touch about ${esc(company)} shortly. This is the highest-value
    engagement signal — Activation — and it's now recorded.</p>
    <p class="actions"><a class="btn btn-secondary" href="/admin/accounts">See it on the dashboard &rarr;</a></p>
  </div>
</section>`;
  res.send(shell({ title: "Talk soon — techwolf", body }));
});

// ============================================================
// MARKET LANDING + capture (Activation), ADR-0010
// ============================================================

// ---------- GET /market/:slug ----------
app.get("/market/:slug", (req, res) => {
  const slug = slugify(req.params.slug);
  const label = marketLabel(slug);
  const dir = paths.marketOutput(slug);

  const utm = {
    utm_source: req.query.utm_source || "",
    utm_medium: req.query.utm_medium || "",
    utm_campaign: req.query.utm_campaign || "",
    utm_content: req.query.utm_content || "",
    utm_term: req.query.utm_term || "",
  };
  const referrer = req.get("referer") || req.get("referrer") || null;

  try {
    appendEvent({ type: "page_view", scope: "market", company: slug, utm, referrer });
  } catch {
    // never crash the page on an event-write failure
  }

  const visitId = crypto.randomUUID();
  const hiddenUtm = Object.entries(utm)
    .map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`)
    .join("\n      ");

  const letsTalk = `
  <section class="lets-talk-cta">
    <p class="eyebrow">The reason to talk</p>
    <h2>Talk to us</h2>
    <p class="subcopy">Fifteen minutes on what this means for your workforce — and the one question only your own data can answer.</p>
    <form method="post" action="/market/${esc(slug)}/lets-talk" class="lets-talk-form">
      ${hiddenUtm}
      <input type="hidden" name="visitId" value="${esc(visitId)}">
      <button type="submit" class="btn btn-pill btn-lg">Let's talk</button>
    </form>
  </section>`;

  const marketImg = existsSafe(path.join(dir, "market-image.png"))
    ? `<img class="account-hero-image" style="display:block;width:100%;max-width:780px;margin:28px 0 0;border-radius:14px" src="/output/market/${encodeURIComponent(slug)}/market-image.png" alt="${esc(label)} — market read">`
    : "";

  const customHtml = readFileSafe(path.join(dir, "landing-page.html"));
  let body;
  if (customHtml != null) {
    body = `
  <section class="account-hero">
    <p class="eyebrow">Market read</p>
    <h1>${esc(label)}</h1>
    <p class="subcopy">Where the market is moving — and what AI is doing to the work.</p>
    ${marketImg}
  </section>
  <section class="layer-cards">${customHtml}</section>
  ${letsTalk}`;
  } else {
    body = `
  <section class="account-hero">
    <p class="eyebrow">Market read</p>
    <h1>${esc(label)}</h1>
    <p class="subcopy">A short, sector-specific read on where the market is moving and what AI is doing to the work.</p>
    ${marketImg}
  </section>
  ${letsTalk}`;
  }
  res.send(shell({ title: `${label} — market read`, body, head: seoHead(dir, `http://localhost:${PORT}/market/${slug}`) }));
});

// ---------- POST /market/:slug/lets-talk ----------
app.post("/market/:slug/lets-talk", (req, res) => {
  const slug = slugify(req.params.slug);
  const label = marketLabel(slug);
  const utm = {
    utm_source: req.body.utm_source || "",
    utm_medium: req.body.utm_medium || "",
    utm_campaign: req.body.utm_campaign || "",
    utm_content: req.body.utm_content || "",
    utm_term: req.body.utm_term || "",
  };
  try {
    appendEvent({ type: "lets_talk", scope: "market", company: slug, utm, visitId: req.body.visitId || null });
    notifyConversion({ slug, company: label, scope: "market" });
  } catch {
    // swallow — thank-you still shows
  }

  const body = `
<section class="confirm">
  <div class="card confirm-card">
    <p class="eyebrow">Your call is scheduled</p>
    <h1>Talk soon.</h1>
    <p class="subcopy">We'll be in touch about the ${esc(label)} market shortly. This is the highest-value
    engagement signal — Activation — and it's now recorded.</p>
    <p class="actions"><a class="btn btn-secondary" href="/admin/market">See it on the dashboard &rarr;</a></p>
  </div>
</section>`;
  res.send(shell({ title: "Talk soon — techwolf", body }));
});

app.listen(PORT, () => {
  console.log(`techwolf interface on http://localhost:${PORT}`);
});
