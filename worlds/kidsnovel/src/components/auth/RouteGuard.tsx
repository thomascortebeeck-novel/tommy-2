import React, { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/integrations/api/client';

interface RouteGuardProps {
  children: React.ReactNode;
}

/**
 * Determine whether the user still needs to complete onboarding.
 * A profile is considered complete when it has a first name, a gender, and
 * terms_accepted is true. Google OAuth signups start with a minimal profile
 * that is missing most of these fields.
 */
function isProfileComplete(profile: any): boolean {
  if (!profile) return false;
  return (
    !!profile.first_name &&
    String(profile.first_name).trim().length > 0 &&
    !!profile.gender &&
    profile.terms_accepted === true
  );
}

export const RouteGuard: React.FC<RouteGuardProps> = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();
  const isNative = Capacitor.isNativePlatform();

  // null = still fetching, true/false = checked
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean | null>(null);

  useEffect(() => {
    if (loading || !user) {
      setNeedsOnboarding(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const profile = await api.get<any>('/api/profile');
        if (!cancelled) setNeedsOnboarding(!isProfileComplete(profile));
      } catch {
        // On error, don't block the user — let them through
        if (!cancelled) setNeedsOnboarding(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user, loading]);

  if (loading || (user && needsOnboarding === null)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (!user) {
    return <Navigate to={isNative ? '/auth/welcome' : '/'} replace />;
  }

  // If onboarding needed and we're not already on the onboarding page, redirect
  if (needsOnboarding && location.pathname !== '/app/onboarding') {
    return <Navigate to="/app/onboarding" replace />;
  }

  return <>{children}</>;
};
