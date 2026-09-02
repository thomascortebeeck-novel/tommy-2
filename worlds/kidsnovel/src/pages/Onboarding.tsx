import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AuthPageLayout } from '@/components/auth/AuthPageLayout';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/integrations/api/client';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ArrowRight } from 'lucide-react';

/**
 * Onboarding page — shown to users (typically Google OAuth) whose profile is
 * missing key fields after signup. Captures first name, last name, gender,
 * and marketing consent so we can personalize the platform and emails.
 */
const Onboarding: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const { toast } = useToast();

  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingConsent, setMarketingConsent] = useState(false);

  // Whether we need to ask for terms + marketing in this onboarding.
  // Email-signup users already gave consent on the register page; Google
  // users did not (they only completed OAuth), so they still need to.
  const [needsConsent, setNeedsConsent] = useState(false);

  // Load existing profile so we can pre-fill any data already present
  // (e.g. Google provides displayName which we can split into first/last).
  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      navigate('/auth/signin', { replace: true });
      return;
    }

    (async () => {
      try {
        const profile = await api.get<any>('/api/profile');
        // Prefill from profile DB record
        if (profile?.first_name) setFirstName(profile.first_name);
        if (profile?.last_name) setLastName(profile.last_name);
        if (profile?.gender) setGender(profile.gender);

        // If terms were already accepted (email signup), skip the consent step
        if (profile?.terms_accepted === true) {
          setNeedsConsent(false);
          setTermsAccepted(true);
          setMarketingConsent(!!profile?.marketing_consent);
        } else {
          setNeedsConsent(true);
        }

        // Prefill from Google displayName if profile fields are empty
        if (!profile?.first_name && user.displayName) {
          const parts = user.displayName.trim().split(/\s+/);
          setFirstName(parts[0] || '');
          setLastName(parts.slice(1).join(' ') || '');
        }
      } catch (err) {
        console.error('Failed to load profile:', err);
        // If profile fetch fails, assume Google path (needs consent)
        setNeedsConsent(true);
      } finally {
        setChecking(false);
      }
    })();
  }, [user, authLoading, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firstName.trim() || !lastName.trim() || !gender) return;
    if (needsConsent && !termsAccepted) return;

    setSaving(true);
    try {
      await api.put('/api/profile', {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        name: `${firstName.trim()} ${lastName.trim()}`,
        gender,
        // Only override consent fields when this onboarding variant asks for them
        ...(needsConsent
          ? { terms_accepted: true, marketing_consent: marketingConsent }
          : {}),
      });
      toast({ title: "You're all set!", description: 'Welcome to KidsNovel.' });
      // Use a full page load instead of SPA navigation so the RouteGuard
      // refetches the profile from scratch. This avoids any scenario
      // where a cached profile (incomplete) bounces the user back here.
      window.location.assign('/app/home');
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could not save your details',
        description: err?.message || 'Please try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  if (authLoading || checking) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-vanilla-light">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <AuthPageLayout
      title="Tell us a bit about yourself"
      subtitle="We'll use this to personalize stories and emails — it only takes a few seconds."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="onb-firstname">{t('auth.firstName')} *</Label>
            <Input
              id="onb-firstname"
              type="text"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              required
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="onb-lastname">{t('auth.lastName')} *</Label>
            <Input
              id="onb-lastname"
              type="text"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="onb-gender">{t('auth.gender')} *</Label>
          <Select value={gender} onValueChange={setGender} required>
            <SelectTrigger id="onb-gender">
              <SelectValue placeholder={t('auth.gender')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="male">{t('character.create.male')}</SelectItem>
              <SelectItem value="female">{t('character.create.female')}</SelectItem>
              <SelectItem value="other">Other</SelectItem>
              <SelectItem value="prefer-not-to-say">Prefer not to say</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {needsConsent && (
          <div className="space-y-3 pt-2">
            <div className="flex items-start space-x-2">
              <Checkbox
                id="onb-terms"
                checked={termsAccepted}
                onCheckedChange={(c) => setTermsAccepted(c === true)}
              />
              <label htmlFor="onb-terms" className="text-sm leading-5">
                I accept the{' '}
                <a href="/terms" target="_blank" className="text-primary hover:underline">Terms and Conditions</a>{' '}
                and{' '}
                <a href="/privacy" target="_blank" className="text-primary hover:underline">Privacy Policy</a> *
              </label>
            </div>
            <div className="flex items-start space-x-2">
              <Checkbox
                id="onb-marketing"
                checked={marketingConsent}
                onCheckedChange={(c) => setMarketingConsent(c === true)}
              />
              <label htmlFor="onb-marketing" className="text-sm leading-5">
                {t('auth.marketingConsent')}
              </label>
            </div>
          </div>
        )}

        <Button
          type="submit"
          className="w-full"
          disabled={
            saving ||
            !firstName.trim() ||
            !lastName.trim() ||
            !gender ||
            (needsConsent && !termsAccepted)
          }
        >
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          Continue
          {!saving && <ArrowRight className="ml-2 h-4 w-4" />}
        </Button>
      </form>
    </AuthPageLayout>
  );
};

export default Onboarding;
