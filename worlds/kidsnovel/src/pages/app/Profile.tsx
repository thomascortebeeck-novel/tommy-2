import React, { useState, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme } from '@/contexts/ThemeContext';
import { api } from '@/integrations/api/client';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { storage } from '@/integrations/firebase/client';
import { sendPasswordResetEmail } from 'firebase/auth';
import { auth } from '@/integrations/firebase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Separator } from '@/components/ui/separator';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { User, Settings, HelpCircle, LogOut, Camera, CreditCard, Globe, Moon, Sun, Monitor, Key, Mail } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { TopBar } from '@/components/TopBar';
import { SUPPORTED_LANGUAGES } from '@/i18n';

interface Profile {
  first_name: string | null;
  last_name: string | null;
  avatar_url: string | null;
  locale: string | null;
  gender: string | null;
  marketing_consent: boolean | null;
}
interface Purchase {
  id: string;
  amount_cents: number;
  tokens: number;
  created_at: string;
  status: string;
  provider: string;
}
export const Profile: React.FC = () => {
  const { t, i18n } = useTranslation();
  const {
    user,
    signOut
  } = useAuth();
  const {
    theme,
    setTheme,
    effectiveTheme
  } = useTheme();
  const {
    toast
  } = useToast();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile>({
    first_name: '',
    last_name: '',
    avatar_url: null,
    locale: 'en',
    gender: null,
    marketing_consent: false,
  });
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [resetingPassword, setResetingPassword] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const saveTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  useEffect(() => {
    if (user) {
      loadProfile();
      loadPurchases();
    }
  }, [user]);
  const loadProfile = async () => {
    if (!user) return;
    try {
      const data = await api.get<Profile>('/api/profile');
      if (data) {
        setProfile(data);
      }
    } catch (error: any) {
      // Ignore 404 (no profile yet)
      if (error?.status !== 404) {
        console.error('Error loading profile:', error);
        toast({
          title: t('common.error'),
          description: "Failed to load profile",
          variant: "destructive"
        });
      }
    } finally {
      setLoading(false);
    }
  };
  const loadPurchases = async () => {
    if (!user) return;
    try {
      const data = await api.get<Purchase[]>('/api/purchases');
      setPurchases(data || []);
    } catch (error) {
      console.error('Error loading purchases:', error);
    }
  };
  const saveProfile = async (overrides?: Partial<Profile>) => {
    if (!user) return;

    const next = { ...profile, ...(overrides || {}) };
    try {
      await api.put('/api/profile', {
        first_name: next.first_name,
        last_name: next.last_name,
        avatar_url: next.avatar_url,
        locale: next.locale,
        gender: next.gender,
        marketing_consent: next.marketing_consent,
      });

      toast({
        title: t('common.success'),
        description: "Profile updated successfully"
      });
    } catch (error) {
      console.error('Error saving profile:', error);
      toast({
        title: t('common.error'),
        description: "Failed to update profile",
        variant: "destructive"
      });
    }
  };

  const saveMarketingConsent = async (consent: boolean) => {
    if (!user) return;
    // Optimistic update
    const prev = profile.marketing_consent;
    setProfile({ ...profile, marketing_consent: consent });
    try {
      await api.put('/api/profile', { marketing_consent: consent });
      toast({
        title: consent ? 'Marketing emails enabled' : 'Marketing emails disabled',
        description: consent
          ? "You'll now receive updates and promotions from KidsNovel."
          : "You won't receive marketing emails anymore. You'll still get important account notifications.",
      });
    } catch (error) {
      // Revert on failure
      setProfile({ ...profile, marketing_consent: prev });
      toast({
        title: t('common.error'),
        description: 'Failed to update preference',
        variant: 'destructive',
      });
    }
  };

  const handleAvatarUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file || !user) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      toast({
        title: t('common.error'),
        description: "Please select an image file",
        variant: "destructive"
      });
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      toast({
        title: t('common.error'),
        description: "File size must be less than 5MB",
        variant: "destructive"
      });
      return;
    }

    setUploadingAvatar(true);

    try {
      // Create unique filename
      const fileExt = file.name.split('.').pop();
      const fileName = `${user.uid}/avatar.${fileExt}`;

      // Upload new avatar to Firebase Storage
      const storageRef = ref(storage, `profile-images/${fileName}`);
      await uploadBytes(storageRef, file, { contentType: file.type });

      // Get public URL
      const publicUrl = await getDownloadURL(storageRef);

      // Update profile with new avatar URL
      const updatedProfile = { ...profile, avatar_url: publicUrl };
      setProfile(updatedProfile);

      // Save to API
      await api.put('/api/profile', {
        ...updatedProfile
      });

      toast({
        title: t('common.success'),
        description: "Avatar updated successfully"
      });

    } catch (error) {
      console.error('Error uploading avatar:', error);
      toast({
        title: t('common.error'),
        description: "Failed to upload avatar. Please try again.",
        variant: "destructive"
      });
    } finally {
      setUploadingAvatar(false);
      // Clear the file input
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const debouncedSave = (updatedProfile: Profile) => {
    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
    }

    saveTimeoutRef.current = setTimeout(() => {
      saveProfile();
    }, 1000); // Save after 1 second of no changes
  };
  const handlePasswordReset = async () => {
    if (!user?.email) return;

    setResetingPassword(true);
    try {
      await sendPasswordResetEmail(auth, user.email);

      toast({
        title: t('auth.passwordResetSent'),
        description: t('auth.passwordResetSentDesc'),
      });
    } catch (error) {
      console.error('Error sending password reset:', error);
      toast({
        title: t('common.error'),
        description: t('auth.signInFailed'),
        variant: "destructive"
      });
    } finally {
      setResetingPassword(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut();
      navigate('/');
    } catch (error) {
      console.error('Error signing out:', error);
    }
  };
  const formatPrice = (cents: number) => {
    return `$${(cents / 100).toFixed(2)}`;
  };
  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString();
  };
  const getThemeIcon = () => {
    switch (theme) {
      case 'light':
        return <Sun className="h-4 w-4" />;
      case 'dark':
        return <Moon className="h-4 w-4" />;
      default:
        return <Monitor className="h-4 w-4" />;
    }
  };
  if (loading) {
    return <div className="container max-w-4xl mx-auto p-6">
        <div className="space-y-6">
          <div className="h-8 bg-muted animate-pulse rounded" />
          <div className="h-40 bg-muted animate-pulse rounded" />
        </div>
      </div>;
  }
  return (
    <div className="min-h-screen">
      <TopBar />
      <div className="container max-w-4xl mx-auto p-6 space-y-8">
        {/* Header with Profile Info */}
      <div className="space-y-6">
        {/* Centered Avatar Section */}
        <div className="flex flex-col items-center space-y-4">
          <Avatar className="h-40 w-40">
            <AvatarImage src={profile.avatar_url || undefined} />
            <AvatarFallback className="text-3xl">
              {(profile.first_name?.[0] || user?.email?.[0] || 'U').toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleAvatarUpload}
            className="hidden"
          />

          <Button
            variant="outline"
            size="sm"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploadingAvatar}
          >
            <Camera className="h-4 w-4 mr-2" />
            {uploadingAvatar ? t('common.loading') : t('profile.avatar')}
          </Button>

          {/* Name Fields */}
          <div className="w-full max-w-4xl space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName">{t('auth.firstName')}</Label>
                <Input
                  id="firstName"
                  value={profile.first_name || ''}
                  onChange={e => {
                    const updatedProfile = { ...profile, first_name: e.target.value };
                    setProfile(updatedProfile);
                    debouncedSave(updatedProfile);
                  }}
                  placeholder={t('auth.firstName')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">{t('auth.lastName')}</Label>
                <Input
                  id="lastName"
                  value={profile.last_name || ''}
                  onChange={e => {
                    const updatedProfile = { ...profile, last_name: e.target.value };
                    setProfile(updatedProfile);
                    debouncedSave(updatedProfile);
                  }}
                  placeholder={t('auth.lastName')}
                />
              </div>
            </div>

            {/* Gender */}
            <div className="space-y-2">
              <Label htmlFor="gender">{t('auth.gender')}</Label>
              <Select
                value={profile.gender || ''}
                onValueChange={value => {
                  const updatedProfile = { ...profile, gender: value };
                  setProfile(updatedProfile);
                  debouncedSave(updatedProfile);
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder={t('auth.gender')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="male">{t('character.create.male')}</SelectItem>
                  <SelectItem value="female">{t('character.create.female')}</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                  <SelectItem value="prefer_not_to_say">Prefer not to say</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Email */}
            <div className="space-y-2">
              <Label htmlFor="email">{t('auth.email')}</Label>
              <Input id="email" type="email" value={user?.email || ''} disabled placeholder={t('auth.email')} />
            </div>
          </div>
        </div>
      </div>

      <Separator />

      {/* Purchase History */}
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <CreditCard className="h-4 w-4" />
          <span className="text-base font-medium">{t('profile.purchaseHistory')}</span>
        </div>

        {purchases.length === 0 ? <p className="text-muted-foreground text-center py-8">No purchases yet</p> : <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-hide">
            {purchases.map(purchase => <div key={purchase.id} className="flex-shrink-0 p-3 border rounded-lg min-w-[220px]">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant={purchase.status === 'completed' ? 'default' : 'secondary'}>
                      {purchase.status}
                    </Badge>
                    <span className="font-medium">{purchase.tokens} {t('common.tokens').toLowerCase()}</span>
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {formatDate(purchase.created_at)} • {purchase.provider}
                  </p>
                  <p className="font-medium text-lg">{formatPrice(purchase.amount_cents)}</p>
                </div>
              </div>)}
          </div>}
      </div>

      <Separator />

      {/* Settings */}
      <div className="space-y-6">
        {/* Language */}
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <Label className="flex items-center gap-2 text-base font-medium">
              <Globe className="h-4 w-4" />
              {t('common.language')}
            </Label>
            <p className="text-sm text-muted-foreground">{t('profile.chooseLanguage')}</p>
          </div>
          <Select
            value={profile.locale || 'en'}
            onValueChange={value => {
              const updatedProfile = { ...profile, locale: value };
              setProfile(updatedProfile);
              debouncedSave(updatedProfile);
              i18n.changeLanguage(value);
              document.documentElement.lang = value;
            }}
          >
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SUPPORTED_LANGUAGES.map((lang) => (
                <SelectItem key={lang.code} value={lang.code}>
                  <span className="mr-2">{lang.flag}</span> {lang.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Separator />

        {/* Theme */}
        <div className="flex items-center justify-between">
          <div className="space-y-1">
            <Label className="flex items-center gap-2 text-base font-medium">
              {getThemeIcon()}
              {t('profile.theme')}
            </Label>
            <p className="text-sm text-muted-foreground">
              Current: {effectiveTheme === 'dark' ? t('profile.dark') : t('profile.light')} mode
            </p>
          </div>
          <Select value={theme} onValueChange={(value: 'light' | 'dark' | 'system') => setTheme(value)}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="light">
                <div className="flex items-center gap-2">
                  <Sun className="h-4 w-4" />
                  {t('profile.light')}
                </div>
              </SelectItem>
              <SelectItem value="dark">
                <div className="flex items-center gap-2">
                  <Moon className="h-4 w-4" />
                  {t('profile.dark')}
                </div>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Separator />

        {/* Marketing emails (GDPR-compliant explicit consent) */}
        <div className="flex items-center justify-between">
          <div className="space-y-1 pr-4">
            <Label className="flex items-center gap-2 text-base font-medium">
              <Mail className="h-4 w-4" />
              Marketing emails
            </Label>
            <p className="text-sm text-muted-foreground">
              Receive updates, tips, and promotions. You can change this at any time. Important account notifications (purchases, story completions) will still be sent.
            </p>
          </div>
          <Switch
            checked={!!profile.marketing_consent}
            onCheckedChange={(checked) => saveMarketingConsent(checked)}
            aria-label="Marketing emails"
          />
        </div>

        <Separator />

        {/* Actions */}
        <div className="space-y-4">
          <Button
            variant="outline"
            className="w-full justify-start"
            onClick={handlePasswordReset}
            disabled={resetingPassword}
          >
            <Key className="h-4 w-4 mr-2" />
            {resetingPassword ? t('common.loading') : t('profile.changePassword')}
          </Button>

          <Button variant="outline" className="w-full justify-start" onClick={() => navigate('/app/support')}>
            <HelpCircle className="h-4 w-4 mr-2" />
            {t('profile.supportCenter')}
          </Button>

          <Button variant="outline" className="w-full justify-start" onClick={() => {
            if (Capacitor.isNativePlatform()) {
              Browser.open({ url: 'mailto:support@kidsnovel.com' });
            } else {
              window.open('mailto:support@kidsnovel.com', '_blank');
            }
          }}>
            <HelpCircle className="h-4 w-4 mr-2" />
            {t('profile.helpCenter')}
          </Button>

          <Button variant="destructive" className="w-full justify-start" onClick={handleLogout}>
            <LogOut className="h-4 w-4 mr-2" />
            {t('common.signOut')}
          </Button>
        </div>
      </div>
      </div>
    </div>
  );
};
