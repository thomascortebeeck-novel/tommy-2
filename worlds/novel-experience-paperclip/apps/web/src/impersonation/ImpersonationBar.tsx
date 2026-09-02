import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api";
import { useImpersonation } from "./useImpersonation";

type UserRow = {
  user_id: number;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
};

function displayName(u: UserRow): string {
  return [u.first_name, u.last_name].filter(Boolean).join(" ") || u.email || `#${u.user_id}`;
}

/**
 * NOVA-314: admin-only "view as user" launcher + active-session banner.
 * Bottom-left floating popup, mounted once at app root (next to
 * ConsentBanner). Renders nothing for non-admins. The admin gate and every
 * control-plane call (search, audit log) pass `{ asAdmin: true }` so they run
 * as the real admin and never carry the X-Impersonate-User-Id header.
 */
export function ImpersonationBar() {
  const { t } = useTranslation();
  const { target, startViewAs, exitViewAs } = useImpersonation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  // Admin gate — asAdmin so it survives while impersonating (the real admin
  // token is what proves admin; the header is suppressed for this call).
  // Reads /me rather than /admin/check (2026-07-22): /admin/check sits behind
  // requireAdmin, so every one of the ~all non-admin visitors this component
  // mounts for got a 403 — a normal outcome, but React Query treats any error
  // response as unfresh and keeps retrying it on every window focus, which
  // just showed up as a wall of "Forbidden" console noise for every user. /me
  // requires only auth, always 200s, and now carries isAdmin on the payload.
  const adminCheck = useQuery({
    queryKey: ["impersonation-admin-check"],
    queryFn: () => api.get<{ isAdmin: boolean }>("/me", { asAdmin: true }),
    retry: false,
    staleTime: 5 * 60 * 1000,
  });
  const isAdmin = adminCheck.data?.isAdmin === true;

  const search = useQuery({
    queryKey: ["impersonation-user-search", q],
    queryFn: () =>
      api.get<{ users: UserRow[] }>(
        `/admin/users?q=${encodeURIComponent(q)}&limit=8`,
        { asAdmin: true },
      ),
    enabled: isAdmin && open && q.trim().length >= 2,
  });

  if (!isAdmin) return null;

  async function pick(u: UserRow) {
    const targetUserId = u.user_id;
    startViewAs({ userId: targetUserId, email: u.email, name: displayName(u) });
    setOpen(false);
    setQ("");
    try {
      await api.post("/admin/impersonation/log", { targetUserId, action: "start" }, { asAdmin: true });
    } catch {
      /* audit is best-effort — never block the view */
    }
  }

  async function stop() {
    const targetUserId = target?.userId;
    exitViewAs();
    if (targetUserId !== undefined) {
      try {
        await api.post("/admin/impersonation/log", { targetUserId, action: "stop" }, { asAdmin: true });
      } catch {
        /* best-effort */
      }
    }
  }

  // Active → viewing-as banner. Gold callout (see GamesTab milestone banners)
  // to read as a clear, distinct warning rather than a routine UI surface.
  if (target) {
    return (
      <div
        data-testid="impersonation-banner"
        className="fixed bottom-4 left-4 z-50 flex items-center gap-3 rounded-novel-lg border border-gold bg-gold/10 px-4 py-2 text-sm text-ink shadow-novel-lift"
      >
        <span aria-hidden>👁</span>
        <span>
          {t("impersonation.viewingAs", { name: target.name })} ·{" "}
          <span className="font-semibold">{t("impersonation.readOnly")}</span>
        </span>
        <button
          type="button"
          onClick={stop}
          className="rounded-novel-pill bg-magenta px-3 py-1 text-xs font-semibold text-white hover:bg-magenta-deep"
        >
          {t("impersonation.exit")}
        </button>
      </div>
    );
  }

  // Inactive → launcher + search popover.
  return (
    <div className="fixed bottom-4 left-4 z-50">
      {open && (
        <div
          data-testid="impersonation-search"
          className="mb-2 w-72 rounded-novel-lg border border-cream-deep bg-white p-3 shadow-novel-lift"
        >
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("impersonation.searchPlaceholder")}
            className="w-full rounded-novel border border-cream-deep bg-cream px-2 py-1 text-sm text-ink placeholder:text-ink-soft focus:outline-none focus:ring-2 focus:ring-magenta focus:border-magenta"
          />
          <div className="mt-2 max-h-64 overflow-auto">
            {search.isFetching && (
              <p className="px-1 py-2 text-xs text-ink-soft">{t("impersonation.searching")}</p>
            )}
            {search.data?.users.length === 0 && !search.isFetching && q.trim().length >= 2 && (
              <p className="px-1 py-2 text-xs text-ink-soft">{t("impersonation.noResults")}</p>
            )}
            {search.data?.users.map((u) => (
              <button
                key={u.user_id}
                type="button"
                onClick={() => pick(u)}
                className="block w-full rounded-novel px-2 py-1.5 text-left text-sm text-ink hover:bg-cream"
              >
                <span className="font-medium">{displayName(u)}</span>
                {u.email && <span className="block text-xs text-ink-soft">{u.email}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-novel-pill border border-cream-deep bg-white px-4 py-2 text-sm font-medium text-ink shadow-novel hover:border-magenta hover:bg-cream"
      >
        <span aria-hidden>👁</span> {t("impersonation.launch")}
      </button>
    </div>
  );
}
