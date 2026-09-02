# assets-inbox — Wolf asset drop-zone

Drop **raw, unprocessed** files from Wolf here. Files under `assets-inbox/`
are **NOT tracked in git** — see the project `.gitignore`. This keeps big
PDFs, PSDs, and MP4s out of the repo while giving Claude a predictable
location to find them.

## Layout

```
assets-inbox/
├── logo/                       # Wolf logo package, animation, WRC logo
│   ├── wolf-lubricants-logo-package/
│   ├── wolf-lubricants-animation/
│   └── wrc-logo.svg
├── parts/                      # 9 car parts (from PDF + individual exports)
│   ├── WL_WRC_WPS_Challenge-cards_V3.pdf
│   └── individual/             # single-part PNG/WebP once Wolf re-exports
├── bottles/                    # Wolf products (currently 3, need 6 more)
├── wrc/                        # WRC calendar image, rally photos, badges
├── ambassador/                 # Marcus Grönholm video + stills
├── rewards/                    # prize catalog images (optional)
└── about/                      # Wolf brand blurb + logo lockup for footer
```

## Workflow

1. **You drop** raw asset files into the matching sub-folder above.
2. **Tell Claude** in chat: *"new part images in assets-inbox/parts/individual"*
   or similar — a one-line pointer is enough.
3. **Claude processes** them: extracts individual layers, compresses,
   converts to WebP where beneficial, and moves the production-ready files
   into `wolf-match-it-up/public/` (which IS tracked and ships with the
   build).

## What goes to `public/` (already used at runtime)

```
public/
├── banners/                    # per-part banners shown during the game
├── bottles/                    # per-product bottle images
├── icons/                      # PWA icons
├── wolf-logo.png               # header logo
├── wolf-logo-blue.png          # light-bg fallback (unused yet)
├── wrc/                        # WRC calendar/logo when live
└── ambassador/                 # Marcus stills + video (once received)
```

## Alternative for really large files

If Wolf sends anything > 100 MB (uncompressed video, big PSDs), keep them in
your Dropbox and paste the URL in `docs/PRD-v1.md` §9 instead of putting them
here. Claude can fetch by URL when needed.
