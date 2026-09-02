# TechWolf — Assets

TechWolf's site is hosted on **Webflow**; all binary assets live on the public CDN
`cdn.prod.website-files.com/678a30b5f0a91f3580bfdf17/…`. This environment cannot download
cross-origin binaries into the project, so **photographic imagery and customer logos are
referenced directly from that CDN** (stable, public URLs). TechWolf's *own* marks (the
`TECHW●LF` wordmark and the `T` squircle tile) are **recreated in CSS** — see
`tokens/base.css` (`.tw-wordmark`, `.tw-logo-tile`) — so they need no binary.

> ⚠ **Ask the user** for the official logo SVGs and licensed font if pixel-perfect,
> offline-safe assets are required. Until then, the CSS marks + CDN refs are faithful.

## Brand marks (CSS, no file needed)
- **Wordmark** — `.tw-wordmark` → `TECHW<span class="tw-wordmark-dot"></span>LF`
- **Logo tile** — `.tw-logo-tile.tw-logo-tile--dark` / `--light` with a `T`

## Customer logos (white-on-transparent — use on dark)
GSK, Booking.com, UCB, Synopsys, KBC, Telenet, IQVIA, Garrett, T-Mobile, Genesys,
Takeaway, Atlas Copco, HSBC, Ericsson, Workday. Example CDN URLs:
- `…/67bd91643a422ee952aa8cde_logo-GSK--white.webp`
- `…/67c1abf957fa8a46ea0a8e7e_logo-booking--white.webp`
- `…/681b77900d3cdcf664553cbc_logo-t-mobile--white.svg`
- `…/67bd91647473f1b6e5f78a17_logo-hsbc--white.webp`
- `…/67c1abf9eb8f05097ac31a55_logo-ericsson--white.webp`
- `…/1544d65f67a61f33cc8d0225b7bcf7e1_logo-workday_clean--white.svg`

## Brand imagery (cool, abstract product visuals)
- Product cards: `…/6a22791f6d36dad59531687b_home-product-card_visual1.webp` (1–3)
- Integration map: `…/6a2026c8…_techwolf-integrated.webp`
- Work Intelligence Index: `…/6a202941305ffd5a7a90d53b_techwolf_work-intelligence-index.webp`
- OG / "Make skills work": `…/67d0677f610e9bb2aea74055_…_OG-home.jpg`
- Grid textures: `…_home-bg-grid.webp`, `…_product-grid.webp`

## Team / recruiting photography (warm, candid — the "wolf pack")
- `…/67d0712ff1c0c59d6b1c6dee_photo STYN.be - 119 (1).jpg`
- `…/67d070d4ba483babeabe8b7b_TechWolf_Skitrip_2024_008 (3).jpg`
- `…/67bc88a666b9ef3b735335d2_Young man working on a laptop…webp`

`assets.js` exports a small map of these URLs for convenience in JSX.
