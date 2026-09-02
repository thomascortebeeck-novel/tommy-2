import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { useQueryClient } from '@tanstack/react-query';

export const useDeepLinks = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const listener = App.addListener('appUrlOpen', (event) => {
      try {
        const url = new URL(event.url);
        let path = url.pathname;

        // Handle kidsnovel:// custom scheme
        if (event.url.startsWith('kidsnovel://')) {
          path = '/' + event.url.replace('kidsnovel://', '');
        }

        // Refresh token balance if returning from purchase
        if (url.searchParams.get('payment') === 'success' || url.searchParams.get('action') === 'buy-tokens') {
          queryClient.invalidateQueries({ queryKey: ['tokenBalance'] });
        }

        // Navigate to the internal route if it's an app path
        if (path.startsWith('/app/') || path.startsWith('/auth/')) {
          navigate(path + url.search);
        }
      } catch {
        // Ignore malformed URLs
      }
    });

    return () => {
      listener.then((l) => l.remove());
    };
  }, [navigate, queryClient]);
};
