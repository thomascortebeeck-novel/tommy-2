import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Copy, Check, Share2, Gift, Users, UserPlus, ShoppingCart, MessageCircle } from 'lucide-react';
import { TopBar } from '@/components/TopBar';

interface ReferralData {
  referral_code: string;
  referral_url: string;
  stats: {
    completed: number;
    pending: number;
  };
}

export const Referral: React.FC = () => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);

  const { data: referral, isLoading, error } = useQuery<ReferralData>({
    queryKey: ['referral'],
    queryFn: () => api.get('/api/referral'),
  });

  const handleCopy = async () => {
    if (!referral?.referral_url) return;
    try {
      await navigator.clipboard.writeText(referral.referral_url);
      setCopied(true);
      toast({ title: t('referral.copied') });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ variant: 'destructive', title: t('common.error') });
    }
  };

  const handleWhatsApp = () => {
    if (!referral?.referral_url) return;
    const text = t('referral.shareMessage', { url: referral.referral_url });
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handleNativeShare = async () => {
    if (!referral?.referral_url || !navigator.share) return;
    try {
      await navigator.share({
        title: 'KidsNovel',
        text: t('referral.shareMessage', { url: referral.referral_url }),
        url: referral.referral_url,
      });
    } catch {
      // User cancelled or share failed — no action needed
    }
  };

  const canNativeShare = typeof navigator !== 'undefined' && !!navigator.share;

  return (
    <div className="min-h-screen bg-background">
      <TopBar />

      <div className="container mx-auto px-4 py-8 max-w-2xl">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-vanilla mb-4">
            <Gift className="w-8 h-8 text-foreground" />
          </div>
          <h1 className="text-2xl font-heading font-bold mb-2">{t('referral.title')}</h1>
          <p className="text-muted-foreground max-w-md mx-auto">{t('referral.description')}</p>
        </div>

        {error && (
          <Card className="mb-6 border-destructive">
            <CardContent className="p-6 text-center">
              <p className="text-destructive font-medium">{t('common.error')}</p>
              <p className="text-sm text-muted-foreground mt-1">{t('common.tryAgain')}</p>
            </CardContent>
          </Card>
        )}

        {/* Referral Link Card */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-lg">{t('referral.yourLink')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-2">
              <Input
                readOnly
                value={referral?.referral_url || ''}
                className="font-mono text-sm bg-muted"
                onClick={handleCopy}
              />
              <Button variant="default" size="icon" onClick={handleCopy} className="shrink-0">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              </Button>
            </div>

            <div className="flex gap-2 flex-wrap">
              <Button variant="default" onClick={handleCopy} className="flex-1 min-w-[140px]">
                {copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}
                {copied ? t('referral.copied') : t('referral.copyLink')}
              </Button>
              <Button variant="outline" onClick={handleWhatsApp} className="flex-1 min-w-[140px]">
                <MessageCircle className="mr-2 h-4 w-4" />
                WhatsApp
              </Button>
              {canNativeShare && (
                <Button variant="outline" onClick={handleNativeShare} className="flex-1 min-w-[140px]">
                  <Share2 className="mr-2 h-4 w-4" />
                  {t('referral.shareNative')}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Stats Card */}
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="text-lg">{t('referral.stats')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <div className="text-center p-4 rounded-xl bg-vanilla-light">
                <div className="text-3xl font-bold text-foreground">{referral?.stats.completed ?? 0}</div>
                <div className="text-sm text-muted-foreground mt-1">{t('referral.completed')}</div>
              </div>
              <div className="text-center p-4 rounded-xl bg-vanilla-light">
                <div className="text-3xl font-bold text-foreground">{referral?.stats.pending ?? 0}</div>
                <div className="text-sm text-muted-foreground mt-1">{t('referral.pending')}</div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* How It Works Card */}
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t('referral.howItWorks')}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-start gap-4">
                <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/20 shrink-0">
                  <UserPlus className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="font-medium">{t('referral.step1Title')}</p>
                  <p className="text-sm text-muted-foreground">{t('referral.step1')}</p>
                </div>
              </div>
              <div className="flex items-start gap-4">
                <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/20 shrink-0">
                  <ShoppingCart className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="font-medium">{t('referral.step2Title')}</p>
                  <p className="text-sm text-muted-foreground">{t('referral.step2')}</p>
                </div>
              </div>
              <div className="flex items-start gap-4">
                <div className="flex items-center justify-center w-10 h-10 rounded-full bg-primary/20 shrink-0">
                  <Gift className="w-5 h-5 text-primary" />
                </div>
                <div>
                  <p className="font-medium">{t('referral.step3Title')}</p>
                  <p className="text-sm text-muted-foreground">{t('referral.step3')}</p>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default Referral;
