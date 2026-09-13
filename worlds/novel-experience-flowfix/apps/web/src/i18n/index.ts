import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";

import nl from "./locales/nl.json";
import en from "./locales/en.json";

const LANG_KEY = "novel-lang";

i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: {
      nl: { translation: nl },
      en: { translation: en },
    },
    fallbackLng: "nl",
    defaultNS: "translation",
    interpolation: {
      escapeValue: false,
    },
    detection: {
      // Detection order: an explicit `?lang=` (so the SEO hreflang alternates
      // genuinely serve that language), then the saved user choice, then browser.
      order: ["querystring", "localStorage", "navigator"],
      lookupQuerystring: "lang",
      lookupLocalStorage: LANG_KEY,
      caches: ["localStorage"],
    },
  });

// Sync <html lang> on language change
i18n.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
});

export default i18n;
export { LANG_KEY };
