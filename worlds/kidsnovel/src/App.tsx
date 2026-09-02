import { Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { RouteGuard } from "@/components/auth/RouteGuard";
import { useDeepLinks } from "@/hooks/useDeepLinks";
import { lazyWithRetry } from "@/lib/lazyWithRetry";

// All routes use lazyWithRetry instead of React.lazy so that a stale-chunk
// error after a deploy triggers exactly one full-page reload to pick up the
// fresh index.html, instead of showing a blank page.
const Landing = lazyWithRetry(() => import("./pages/Landing"));
const AppHome = lazyWithRetry(() => import("./pages/app/Home"));
const CharacterNew = lazyWithRetry(() => import("./pages/app/CharacterNew"));
const StoryNew = lazyWithRetry(() => import("./pages/app/StoryNew").then(m => ({ default: m.StoryNew })));
const StoryView = lazyWithRetry(() => import("./pages/app/StoryView").then(m => ({ default: m.StoryView })));
const Profile = lazyWithRetry(() => import("./pages/app/Profile").then(m => ({ default: m.Profile })));
const Support = lazyWithRetry(() => import("./pages/app/Support").then(m => ({ default: m.Support })));
const Referral = lazyWithRetry(() => import("./pages/app/Referral").then(m => ({ default: m.Referral })));
const Welcome = lazyWithRetry(() => import("./pages/auth/Welcome"));
const SignIn = lazyWithRetry(() => import("./pages/auth/SignIn"));
const SignUp = lazyWithRetry(() => import("./pages/auth/SignUp"));
const ForgotPassword = lazyWithRetry(() => import("./pages/auth/ForgotPassword"));
const PasswordReset = lazyWithRetry(() => import("./pages/auth/PasswordReset").then(m => ({ default: m.PasswordReset })));
const NotFound = lazyWithRetry(() => import("./pages/NotFound"));
const BlogList = lazyWithRetry(() => import("./pages/blog/BlogList").then(m => ({ default: m.BlogList })));
const BlogPost = lazyWithRetry(() => import("./pages/blog/BlogPost").then(m => ({ default: m.BlogPost })));
const AdminPage = lazyWithRetry(() => import("./pages/admin/AdminPage"));
const PrivacyPolicy = lazyWithRetry(() => import("./pages/legal/PrivacyPolicy"));
const TermsAndConditions = lazyWithRetry(() => import("./pages/legal/TermsAndConditions"));
const SharedStoryView = lazyWithRetry(() => import("./pages/SharedStoryView").then(m => ({ default: m.SharedStoryView })));
const Unsubscribe = lazyWithRetry(() => import("./pages/Unsubscribe"));
const Onboarding = lazyWithRetry(() => import("./pages/Onboarding"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 2,   // 2 min before background refetch
      gcTime: 1000 * 60 * 15,     // 15 min garbage collection
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

const AppContent = () => {
  useDeepLinks();

  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div></div>}>
      <Routes>
        <Route path="/" element={<Landing />} />
        {/* Auth pages */}
        <Route path="/auth/welcome" element={<Welcome />} />
        <Route path="/auth/signin" element={<SignIn />} />
        <Route path="/auth/signup" element={<SignUp />} />
        <Route path="/auth/forgot-password" element={<ForgotPassword />} />
        <Route path="/auth/password-reset" element={<PasswordReset />} />
        {/* Protected app pages */}
        <Route path="/app/onboarding" element={<RouteGuard><Onboarding /></RouteGuard>} />
        <Route path="/app/home" element={<RouteGuard><AppHome /></RouteGuard>} />
        <Route path="/app/characters/new" element={<RouteGuard><CharacterNew /></RouteGuard>} />
        <Route path="/app/stories/new" element={<RouteGuard><StoryNew /></RouteGuard>} />
        <Route path="/app/stories/:storyId" element={<RouteGuard><StoryView /></RouteGuard>} />
        <Route path="/app/profile" element={<RouteGuard><Profile /></RouteGuard>} />
        <Route path="/app/support" element={<RouteGuard><Support /></RouteGuard>} />
        <Route path="/app/referral" element={<RouteGuard><Referral /></RouteGuard>} />
        {/* Other */}
        <Route path="/stories/:storyId" element={<SharedStoryView />} />
        <Route path="/blog" element={<BlogList />} />
        <Route path="/blog/:slug" element={<BlogPost />} />
        <Route path="/admin/dashboard" element={<AdminPage />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/terms" element={<TermsAndConditions />} />
        <Route path="/unsubscribe" element={<Unsubscribe />} />
        {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <Sonner />
          <BrowserRouter>
            <AppContent />
          </BrowserRouter>
        </TooltipProvider>
      </ThemeProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
