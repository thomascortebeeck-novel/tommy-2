import React, { useState } from "react";
import { useTranslation } from "react-i18next";

const FAQ_KEYS = ["surprise", "fee", "cancel", "dietary"] as const;
type FaqKey = (typeof FAQ_KEYS)[number];

export function FaqSection() {
  const { t } = useTranslation();
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  return (
    <section
      id="faq"
      className="max-w-3xl mx-auto px-4 py-[74px]"
      aria-labelledby="faq-heading"
    >
      <p className="font-marker text-sm font-bold uppercase tracking-[0.14em] text-magenta-deep text-center mb-3">
        {t("landing.faq.kicker")}
      </p>
      <h2
        id="faq-heading"
        className="font-marker text-4xl text-ink text-center mb-10"
      >
        {t("landing.faq.title")}
      </h2>

      <div
        className="divide-y divide-cream-deep border-t border-b border-cream-deep"
        data-testid="faq-list"
      >
        {FAQ_KEYS.map((key: FaqKey, index) => {
          const isOpen = openIndex === index;
          const panelId = `faq-panel-${index}`;
          const triggerId = `faq-trigger-${index}`;

          return (
            <div key={key}>
              <h3>
                <button
                  id={triggerId}
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpenIndex(isOpen ? null : index)}
                  className="w-full flex items-center justify-between gap-4 py-5 text-left font-marker text-lg text-ink hover:text-magenta-deep transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-periwinkle focus-visible:ring-offset-2 focus-visible:ring-offset-cream"
                >
                  <span>{t(`landing.faq.q_${key}`)}</span>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={[
                      "flex-shrink-0 w-5 h-5 text-magenta-deep",
                      "motion-safe:transition-transform motion-safe:duration-200",
                      isOpen ? "rotate-180" : "",
                    ].join(" ")}
                  >
                    <path d="M5 8l5 5 5-5" />
                  </svg>
                </button>
              </h3>
              <div
                id={panelId}
                aria-hidden={!isOpen}
                className="overflow-hidden motion-safe:transition-[max-height] motion-safe:duration-300 motion-safe:ease-in-out"
                style={{ maxHeight: isOpen ? "20rem" : "0px" }}
              >
                <p className="font-hand text-ink-soft text-lg leading-relaxed pb-5 pr-8">
                  {t(`landing.faq.a_${key}`)}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
