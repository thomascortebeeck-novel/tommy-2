import React from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../auth/AuthContext";
import { Logo } from "./ui/Logo";
import { LanguageToggle } from "./ui/LanguageToggle";
import { Button } from "./ui/Button";
import { ButtonLink } from "./ui/ButtonLink";

const navItemClass =
  "px-3 py-1.5 rounded-novel text-sm text-ink-soft hover:text-ink hover:bg-cream-deep transition-all";

export function Navbar() {
  const { t } = useTranslation();
  const { user, signOut } = useAuth();
  const navigate = useNavigate();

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
            <Link to="/profile" className={navItemClass}>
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
