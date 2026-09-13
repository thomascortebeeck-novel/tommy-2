import React from "react";
import { useTranslation } from "react-i18next";

/**
 * PhoneChat — the hero visual (operator direction 2026-07-05): a phone-framed,
 * genuinely SCROLLABLE WhatsApp conversation showing exactly what customers get
 * on the day itself (start time, first stop, sealed hint, fun fact). Replaces
 * the abstract "Jouw avond" timeline card so the promise is concrete.
 *
 * Frame styling (operator 2026-07-08 — "lose the thick black lines"): a sleek
 * SILVER flagship mockup instead of the near-black slab. Ultra-thin metallic
 * bezel (brushed gradient + hairline edges), flush glass screen (subtle inset
 * ring), small dynamic island, matching light side keys, and a soft layered
 * float shadow — the airy product-page look. The chat itself stays
 * WhatsApp-authentic (green header, patterned wash, green outgoing bubbles):
 * recognisability IS the demo. Mystery-safe — the venue is never named, only
 * the meeting street and the emoji hint. The thread is focusable and
 * keyboard-scrollable; messages are plain text for screen readers.
 */

/**
 * A full romantic date night, morning reveal to wrap-up (operator direction
 * 2026-07-17): the thread now tells the WHOLE evening story (activity, then
 * restaurant) so scrolling the phone is the product demo. Each message
 * carries its real send time; venues stay unnamed (mystery-safe). The
 * handover photo is one of our licensed venue mood shots served from the
 * public assets bucket.
 */
const MESSAGES: Array<{ key: string; time: string; out?: boolean; img?: string }> = [
  { key: "m1", time: "09:12" },
  { key: "m2", time: "09:14" },
  { key: "m3", time: "09:16", out: true },
  { key: "m4", time: "09:18" },
  { key: "m5", time: "15:00" },
  { key: "m6", time: "18:30" },
  { key: "m7", time: "18:41", out: true },
  { key: "m8", time: "19:05" },
  { key: "m9", time: "19:07", out: true },
  { key: "m10", time: "20:15" },
  {
    key: "photo",
    time: "20:16",
    img: "https://storage.googleapis.com/novel-experience-c405f-novel-prod-assets/prod/venues/r_pomphuis.jpg",
  },
  { key: "m11", time: "20:45" },
  { key: "m12", time: "21:30" },
  { key: "m13", time: "22:26", out: true },
  { key: "m14", time: "22:30" },
];

/** Modern WhatsApp light-theme header green (2021+ redesign). */
const WA_HEADER = "#008069";
const WA_WASH = "#EFEAE2";

