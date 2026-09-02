import React from "react";
import { useTranslation } from "react-i18next";

interface RationaleChipsProps {
  tags: string[];
  className?: string;
}

/**
 * Non-spoiling personalisation chips for the booking status card (NOVA-270).
 * Renders a row of brand-voiced pill chips explaining why a match was chosen,
 * without revealing the venue. Tags are i18n-keyed under
 * `bookingStatus.rationaleChips.<tag>`, falling back to the raw tag string.
 *
 * Returns null when the tag list is empty so callers don't need to gate on length.
 */
export function RationaleChips({ tags, className }: RationaleChipsProps) {
  const { t } = useTranslation();

  if (tags.length === 0) return null;

  return (
    <div className={className} data-testid="rationale-chips">
      <p className="text-xs font-hand text-ink-soft mb-2">
        {t("bookingStatus.rationaleChips.heading")}
      </p>
      <ul
        aria-label={t("bookingStatus.rationaleChips.heading")}
        className="flex flex-wrap gap-2 list-none p-0 m-0"
      >
        {tags.map((tag) => (
          <li key={tag}>
            <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-sans bg-violet-50 text-violet-700 border border-violet-200">
              {t(`bookingStatus.rationaleChips.${tag}`, { defaultValue: tag })}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
