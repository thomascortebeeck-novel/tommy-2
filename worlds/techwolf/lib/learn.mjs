// Shared learn logic (deterministic — no model call). Per ADR-0009.
// Reads captured Events, computes the activation signal + attribution per account,
// and writes output/<slug>/learn-summary.md. Used by scripts/learn.mjs (cron/CLI)
// and the admin "Run learn" button.
import fs from "node:fs";
import path from "node:path";
import { paths, ensureDir } from "./paths.mjs";
import { readEvents, bandFor } from "./store.mjs";
import { listWithStatus } from "./subscriptions.mjs";
import { listMarketsWithStatus } from "./markets.mjs";

// Deterministic, honest per-channel advice (feedback h). Channels by scope:
// account = SEO + Email; market = SEO + LinkedIn + Google Ads.
function adviceByChannel(scope, { pageViews, conversions, attribution, topSources }) {
  const liveLinkedIn = topSources.some(([c]) => /linkedin/i.test(c));
  const lines = ["## Advice by channel", ""];
  lines.push(
    `- **SEO / landing page:** ${
      pageViews > 0
        ? `${pageViews} visit(s) captured — keep the meta title + description tight around the lead stat so the search snippet holds its click-through.`
        : "no visits yet — lead the meta description with the single standout number so the snippet earns the click; make sure the H1 mirrors the title tag."
    }`
  );
  if (scope === "market") {
    lines.push(
      `- **LinkedIn:** ${
        liveLinkedIn
          ? "the post is driving clicks — repost the best-performing stat as a standalone hook and tag the sector."
          : "not converting yet — open the first line with the most surprising number; a strong hook out-pulls a long post."
      }`
    );
    lines.push(
      `- **Google Ads:** point exact-match keywords at the highest-intent ad group, route the ad to this sector landing page, and mirror the ad headline to the page H1 to lift Quality Score.`
    );
  } else {
    lines.push(
      `- **Email:** ${
        conversions > 0
          ? `the "${attribution}" link converted — lead the next send with that angle and keep cadence so the score doesn't decay (~1/3 per month).`
          : pageViews > 0
          ? "visits but no reply — strengthen the Let's-talk CTA and the skills-gap hook in the close."
          : "no engagement yet — the email may be unsent or unopened; check the send and the subject line."
      }`
    );
  }
  return lines.join("\n");
}

/** Run learn for one slug (or all in scope if slug is falsy). scope = "account" | "market". */
export function runLearn(slug = null, scope = "account") {
  const all = readEvents();
  const bySlug = new Map();
  for (const e of all) {
    if ((e.scope || "account") !== scope) continue;
    const s = e.company || "unknown";
    if (slug && s !== slug) continue;
    if (!bySlug.has(s)) bySlug.set(s, []);
    bySlug.get(s).push(e);
  }

  // Include known subs/markets with no events yet, so advice still gets written.
  const targets = slug ? [slug] : (() => {
    try { return (scope === "market" ? listMarketsWithStatus() : listWithStatus()).map((x) => x.slug); } catch { return []; }
  })();
  for (const s of targets) if (!bySlug.has(s)) bySlug.set(s, []);

  const summaries = [];
  for (const [s, events] of bySlug) {
    const pageViews = events.filter((e) => e.type === "page_view").length;
    const conversions = events.filter((e) => e.type === "lets_talk").length;
    const total = events.reduce((sum, e) => sum + (Number(e.score) || 0), 0);
    const band = bandFor(total);

    let attribution = null;
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i].type === "lets_talk") { attribution = events[i].utm?.utm_content || "(none)"; break; }
    }
    const sources = {};
    for (const e of events) {
      const c = e.utm?.utm_content;
      if (c) sources[c] = (sources[c] || 0) + 1;
    }
    const topSources = Object.entries(sources).sort((a, b) => b[1] - a[1]);

    const md = [
      `# Learn summary — ${s}`,
      "",
      `> Generated ${new Date().toISOString()} (deterministic learn job).`,
      "",
      `- Page views: **${pageViews}**`,
      `- "Let's talk" conversions: **${conversions}**`,
      `- Total engagement score: **${total}** (band: **${band}**)`,
      `- Converting traffic source (attribution): **${attribution || "no conversion yet"}**`,
      "",
      `## What's drawing clicks`,
      topSources.length ? topSources.map(([c, n]) => `- \`${c}\`: ${n} click(s)`).join("\n") : "- No tracked clicks yet.",
      "",
      `## What to do next (directional)`,
      band === "Strong" ? `- **Strong (>100): hand to sales.**` : `- Keep nurturing toward Warm/Strong.`,
      "",
      adviceByChannel(scope, { pageViews, conversions, attribution, topSources }),
      "",
    ].join("\n");

    const outDir = scope === "market" ? paths.marketOutput(s) : paths.output(s);
    ensureDir(outDir);
    fs.writeFileSync(path.join(outDir, "learn-summary.md"), md, "utf8");
    summaries.push({ slug: s, pageViews, conversions, total, band, attribution });
  }
  return summaries;
}
