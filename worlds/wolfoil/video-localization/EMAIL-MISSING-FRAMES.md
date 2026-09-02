# Email draft — missing frames + WL source link

DRAFT ONLY. Never sent by the AI; Thomas sends it.
To: Peter Van den Neucker (Wolf Oil Corporation)
Subject: Localization — two small gaps before Monday's exports

---

Hi Peter,

Thanks for the packages — all twelve translation files arrived, including the
two German decks. The pipeline is mapping them into the After Effects projects
now and the first exports are on track for Monday.

Two things I need from you, both small.

## 1. Eleven frames exist in the copy decks but not in the master files

Each of these rows has translated copy, but the corresponding frame is not in
the `.aep` we received — the masters look to have gained a closing frame after
our copy was taken. Almost all of them are the new "WANT MORE? / Scan the QR
code" end card.

| deck sheet | product | frame # | Excel row | copy |
|---|---|---|---|---|
| Coolants | COOLANT EVO LL ‑36°C | 23 | 26 | PSi‑OAT corrosion protection… |
| Coolants | COOLANT EVO LL ‑36°C | 24 | 27 | WANT MORE? Scan the QR code… |
| E‑Pulse | E‑PULSE LC COOLANT | 21 | 24 | WANT MORE? Scan the QR code… |
| E‑Pulse | E‑PULSE MULTI E‑ATF FLUID | 20 | 23 | WANT MORE? Scan the QR code… |
| Engine Oil HD | OEM SPECIFIC 5W‑30 HYDRO HD | 8 | 11 | Key Benefit — READY WHEN THE FLEET IS: |
| Engine Oil HD | OEM SPECIFIC 5W‑30 HYDRO HD | 9 | 12 | Want more? Scan the QR code… |
| Gear Oil HD | OEM SPECIFIC 80W‑90 LS GL 5 ZF‑N | 10 | 13 | *(blank in the deck)* |
| OEM Specific | OEM SPECIFIC 0W‑30 MS‑S‑DH1 | 10 | 13 | STELLANTIS |
| OEM Specific | OEM SPECIFIC 5W‑30 C2/C3 EXTRA | 11 | 14 | Meer weten? Scan de QR‑code… |
| Pro Racing | PRO RACING ESTER 0W‑40 MS | 17 | 20 | WANT MORE? Scan the QR code… |
| Pro Racing | PRO RACING ESTER 10W‑60 FS | 17 | 20 | WANT MORE? Scan the QR code… |

All row numbers refer to `<LANG>_Products (AMF)_Copy 2026_CH_rev.xlsx`; they are
the same in all six language decks.

**What I need:** the current `.aep` for these products, if the end card was
added after the versions in the `Motion` share. If instead these frames are
deliberately not part of the videos, just say so and I will drop the rows.

One row needs a different answer: **Gear Oil HD, frame 10 is empty in the deck**
for every language. If that frame is a real video, it still needs copy.

## 2. The Wolf source-files link has been deleted

The link for the service-totem source files returns "This item was deleted":

```
https://www.dropbox.com/scl/fo/jnqnjr8asubvys2k3n82f/AJ-n0AXJN7NP0KPoIr2kFRI?rlkey=k9mfi0t7ph5h0n989ata35632
```

The Champion one works fine. Could you re-share the Wolf package?

## 3. One question on the product-name rule

We agreed a product name should never be split across lines. In the English
masters several of them already are, by design:

- `E-PULSE` / `MULTI E-ATF FLUID`
- `PRO RACING` / `ESTER 0W-40 MS`
- `COOLANT` / `EVO LL -36°C`

I have read the rule as *never introduce a split that the master does not have*,
and kept your designer's own line break. Forcing them onto one line would change
the approved English layout in all six languages. Please confirm that reading —
you will see it in Monday's files either way.

Best,
Thomas

---

## Notes for us (not part of the email)

- The other 44 "no composition" rows turned out to be **our** gap, not theirs:
  `Engine oil HD.aep` and `OEM Specific.aep` were never inventoried — only the
  generic `Motion graphics auto-save 30.aep` was. Fixed by adding both to
  `scripts/ae_inventory_config.txt`; the rows now map. Do not ask the client
  about those.
- Full machine-readable list: `delivery/_reports/missing_frames_<LANG>.csv`,
  regenerate with `python scripts/report_missing_frames.py <LANG>`.
