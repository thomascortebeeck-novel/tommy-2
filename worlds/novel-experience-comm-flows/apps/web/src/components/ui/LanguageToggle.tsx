import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LANG_KEY } from "../../i18n";

/** Supported UI languages. Add a row here when a new locale ships — the picker,
 *  the menu, and the scaling all follow automatically. */
const LANGUAGES = [
  { code: "nl", label: "Nederlands", short: "NL" },
  { code: "en", label: "English", short: "EN" },
] as const;

/** Universal globe/translate glyph — language-agnostic, so it reads the same in
 *  every locale (better than a NL/EN toggle once there are >2 languages). */
function GlobeIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18" />
      <path d="M12 3c2.6 2.4 4 5.6 4 9s-1.4 6.6-4 9c-2.6-2.4-4-5.6-4-9s1.4-6.6 4-9Z" />
    </svg>
  );
}

/**
 * Language picker — a globe button that opens a small menu of languages, checkmark
 * on the active one. Replaces the NL/EN toggle so the control scales to any number
 * of locales. Keyboard + screen-reader friendly (menuitemradio semantics), closes
 * on Escape or an outside click. The chosen locale is persisted and applied via the
 * shared i18n instance (html lang is synced by the languageChanged listener).
 */
export function LanguageToggle() {
  const { t, i18n } = useTranslation();
  const current = i18n.language.startsWith("en") ? "en" : "nl";
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function pick(code: string) {
    localStorage.setItem(LANG_KEY, code);
    i18n.changeLanguage(code);
    setOpen(false);
  }

  const currentLabel = LANGUAGES.find((l) => l.code === current)?.short ?? "NL";

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={t("nav.language")}
        className="flex items-center gap-1.5 px-3 py-1.5 min-h-[44px] rounded-novel text-sm font-medium text-ink-soft hover:text-ink hover:bg-cream-deep transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle focus-visible:ring-offset-2 focus-visible:ring-offset-cream"
      >
        <GlobeIcon />
        <span className="font-semibold text-ink">{currentLabel}</span>
      </button>

      {open && (
        <div
          role="menu"
          aria-label={t("nav.language")}
          className="absolute right-0 top-full z-50 mt-2 min-w-[10rem] overflow-hidden rounded-novel bg-white py-1 shadow-novel-long"
          style={{ border: "1px solid var(--novel-hairline)" }}
        >
          {LANGUAGES.map((lang) => {
            const active = lang.code === current;
            return (
              <button
                key={lang.code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => pick(lang.code)}
                className={[
                  "flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-sm transition-colors",
                  active ? "font-semibold text-ink bg-cream-deep/60" : "text-ink-soft hover:bg-cream-deep/40 hover:text-ink",
                ].join(" ")}
              >
                <span>{lang.label}</span>
                <span className="flex items-center gap-2">
                  <span className="text-xs text-ink-soft">{lang.short}</span>
                  <span aria-hidden="true" className={active ? "text-magenta" : "text-transparent"}>
                    ✓
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
