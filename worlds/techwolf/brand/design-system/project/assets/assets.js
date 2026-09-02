// TechWolf brand asset URLs (public Webflow CDN).
// See assets/README.md — binaries can't be localised in this environment.
const CDN = "https://cdn.prod.website-files.com/678a30b5f0a91f3580bfdf17";
const CDN2 = "https://cdn.prod.website-files.com/678a30b6f0a91f3580bfe060";

export const TW_ASSETS = {
  customerLogosWhite: [
    `${CDN}/67bd91643a422ee952aa8cde_logo-GSK--white.webp`,
    `${CDN}/67c1abf957fa8a46ea0a8e7e_logo-booking--white.webp`,
    `${CDN}/67bd9164c3bfd403dc79c784_logo-UCB--white.svg`,
    `${CDN}/67c1abf94ad50f29fe48d659_logo-synopsys--white.webp`,
    `${CDN}/67c1abf9109d8033288a8eb7_logo-kbc--white.webp`,
    `${CDN}/67bd91643063a7d258ecbc40_logo-IQV--white.webp`,
    `${CDN}/67c1abf9aefc279b60c10eb9_logo-telenet--white.webp`,
    `${CDN}/681b77900d3cdcf664553cbc_logo-t-mobile--white.svg`,
    `${CDN}/681b7790e1d139a9c2f96715_logo-genesys--white.svg`,
    `${CDN}/681b77915b963d08b6770ca9_f0115282dcea16b0ea02f00437b51be1_logo-atlas-copco--white.svg`,
    `${CDN}/67c1abf96cae2dfb30fa85a0_logo-garret--white.webp`,
  ],
  customerStories: {
    hsbc: `${CDN}/67bd91647473f1b6e5f78a17_logo-hsbc--white.webp`,
    ericsson: `${CDN}/67c1abf9eb8f05097ac31a55_logo-ericsson--white.webp`,
    workday: `${CDN}/1544d65f67a61f33cc8d0225b7bcf7e1_logo-workday_clean--white.svg`,
  },
  productCards: [
    `${CDN}/6a22791f6d36dad59531687b_home-product-card_visual1.webp`,
    `${CDN}/6a22791fdf24c8780c53e573_home-product-card_visual2.webp`,
    `${CDN}/6a22791f86f6c5092ff1e19b_home-product-card_visual3.webp`,
  ],
  integrated: `${CDN}/6a2026c8f0792ef925417597_cbc897c752f5e830b937ef6bd20e7e98_techwolf-integrated.webp`,
  workIntelligenceIndex: `${CDN}/6a202941305ffd5a7a90d53b_techwolf_work-intelligence-index.webp`,
  productGrid: `${CDN}/697232ab098ae143b458b6a0_product-grid.webp`,
  bgGrid: `${CDN}/6a203e2b29e7e9e1b34a68f7_techwolf_home-bg-grid.webp`,
  ogHome: `${CDN}/67d0677f610e9bb2aea74055_60e4be73c8b3d99d77cdad3da11e787d_OG-home.jpg`,
  team: [
    `${CDN}/67d0712ff1c0c59d6b1c6dee_photo%20STYN.be%20-%20119%20(1).jpg`,
    `${CDN}/67d070d4ba483babeabe8b7b_TechWolf_Skitrip_2024_008%20(3).jpg`,
    `${CDN}/67d07226b5c6c50b884b8367_TW-full%20(1).jpg`,
    `${CDN}/67bc88a666b9ef3b735335d2_Young%20man%20working%20on%20a%20laptop%20in%20a%20hanging%20chair%2C%20surrounded%20by%20greenery.webp`,
  ],
};

if (typeof window !== "undefined") window.TW_ASSETS = TW_ASSETS;
