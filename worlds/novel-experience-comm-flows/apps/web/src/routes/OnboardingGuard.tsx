import React from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "../auth/AuthContext";
import { api } from "../lib/api";

interface MeResponse {
  tasteProfileDone: boolean;
  termsAccepted: boolean;
}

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
    return (
      <div
        className="min-h-screen flex items-center justify-center"
        role="status"
        aria-live="polite"
      >
        <span className="font-marker text-ink text-2xl animate-pulse">novel?</span>
      </div>
    );
  }

  if (data?.tasteProfileDone === false) {
    return <Navigate to="/onboarding" state={{ from: location }} replace />;
  }

  if (data && data.tasteProfileDone && data.termsAccepted === false) {
    return <Navigate to="/onboarding?step=consent" state={{ from: location }} replace />;
  }

  return <>{children}</>;
}
