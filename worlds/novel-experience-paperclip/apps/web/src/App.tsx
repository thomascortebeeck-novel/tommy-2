import React, { lazy, Suspense, useEffect, useRef } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Navbar } from "./components/Navbar";
import { ConsentBanner } from "./components/ConsentBanner";
import { ImpersonationBar } from "./impersonation/ImpersonationBar";
import { VerifyEmailBanner } from "./components/VerifyEmailBanner";
import { ProtectedRoute } from "./routes/ProtectedRoute";
import { OnboardingGuard } from "./routes/OnboardingGuard";
import { PageSkeleton } from "./components/ui/PageSkeleton";
import { AuthLoadingSpinner } from "./components/ui/AuthLoadingSpinner";
import { ChunkErrorBoundary } from "./components/ChunkErrorBoundary";
import { useAuth } from "./auth/AuthContext";
import { api } from "./lib/api";
import { captureAttribution } from "./lib/attribution";
import {
  hydrateAdvertisingFromAccount,
  isAdvertisingAllowed,
  subscribe as subscribeConsent,
} from "./lib/consent";
import { ensureGtmLoaded } from "./lib/gtm";
// LandingPage is eagerly bundled — it is the first page visitors see and must
// render without a lazy-chunk waterfall. All other routes are lazy.
import { LandingPage } from "./pages/LandingPage";

const SignInPage = lazy(() =>
  import("./pages/SignInPage").then((m) => ({ default: m.SignInPage }))
);
const HomePage = lazy(() =>
  import("./pages/HomePage").then((m) => ({ default: m.HomePage }))
);
const OnboardingPage = lazy(() =>
  import("./pages/OnboardingPage").then((m) => ({ default: m.OnboardingPage }))
);
const BrowsePage = lazy(() =>
  import("./pages/BrowsePage").then((m) => ({ default: m.BrowsePage }))
);
const CategoryPage = lazy(() =>
  import("./pages/TaxonPage").then((m) => ({ default: m.CategoryPage }))
);
const FoodTypePage = lazy(() =>
  import("./pages/TaxonPage").then((m) => ({ default: m.FoodTypePage }))
);
const ThemePresetPage = lazy(() =>
  import("./pages/TaxonPage").then((m) => ({ default: m.ThemePresetPage }))
);
const BookingPage = lazy(() =>
  import("./pages/BookingPage").then((m) => ({ default: m.BookingPage }))
);
const BookingStatusPage = lazy(() =>
  import("./pages/BookingStatusPage").then((m) => ({ default: m.BookingStatusPage }))
);
const StoryPage = lazy(() =>
  import("./pages/StoryPage").then((m) => ({ default: m.StoryPage }))
);
const AdminPage = lazy(() =>
  import("./pages/AdminPage").then((m) => ({ default: m.AdminPage }))
);
const ProfilePage = lazy(() =>
  import("./pages/ProfilePage").then((m) => ({ default: m.ProfilePage }))
);
const GiftPage = lazy(() =>
  import("./pages/GiftPage").then((m) => ({ default: m.GiftPage }))
);
const RedeemPage = lazy(() =>
  import("./pages/RedeemPage").then((m) => ({ default: m.RedeemPage }))
);
const StyleguidePage = lazy(() =>
  import("./pages/StyleguidePage").then((m) => ({ default: m.StyleguidePage }))
);
const VerifyEmailPage = lazy(() =>
  import("./pages/VerifyEmailPage").then((m) => ({ default: m.VerifyEmailPage }))
);

/**
 * Wipe the react-query cache when the Firebase session ends (2026-07-20 prod
 * finding): queries like ["me"] are `enabled: !!user`, which stops REFRESHES
 * on sign-out but keeps the last signed-in payload cached — the verify-email
 * banner kept rendering on the public landing, and any later sign-in on a
 * shared machine would briefly see the previous account's data.
 */
function SignOutCacheReset() {
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();
  const hadUser = useRef(false);
  useEffect(() => {
    if (user) {
      hadUser.current = true;
      return;
    }
    if (!loading && hadUser.current) {
      hadUser.current = false;
      queryClient.clear();
    }
  }, [user, loading, queryClient]);
  return null;
}

/**
 * The app-chrome nav. The redesigned Mystery landing ("/") ships its own
 * full-bleed sticky header, so the chrome nav is suppressed there — otherwise the
 * two stack into a double sticky bar (most visible, and most cramped, on mobile).
 */
function ChromeNav() {
  const { pathname } = useLocation();
  // "/" ships its own header; "/onboarding" is a full-screen, chrome-free flow;
  // "/styleguide" is an internal dev catalog — standalone, no nav chrome needed.
  if (pathname === "/" || pathname === "/onboarding" || pathname === "/styleguide") return null;
  return <Navbar />;
}

/**
 * App-wide marketing wiring (marketing-attribution-gtm, Task 8), kept out of the
 * render tree so it never affects layout:
 *  - capture last-touch UTM attribution once on first load (analytics-consent-gated
 *    inside captureAttribution);
 *  - load GTM as soon as advertising consent is granted (returning visitor at mount,
 *    or any later grant via the cookie banner / profile toggle / account hydration) —
 *    a single consent subscriber covers every grant path, and ensureGtmLoaded is
 *    idempotent;
 *  - for a signed-in visitor, mirror the account's advertisingOptIn into the cookie
 *    store so the GTM/purchase gate matches their saved preference.
 */
