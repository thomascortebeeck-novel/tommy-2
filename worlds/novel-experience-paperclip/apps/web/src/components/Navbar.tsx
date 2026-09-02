import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";
import { useAuth } from "../auth/AuthContext";
import { Logo } from "./ui/Logo";
import { LanguageToggle } from "./ui/LanguageToggle";
import { Button } from "./ui/Button";
import { ButtonLink } from "./ui/ButtonLink";
import { NotificationsBell } from "./ui/NotificationsBell";

const navItemClass =
  "px-3 py-1.5 rounded-novel text-sm text-ink-soft hover:text-ink hover:bg-cream-deep transition-all";

export function Navbar() {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

  // Avatar (spec G3): rides the app-wide ["me"] cache (OnboardingGuard /
  // VerifyEmailBanner populate it) — staleTime keeps this from adding a
  // network call of its own on every navigation.
  const { data: me } = useQuery<{ avatarUrl?: string | null }>({
    queryKey: ["me"],
    queryFn: () => api.get<{ avatarUrl?: string | null }>("/me"),
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  });

  async function handleSignOut() {
    await signOut();
    navigate("/");
  }

  return (
    <nav className="sticky top-0 z-50 bg-cream/90 backdrop-blur border-b border-cream-deep">
      <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
        <Link to="/" className="flex-shrink-0">
          <Logo size="sm" />
        </Link>

        {user ? (
          <div className="hidden sm:flex items-center gap-1">
            <Link to="/home" className={navItemClass}>
              {t("nav.home")}
            </Link>
            <Link to="/browse" className={navItemClass}>
              {t("nav.browse")}
            </Link>
            <Link to="/profile" className={`${navItemClass} flex items-center gap-1.5`}>
              {me?.avatarUrl && (
                <img
                  src={me.avatarUrl}
                  alt=""
                  className="w-5 h-5 rounded-full object-cover"
                  data-testid="nav-avatar"
                />
              )}
              {t("nav.profile")}
            </Link>
          </div>
        ) : (
          /* Logged-out: mirror the landing header's marketing anchors so the
             top bar serves the same purpose on every page (operator 2026-07-05). */
          <div className="hidden sm:flex items-center gap-1">
            <Link to="/#how" className={navItemClass}>
              {t("landing.navHow")}
            </Link>
            <Link to="/#pricing" className={navItemClass}>
              {t("landing.navPricing")}
            </Link>
            <Link to="/#cities" className={navItemClass}>
              {t("landing.navCities")}
            </Link>
          </div>
        )}

        <div className="flex items-center gap-2 ml-auto">
          {user && <NotificationsBell />}
          <LanguageToggle />
          {user ? (
            <Button variant="ghost" size="sm" onClick={handleSignOut}>
              {t("nav.signOut")}
            </Button>
          ) : (
            <ButtonLink to="/signin" variant="primary" size="sm">
              {t("nav.signIn")}
            </ButtonLink>
          )}
        </div>
      </div>
    </nav>
  );
}
