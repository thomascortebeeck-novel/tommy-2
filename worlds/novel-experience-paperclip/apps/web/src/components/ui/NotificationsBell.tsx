import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "../../lib/api";
import { onForegroundMessage } from "../../lib/push";
import { focusRing } from "./styles";

/**
 * Navbar notification bell (operator 2026-07-22). The feed IS the per-user
 * push outbox (GET /me/notifications — sent web-push messages); unread state
 * is a client-side last-seen marker (localStorage), so the whole feature is
 * migration-free. Foreground FCM messages refresh the feed live.
 */

const SEEN_KEY = "novel-notifications-seen-at";

interface NotificationItem {
  id: number;
  title: string;
  body: string;
  deepLink: string | null;
  kind: string;
  sentAt: string;
}

export function NotificationsBell() {
  const { t, i18n } = useTranslation();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [seenAt, setSeenAt] = useState<string>(() => {
    try {
      return localStorage.getItem(SEEN_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const panelRef = useRef<HTMLDivElement>(null);

  const { data } = useQuery<{ notifications: NotificationItem[] }>({
    queryKey: ["notifications"],
    queryFn: () => api.get("/me/notifications"),
    staleTime: 60_000,
    retry: false,
  });
  const items = data?.notifications ?? [];
  const unread = items.filter((n) => !seenAt || n.sentAt > seenAt).length;

  // A push arriving while the tab is open refreshes the feed immediately.
  useEffect(() => onForegroundMessage(() => {
    void qc.invalidateQueries({ queryKey: ["notifications"] });
  }), [qc]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      const now = new Date().toISOString();
      setSeenAt(now);
      try {
        localStorage.setItem(SEEN_KEY, now);
      } catch {
        /* private-mode storage denial — the dot just stays */
      }
    }
  };

  const fmtWhen = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language === "nl" ? "nl-BE" : "en-GB", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));

  return (
    <div className="relative" ref={panelRef} data-testid="notifications-bell">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-label={t("nav.notifications")}
        data-testid="bell-button"
        className={`relative flex h-10 w-10 items-center justify-center rounded-full text-ink-soft hover:text-ink transition-colors ${focusRing}`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
          <path d="M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M13.7 20a2 2 0 01-3.4 0" strokeLinecap="round" />
        </svg>
        {unread > 0 && (
          <span
            className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full bg-magenta ring-2 ring-white"
            data-testid="bell-unread-dot"
            aria-hidden="true"
          />
        )}
      </button>

      {open && (
        <div
          className="absolute right-0 z-40 mt-2 w-80 max-w-[90vw] rounded-novel-lg bg-white p-2 shadow-novel-long ring-1 ring-cream-deep"
          data-testid="bell-panel"
        >
          <p className="px-2 py-1.5 font-display font-bold text-sm text-ink">
            {t("nav.notifications")}
          </p>
          {items.length === 0 ? (
            <div className="space-y-2 px-2 pb-2">
              <p className="font-hand text-sm text-ink-soft">{t("nav.notificationsEmpty")}</p>
              <Link
                to="/profile"
                className="text-xs text-periwinkle underline"
                onClick={() => setOpen(false)}
              >
                {t("nav.notificationsEnable")}
              </Link>
            </div>
          ) : (
            <ul className="max-h-96 overflow-y-auto">
              {items.map((n) => {
                const inner = (
                  <>
                    <p className="font-sans font-semibold text-sm text-ink">{n.title}</p>
                    <p className="text-xs text-ink-soft line-clamp-2">{n.body}</p>
                    <p className="mt-0.5 text-[10px] text-ink-soft/70">{fmtWhen(n.sentAt)}</p>
                  </>
                );
                return (
                  <li key={n.id}>
                    {n.deepLink ? (
                      <Link
                        to={n.deepLink}
                        onClick={() => setOpen(false)}
                        className="block rounded-novel px-2 py-2 hover:bg-cream transition-colors"
                      >
                        {inner}
                      </Link>
                    ) : (
                      <div className="px-2 py-2">{inner}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