function useMarketingWiring() {
  const { user } = useAuth();

  useEffect(() => {
    captureAttribution(window.location.search);
  }, []);

  useEffect(() => {
    if (isAdvertisingAllowed()) ensureGtmLoaded();
    return subscribeConsent(() => {
      if (isAdvertisingAllowed()) ensureGtmLoaded();
    });
  }, []);

  // Shares the ["profile"] cache with ProfilePage; only runs for a signed-in user.
  const { data } = useQuery<{ advertisingOptIn?: boolean }>({
    queryKey: ["profile"],
    queryFn: () => api.get<{ advertisingOptIn?: boolean }>("/me/profile"),
    enabled: !!user,
    staleTime: 5 * 60_000,
  });
  const advertisingOptIn = data?.advertisingOptIn;
  useEffect(() => {
    if (advertisingOptIn === undefined) return;
    // Commits to the store (if the visitor already chose cookies), which fires the
    // consent subscriber above and loads GTM when this newly grants advertising.
    hydrateAdvertisingFromAccount(advertisingOptIn);
  }, [advertisingOptIn]);
}

/**
 * "/" for a signed-in user redirects into the app (→ /home, which enforces the
 * onboarding gate), so no logged-in user lingers on the marketing page and every
 * un-onboarded user is funnelled to onboarding before any platform surface.
 * Guests still see the marketing landing.
 */
function LandingRoute() {
  const { user } = useAuth();
  if (user) return <Navigate to="/home" replace />;
  return <LandingPage />;
}

export function App() {
  useMarketingWiring();
  return (
    <>
      <ChromeNav />
      <SignOutCacheReset />
      {/* J2 (spec D3): dismissible post-signup "verify your email" notice — in
          normal flow (not fixed) so it never covers the nav or consent banner. */}
      <VerifyEmailBanner />
      <main>
        <ChunkErrorBoundary>
        <Suspense fallback={<PageSkeleton />}>
        <Routes>
          <Route path="/" element={<LandingRoute />} />
          <Route path="/signin" element={<SignInPage />} />
          {/* Register renders the same auth page in sign-up mode (linkable +
              deep-linkable so a new visitor can land straight on it). */}
          <Route path="/signup" element={<SignInPage />} />
          <Route path="/register" element={<SignInPage />} />
          {/* Public gift-voucher pages — auth is enforced per-action inside the page. */}
          <Route path="/gift" element={<GiftPage />} />
          <Route path="/redeem" element={<RedeemPage />} />
          {/* NOVA-316: public on purpose — the verification link may be opened in a
              browser where the user is signed out, and applyActionCode works without
              a session. Must NOT sit inside OnboardingGuard/ProtectedRoute or a signed-out
              click would bounce to /onboarding before the email is ever verified. */}
          <Route path="/verify-email" element={<VerifyEmailPage />} />
          <Route
            path="/home"
            element={
              <ProtectedRoute>
                <OnboardingGuard>
                  <HomePage />
                </OnboardingGuard>
              </ProtectedRoute>
            }
          />
          <Route
            path="/onboarding"
            element={
              <ProtectedRoute>
                {/* 2026-07-21: nested Suspense so THIS route's lazy-chunk load uses
                    the same spinner as the guards above it, instead of falling
                    through to the app-wide PageSkeleton (a hero+card layout built
                    for platform pages) — that mismatch was the visible "flash" a
                    freshly registered user saw between signup and the quiz. */}
                <Suspense fallback={<AuthLoadingSpinner />}>
                  <OnboardingPage />
                </Suspense>
              </ProtectedRoute>
            }
          />
          {/* The one-and-only taste quiz lives at /onboarding (mandatory for new
              accounts); the old standalone /quiz retake page was removed 2026-07-07 —
              the 5 scales are edited on /profile instead. */}
          <Route path="/quiz" element={<Navigate to="/profile" replace />} />
          {/* Public discovery hub (IA spec 2026-07-04): GUESTS browse and read
              detail pages before signing up (OnboardingGuard no-ops without a
              logged-in user). A signed-in but un-onboarded user is redirected to
              /onboarding — onboarding is mandatory before any platform surface. */}
          <Route path="/browse" element={<OnboardingGuard><BrowsePage /></OnboardingGuard>} />
          {/* Public TAXON pages (operator 2026-07-08) — partner venues are never
              identified to users; discovery deep-links mirror the BOOKING
              vocabularies: activity categories, restaurant food types, and
              themed_experiences presets. Old venue-detail URLs fold back into
              /browse. */}
          <Route path="/browse/category/:slug" element={<OnboardingGuard><CategoryPage /></OnboardingGuard>} />
          <Route path="/browse/food_type/:slug" element={<OnboardingGuard><FoodTypePage /></OnboardingGuard>} />
          <Route path="/browse/theme/:slug" element={<OnboardingGuard><ThemePresetPage /></OnboardingGuard>} />
          <Route path="/browse/activity/:id" element={<Navigate to="/browse" replace />} />
          <Route path="/browse/restaurant/:id" element={<Navigate to="/browse" replace />} />
          <Route
            path="/book"
            element={
              <ProtectedRoute>
                <OnboardingGuard>
                  <BookingPage />
                </OnboardingGuard>
              </ProtectedRoute>
            }
          />
          <Route
            path="/bookings/:id"
            element={
              <ProtectedRoute>
                <BookingStatusPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/bookings/:id/story"
            element={
              <ProtectedRoute>
                <StoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <OnboardingGuard>
                  <ProfilePage />
                </OnboardingGuard>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute>
                <AdminPage />
              </ProtectedRoute>
            }
          />
          {/* Internal design-system catalog — not linked in nav, no auth guard */}
          <Route path="/styleguide" element={<StyleguidePage />} />
        </Routes>
        </Suspense>
        </ChunkErrorBoundary>
      </main>
      <ConsentBanner />
      <ImpersonationBar />
    </>
  );
}
