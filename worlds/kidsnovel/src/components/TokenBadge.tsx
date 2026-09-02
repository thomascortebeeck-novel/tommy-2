import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/contexts/AuthContext';
import { PurchaseModal } from '@/components/character/PurchaseModal';

// Inline SVG — the shipped golden-token-*.png files are JPEGs (no alpha)
// so they always render on an opaque square, visible in both themes.
// This SVG scales cleanly and has a real transparent background.
const GoldCoinIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
    <defs>
      <radialGradient id="goldCoinGrad" cx="0.35" cy="0.3" r="0.8">
        <stop offset="0%" stopColor="#fff3a8" />
        <stop offset="55%" stopColor="#f5c842" />
        <stop offset="100%" stopColor="#b8860b" />
      </radialGradient>
    </defs>
    <circle cx="12" cy="12" r="10.5" fill="url(#goldCoinGrad)" stroke="#8b6914" strokeWidth="0.8" />
    <circle cx="12" cy="12" r="7.5" fill="none" stroke="#8b6914" strokeWidth="0.6" opacity="0.5" />
    <path d="M12 6.5l1.5 3.4L17 10.5l-2.7 2.2.9 3.5L12 14.3l-3.2 1.9.9-3.5L7 10.5l3.5-0.6z" fill="#fff8dc" opacity="0.95" />
  </svg>
);

export const TokenBadge: React.FC = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);

  const { data: balance = 0 } = useQuery({
    queryKey: ['tokenBalance', user?.uid],
    queryFn: async () => {
      if (!user) return 0;
      const data = await api.get<{ balance: number }>('/api/tokens/balance');
      return data?.balance || 0;
    },
    enabled: !!user,
    refetchInterval: 10000, // Refresh every 10 seconds
  });

  if (!user) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setShowPurchaseModal(true)}
        aria-label={`${balance} tokens — tap to buy more`}
        className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 transition-transform hover:scale-105 active:scale-95"
      >
        <Badge variant="secondary" className="flex items-center gap-2 px-3 py-1.5 cursor-pointer">
          <GoldCoinIcon className="h-5 w-5" />
          <span className="font-semibold">{balance}</span>
        </Badge>
      </button>
      <PurchaseModal
        open={showPurchaseModal}
        onOpenChange={setShowPurchaseModal}
        onPurchaseComplete={() => {
          queryClient.invalidateQueries({ queryKey: ['tokenBalance'] });
          queryClient.invalidateQueries({ queryKey: ['tokens'] });
        }}
      />
    </>
  );
};
