import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { AuthPageLayout } from '@/components/auth/AuthPageLayout';
import { GoogleSignInButton } from '@/components/auth/GoogleSignInButton';
import { useAuth } from '@/contexts/AuthContext';
import { Loader2, Eye, EyeOff } from 'lucide-react';

const SignUp: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, signUp, signInWithGoogle } = useAuth();
  const [searchParams] = useSearchParams();
  const referralCode = searchParams.get('ref') || '';
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);

  // Only redirect on initial mount if the user is ALREADY signed in — do
  // not re-fire on user state changes during an active signup, because
  // Firebase's onAuthStateChanged fires BEFORE signUp() finishes calling
  // POST /api/profile/create. Without this guard, the navigation races
  // with the profile creation and RouteGuard fetches a profile that
  // hasn't been persisted yet.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (user) {
      navigate('/app/home', { replace: true });
    }
  }, []);

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) return;
    if (!termsAccepted) return;

    setIsLoading(true);
    const { error } = await signUp({
      email,
      password,
      termsAccepted,
      marketingConsent,
      referralCode: referralCode || undefined,
    });
    if (!error) {
      // Hard reload directly to /app/onboarding, skipping the /app/home
      // round-trip entirely. This resets all React state so RouteGuard
      // fetches a fresh profile that already has terms_accepted=true,
      // and onboarding shows the name/gender form (not the consent UI).
      window.location.assign('/app/onboarding');
      return;
    }
    setIsLoading(false);
  };

  const handleGoogleSignIn = async () => {
    setIsLoading(true);
    // Persist referral code so it survives the OAuth popup/redirect flow
    if (referralCode) {
      sessionStorage.setItem('kn-referral-code', referralCode);
    }
    const { error } = await signInWithGoogle();
    if (!error) {
      navigate('/app/home');
    }
    setIsLoading(false);
  };

  return (
    <AuthPageLayout title={t('auth.welcome.createAccount')}>
      <form onSubmit={handleSignUp} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="signup-email">{t('auth.email')}</Label>
          <Input
            id="signup-email"
            type="email"
            placeholder={t('auth.email')}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="signup-password">{t('auth.password')}</Label>
          <div className="relative">
            <Input
              id="signup-password"
              type={showPassword ? 'text' : 'password'}
              placeholder={t('auth.password')}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="signup-confirm-password">{t('auth.confirmPassword')}</Label>
          <div className="relative">
            <Input
              id="signup-confirm-password"
              type={showConfirmPassword ? 'text' : 'password'}
              placeholder={t('auth.confirmPassword')}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
            >
              {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
          {password && confirmPassword && password !== confirmPassword && (
            <p className="text-sm text-destructive">{t('auth.passwordsDontMatch')}</p>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex items-start space-x-2">
            <Checkbox
              id="terms"
              checked={termsAccepted}
              onCheckedChange={(checked) => setTermsAccepted(checked === true)}
            />
            <label htmlFor="terms" className="text-sm leading-5">
              I accept the <a href="/terms" target="_blank" className="text-primary hover:underline">Terms and Conditions</a> and <a href="/privacy" target="_blank" className="text-primary hover:underline">Privacy Policy</a>
            </label>
          </div>
          <div className="flex items-start space-x-2">
            <Checkbox
              id="marketing"
              checked={marketingConsent}
              onCheckedChange={(checked) => setMarketingConsent(checked === true)}
            />
            <label htmlFor="marketing" className="text-sm leading-5">
              {t('auth.marketingConsent')}
            </label>
          </div>
        </div>

        <Button
          type="submit"
          className="w-full"
          disabled={isLoading || !termsAccepted || password !== confirmPassword}
        >
          {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t('common.signUp')}
        </Button>

        <div className="relative py-2">
          <div className="absolute inset-0 flex items-center">
            <span className="w-full border-t" />
          </div>
          <div className="relative flex justify-center text-xs uppercase">
            <span className="bg-card px-2 text-muted-foreground">or</span>
          </div>
        </div>

        <GoogleSignInButton onClick={handleGoogleSignIn} isLoading={isLoading} />
      </form>

      <p className="text-center text-sm text-muted-foreground mt-6">
        {t('auth.alreadyHaveAccount')}{' '}
        <Link to="/auth/signin" className="text-primary hover:underline font-medium">
          {t('auth.signInLink')}
        </Link>
      </p>
    </AuthPageLayout>
  );
};

export default SignUp;
