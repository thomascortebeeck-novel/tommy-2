import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ExternalLink, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { api } from '@/integrations/api/client';
import { useToast } from '@/components/ui/use-toast';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

interface PurchaseModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPurchaseComplete?: () => void;
}

const TOKEN_PACKS = [
  { tokens: 20, price: 4.99, popular: false },
  { tokens: 50, price: 9.99, popular: true },
  { tokens: 100, price: 17.49, popular: false },
];

const WEB_STORE_URL = 'https://kidsnovel.com/app/home?action=buy-tokens';

export const PurchaseModal: React.FC<PurchaseModalProps> = ({
  open,
  onOpenChange,
  onPurchaseComplete,
}) => {
  const { t } = useTranslation();
  const [isLoading, setIsLoading] = useState(false);
  const { user } = useAuth();
  const { toast } = useToast();
  const isNative = Capacitor.isNativePlatform();

  const handleNativePurchase = async () => {
    await Browser.open({ url: WEB_STORE_URL });
    onOpenChange(false);
  };

  const handleWebPurchase = async (tokenPack: typeof TOKEN_PACKS[0]) => {
    setIsLoading(true);
    try {
      const data = await api.post<{ url: string }>('/api/checkout/create', { tokenPack });
      window.open(data.url, '_blank');
      onOpenChange(false);
      onPurchaseComplete?.();
    } catch (error) {
      console.error('Purchase error:', error);
      toast({
        title: 'Payment Error',
        description: 'Failed to create checkout session. Please try again.',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Native app: redirect to web store
  if (isNative) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('auth.purchase.nativeRedirectTitle')}</DialogTitle>
            <DialogDescription className="text-left">
              {t('auth.purchase.nativeRedirectDesc')}
            </DialogDescription>
          </DialogHeader>
          <Button variant="hero" size="lg" className="w-full" onClick={handleNativePurchase}>
            <ExternalLink className="h-4 w-4 mr-2" />
            {t('auth.purchase.openWebStore')}
          </Button>
        </DialogContent>
      </Dialog>
    );
  }

  // Web: show token packs matching landing page pricing style
  // Mobile order: Most Popular (50) → 20 → 100. Desktop order: 20 → 50 → 100.
  const orderClass = (pack: typeof TOKEN_PACKS[0]) => {
    if (pack.popular) return 'order-1 md:order-2';
    if (pack.tokens === 20) return 'order-2 md:order-1';
    return 'order-3 md:order-3';
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-2xl text-center">{t('landing.pricing.title')}</DialogTitle>
          <DialogDescription className="text-center">
            {t('landing.pricing.subtitle')}
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 md:grid md:grid-cols-3 md:gap-4 mt-4">
          {TOKEN_PACKS.map((pack) => (
            <Card
              key={pack.tokens}
              className={`relative text-center hover:shadow-card transition-smooth ${orderClass(pack)} ${
                pack.popular ? 'ring-2 ring-primary shadow-card md:scale-105' : ''
              }`}
            >
              {pack.popular && (
                <Badge className="absolute -top-3 left-1/2 transform -translate-x-1/2 bg-primary text-foreground text-xs">
                  {t('landing.pricing.mostPopular')}
                </Badge>
              )}
              <CardHeader className="pb-2 pt-6 md:pt-6">
                <CardTitle className="text-xl md:text-xl">{pack.tokens} {t('common.tokens')}</CardTitle>
                <div className="text-5xl md:text-3xl font-bold mt-3 md:mt-2">{'\u20AC'}{pack.price}</div>
              </CardHeader>
              <CardContent className="pt-0 space-y-4 md:space-y-3 pb-6 px-6 md:px-4">
                <p className="text-sm md:text-xs text-muted-foreground">
                  {t('landing.pricing.pagesValue', { pages: pack.tokens })}
                </p>
                <Button
                  className="w-full min-h-12"
                  variant={pack.popular ? 'hero' : 'default'}
                  onClick={() => handleWebPurchase(pack)}
                  disabled={isLoading}
                >
                  {isLoading ? t('common.loading') : t('common.getStarted')}
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>

        <VoucherInput onRedeemed={() => { onOpenChange(false); onPurchaseComplete?.(); }} />
      </DialogContent>
    </Dialog>
  );
};

// Voucher input component
const VoucherInput: React.FC<{ onRedeemed: () => void }> = ({ onRedeemed }) => {
  const [showVoucher, setShowVoucher] = useState(false);
  const [voucherCode, setVoucherCode] = useState('');
  const [redeeming, setRedeeming] = useState(false);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const handleRedeem = async () => {
    if (!voucherCode.trim()) return;
    setRedeeming(true);
    setMessage(null);
    try {
      const result = await api.post<{ success: boolean; tokens: number; message: string }>('/api/admin/vouchers/redeem', {
        code: voucherCode.trim(),
      });
      setMessage({ text: result.message || `${result.tokens} tokens added!`, type: 'success' });
      toast({ title: '🎉 Voucher redeemed!', description: result.message });
      setVoucherCode('');
      // Invalidate every token-balance query so the TokenBadge in the top bar,
      // the StoryNew page, and the CharacterNew page all refetch immediately.
      // The codebase historically uses two different keys (['tokenBalance']
      // and ['tokens']); hit both so nothing is missed.
      queryClient.invalidateQueries({ queryKey: ['tokenBalance'] });
      queryClient.invalidateQueries({ queryKey: ['tokens'] });
      setTimeout(onRedeemed, 1500);
    } catch (error: any) {
      const msg = error?.message || 'Invalid voucher code';
      setMessage({ text: msg, type: 'error' });
    } finally {
      setRedeeming(false);
    }
  };

  return (
    <div className="border-t pt-4 mt-2">
      <button onClick={() => setShowVoucher(!showVoucher)} className="text-sm text-primary hover:underline flex items-center gap-1 mx-auto">
        {showVoucher ? 'Hide voucher input' : 'Have a voucher code?'}
      </button>
      {showVoucher && (
        <div className="mt-3 flex gap-2">
          <Input
            value={voucherCode}
            onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
            placeholder="Enter voucher code"
            className="font-mono uppercase"
            onKeyDown={(e) => e.key === 'Enter' && handleRedeem()}
          />
          <Button onClick={handleRedeem} disabled={redeeming || !voucherCode.trim()} variant="outline">
            {redeeming ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Redeem'}
          </Button>
        </div>
      )}
      {message && (
        <p className={`text-sm mt-2 text-center ${message.type === 'success' ? 'text-green-600' : 'text-destructive'}`}>
          {message.text}
        </p>
      )}
    </div>
  );
};
