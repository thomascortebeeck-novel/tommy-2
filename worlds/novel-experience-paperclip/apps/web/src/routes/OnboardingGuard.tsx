import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { api } from "../lib/api";
import { AuthLoadingSpinner } from "../components/ui/AuthLoadingSpinner";
import { resolveOnboardingPath, type MeResponse } from "../lib/onboardingRedirect";

// WhatsApp OTP enforcement (2026-07-20). OFF until the Meta "Authentication"
// template is approved — flipping it earlier would bounce every existing
// account into a code screen whose WhatsApp message may not deliver.
const REQUIRE_PHONE_VERIFY = import.meta.env["VITE_REQUIRE_PHONE_VERIFY"] === "1";

/**
 * Guard that redirects new users (tasteProfileDone=false) to /onboarding before
 * they can access the main app surfaces. On fetch error it fails open (lets through)
 * to avoid redirect loops from transient network failures. Apply to /home, /browse,
 * /book — NOT /onboarding (would loop) and NOT /bookings/:id (may be reached via notification).
 *
 * Also gates on T&C acceptance: accounts created BEFORE the onboarding consent
 * step existed have terms_accepted_at NULL and every POST /bookings 403s with
 * terms_not_accepted. Those users are sent to the onboarding consent step only
 * (?step=consent — the taste quiz is skipped so their axes are never clobbered).
 *
 * The actual decision tree lives in lib/onboardingRedirect.ts, shared with
 * SignInPage — this is the catch-all for anyone who reaches a gated route
 * without having gone through SignInPage's up-front check (e.g. a stale tab,
 * a bookmark, or ["me"] going stale mid-session).
 */
export function OnboardingGuard({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const location = useLocation();

  const { data, isLoading } = useQuery<MeResponse>({
    queryKey: ["me"],
    queryFn: () => api.get<MeResponse>("/me"),
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  if (isLoading) {
    return <AuthLoadingSpinner />;
  }

  const redirectPath = resolveOnboardingPath(data, { requirePhoneVerify: REQUIRE_PHONE_VERIFY });
  if (redirectPath) {
    return <Navigate to={redirectPath} state={{ from: location }} replace />;
  }

  return <>{children}</>;
}