export function PhoneChat() {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative">
        {/* Soft brand glow behind the device — lifts it off the page without a
            hard outline (aria-hidden, purely decorative). inset-0 below sm: an
            absolutely-positioned box wider than the phone creates horizontal
            page overflow at 320px; the blur ink still spills past the box
            without affecting scrollWidth. */}
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 rounded-full opacity-35 blur-3xl sm:-inset-8"
          style={{ background: "var(--novel-gradient-02)" }}
        />

        {/* Side keys — brushed metal, matching the silver frame */}
        <div aria-hidden="true" className="absolute -left-[2px] top-[96px] h-7 w-[2.5px] rounded-l-md bg-gradient-to-b from-[#d6d6de] via-[#b6b6c1] to-[#d6d6de]" />
        <div aria-hidden="true" className="absolute -left-[2px] top-[134px] h-11 w-[2.5px] rounded-l-md bg-gradient-to-b from-[#d6d6de] via-[#b6b6c1] to-[#d6d6de]" />
        <div aria-hidden="true" className="absolute -right-[2px] top-[116px] h-14 w-[2.5px] rounded-r-md bg-gradient-to-b from-[#d6d6de] via-[#b6b6c1] to-[#d6d6de]" />

        {/* Body: ultra-thin brushed-silver bezel, hairline edges, airy float
            shadow — no black slab (Chobani-style product-page lightness). */}
        <div
          className="relative w-[290px] overflow-hidden rounded-[3rem] p-[5px] sm:w-[310px]"
          style={{
            background: "linear-gradient(155deg, #f6f6f9 0%, #dfdfe6 38%, #c3c3ce 78%, #d9d9e2 100%)",
            boxShadow: [
              // ambient float — soft, violet-tinted, wide
              "0 32px 64px -28px rgba(24, 16, 48, 0.35)",
              "0 12px 28px -14px rgba(24, 16, 48, 0.20)",
              // hairline outer edge + inner bevel highlight
              "0 0 0 1px rgba(20, 16, 40, 0.10)",
              "inset 0 1px 1px rgba(255,255,255,0.9)",
              "inset 0 -1px 1px rgba(20,16,40,0.10)",
            ].join(", "),
          }}
        >
          {/* Screen — flush glass: large radius + a subtle inset ring recessing
              it into the bezel */}
          <div
            className="relative overflow-hidden rounded-[2.7rem] bg-white"
            style={{ boxShadow: "inset 0 0 0 1px rgba(20,16,40,0.18)" }}
          >
            {/* Dynamic island — small, the one dark accent left */}
            <div aria-hidden="true" className="absolute left-1/2 top-[7px] z-30 h-[19px] w-[68px] -translate-x-1/2 rounded-full bg-[#101014]" />

            {/* Status bar + WhatsApp header */}
            <div className="relative z-10" style={{ background: WA_HEADER }}>
              <div aria-hidden="true" className="flex items-center justify-between px-6 pb-0.5 pt-2 text-[11px] font-semibold text-white">
                <span>09:41</span>
                <span className="flex items-center gap-1">
                  {/* signal / wifi / battery glyphs */}
                  <svg width="14" height="10" viewBox="0 0 14 10" fill="currentColor"><rect x="0" y="6" width="2.5" height="4" rx="0.6" /><rect x="3.8" y="4" width="2.5" height="6" rx="0.6" /><rect x="7.6" y="2" width="2.5" height="8" rx="0.6" /><rect x="11.4" y="0" width="2.5" height="10" rx="0.6" opacity="0.4" /></svg>
                  <svg width="13" height="10" viewBox="0 0 13 10" fill="currentColor"><path d="M6.5 8.2a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6ZM6.5 4.9c-1.5 0-2.9.6-3.9 1.6l1.2 1.2a4 4 0 0 1 5.4 0l1.2-1.2a5.6 5.6 0 0 0-3.9-1.6ZM6.5 1.5C4.2 1.5 2 2.4.4 4l1.2 1.2A6.9 6.9 0 0 1 6.5 3.2c1.9 0 3.6.7 4.9 2L12.6 4A8.5 8.5 0 0 0 6.5 1.5Z" transform="translate(0 -1.5)" /></svg>
                  <svg width="20" height="10" viewBox="0 0 20 10" fill="none"><rect x="0.5" y="0.5" width="16" height="9" rx="2.5" stroke="currentColor" opacity="0.5" /><rect x="2" y="2" width="11" height="6" rx="1.2" fill="currentColor" /><path d="M18.2 3.2v3.6c.9-.2 1.4-1 1.4-1.8s-.5-1.6-1.4-1.8Z" fill="currentColor" opacity="0.5" /></svg>
                </span>
              </div>
              <div className="flex items-center gap-2.5 px-3.5 pb-2.5 pt-1.5">
                {/* Cas is the WhatsApp profile picture (docs/brand/MASCOT-CAS.md §4). */}
                <div className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-white/95 shadow-sm">
                  <img src="/brand/cas-mascot.png" alt="" className="h-7 w-7 object-contain" />
                </div>
                <div className="min-w-0">
                  <p className="font-display text-sm font-bold leading-tight text-white">
                    {t("landing.phone.header")}
                  </p>
                  <p className="text-[11px] leading-tight text-white/80">{t("landing.phone.online")}</p>
                </div>
              </div>
            </div>

            {/* Scrollable thread */}
            <div
              tabIndex={0}
              aria-label={t("landing.phone.aria")}
              className="no-scrollbar h-[380px] space-y-2 overflow-y-auto px-3 py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-periwinkle"
              style={{ background: WA_WASH }}
              data-testid="phone-thread"
            >
              {MESSAGES.map((m) =>
                m.img ? (
                  <div key={m.key} className={["flex", m.out ? "justify-end" : "justify-start"].join(" ")}>
                    <div
                      className={[
                        "max-w-[82%] overflow-hidden rounded-2xl shadow-sm",
                        m.out ? "rounded-br-md" : "rounded-bl-md",
                      ].join(" ")}
                      style={{ background: m.out ? "#D9FDD3" : "#FFFFFF" }}
                    >
                      <img src={m.img} alt="" loading="lazy" className="block aspect-[4/3] w-full object-cover" />
                      <p className="px-3 py-2 text-[13.5px] leading-snug text-ink">
                        {t(`landing.phone.${m.key}`)}
                        <span className="mt-0.5 block text-right text-[10px] text-ink-soft/70">
                          {m.time}
                        </span>
                      </p>
                    </div>
                  </div>
                ) : (
                  <div key={m.key} className={["flex", m.out ? "justify-end" : "justify-start"].join(" ")}>
                    <p
                      className={[
                        "max-w-[82%] rounded-2xl px-3 py-2 text-[13.5px] leading-snug text-ink shadow-sm",
                        m.out ? "rounded-br-md" : "rounded-bl-md",
                      ].join(" ")}
                      style={{ background: m.out ? "#D9FDD3" : "#FFFFFF" }}
                    >
                      {t(`landing.phone.${m.key}`)}
                      <span className="mt-0.5 block text-right text-[10px] text-ink-soft/70">
                        {m.time}
                      </span>
                    </p>
                  </div>
                ),
              )}
            </div>

            {/* Scroll cue — fades the last line, hinting there's more to see */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-0 left-0 right-0 h-12"
              style={{ background: "linear-gradient(to top, rgba(239,234,226,.95), transparent)" }}
            />

            {/* Home indicator */}
            <div aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-1/2 z-20 h-1 w-24 -translate-x-1/2 rounded-full bg-black/25" />
          </div>
        </div>
      </div>
      <p className="max-w-[290px] text-center font-hand text-base text-ink-soft">
        {t("landing.phone.caption")}
      </p>
    </div>
  );
}
