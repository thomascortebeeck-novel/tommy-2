// Spike: how much brand signal is in RAW HTML (no JS render)?
// Answers: do we need a rendering scrape API (Firecrawl-type), or does plain fetch suffice?
// Usage: node scrape-probe.mjs https://site-a.be https://site-b.be ...
// Pure Node built-ins, no deps. Each site is best-effort; failures are themselves signal.

const urls = process.argv.slice(2);
if (!urls.length) {
  console.error("pass one or more URLs");
  process.exit(1);
}

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36";

function pick(re, html) {
  const m = html.match(re);
  return m ? m[1].trim() : null;
}

async function probe(url) {
  const out = { url };
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    const res = await fetch(url, {
      headers: { "user-agent": UA, accept: "text/html" },
      redirect: "follow",
      signal: ctrl.signal,
    });
    clearTimeout(t);
    out.status = res.status;
    const html = await res.text();
    out.bytes = html.length;

    // Signals brand identification would need:
    out.title = pick(/<title[^>]*>([^<]{1,120})/i, html);
    out.metaDesc = !!pick(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)/i, html);
    out.ogImage = pick(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i, html);
    out.hasInlineColors = /#[0-9a-f]{6}\b/i.test(html) || /(?:rgb|hsl)a?\(/i.test(html);
    out.googleFonts = /fonts\.googleapis\.com|fonts\.gstatic\.com/i.test(html);
    out.fontFamilyHits = (html.match(/font-family\s*:/gi) || []).length;
    const imgs = (html.match(/<img\b/gi) || []).length;
    out.imgTags = imgs;
    out.logoCandidate =
      pick(/<img[^>]+(?:class|id|alt)=["'][^"']*logo[^"']*["'][^>]*src=["']([^"']+)/i, html) ||
      pick(/<img[^>]+src=["']([^"']*logo[^"']*)["']/i, html) ||
      null;

    // JS-rendered heuristic: little visible text + framework markers => needs rendering.
    const visibleText = html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    out.visibleTextLen = visibleText.length;
    const fw = [];
    if (/__NEXT_DATA__|\/_next\//.test(html)) fw.push("next");
    if (/wix\.com|wixstatic|X-Wix/i.test(html)) fw.push("wix");
    if (/cdn\.shopify\.com|Shopify\./i.test(html)) fw.push("shopify");
    if (/wp-content|wp-includes/i.test(html)) fw.push("wordpress");
    if (/squarespace/i.test(html)) fw.push("squarespace");
    if (/<div id="root">\s*<\/div>|<div id="app">\s*<\/div>/i.test(html)) fw.push("spa-shell");
    out.framework = fw.join(",") || "unknown";
    out.likelyNeedsRender = out.visibleTextLen < 800 || fw.includes("spa-shell");

    // crude completeness score (0-7) for the signals we need
    let score = 0;
    if (out.title) score++;
    if (out.metaDesc) score++;
    if (out.ogImage) score++;
    if (out.hasInlineColors) score++;
    if (out.googleFonts || out.fontFamilyHits > 0) score++;
    if (out.logoCandidate || out.ogImage) score++;
    if (out.visibleTextLen > 1500) score++;
    out.signalScore = score + "/7";
  } catch (e) {
    out.error = e.name + ": " + e.message;
  }
  return out;
}

const results = [];
for (const u of urls) results.push(await probe(u));
console.log(JSON.stringify(results, null, 2));

const needRender = results.filter((r) => r.likelyNeedsRender || r.error).length;
console.log(
  `\nVERDICT: ${needRender}/${results.length} sites likely need a rendering scraper (low visible text / SPA shell / blocked).`
);
