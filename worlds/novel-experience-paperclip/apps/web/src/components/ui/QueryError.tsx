import React from "react";
import { useTranslation } from "react-i18next";
import { Button } from "./Button";

interface QueryErrorProps {
  /** Pre-translated message. Defaults to the generic `common.error`. */
  message?: string;
  /** When provided, renders a retry control wired to this handler. */
  onRetry?: () => void;
}

/**
 * Shared error state for a failed data fetch. Used by every async list view so
 * loading / empty / error read consistently. `role="alert"` announces the failure
 * to assistive tech; the optional retry uses the translated `common.retry`.
 */
export function QueryError({ message, onRetry }: QueryErrorProps) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="flex flex-col items-center gap-4 py-16 text-center">
      <span className="text-4xl" aria-hidden="true">
        ✦
      </span>
      <p className="font-hand text-ink-soft">{message ?? t("common.error")}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {t("common.retry")}
        </Button>
      )}
    </div>
  );
}
