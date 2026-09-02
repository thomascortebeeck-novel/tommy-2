import { useEffect, useState } from 'react';
import { collection, onSnapshot } from 'firebase/firestore';
import { firestore } from '@/integrations/firebase/client';

export interface BriefMirror {
  id: string;
  status: string;
  campaignSlug?: string;
  estimatedCostCredits?: number | null;
  statusError?: string | null;
}

// Subscribes to the social_briefs Firestore mirror. Returns a map keyed by id.
// The panel uses this only as a "something changed" signal + live status; the
// authoritative data is fetched from the REST API.
export function useRealtimeBriefs(onChange: () => void) {
  const [briefs, setBriefs] = useState<Record<string, BriefMirror>>({});
  useEffect(() => {
    const unsub = onSnapshot(collection(firestore, 'social_briefs'), (snap) => {
      setBriefs((prev) => {
        const next = { ...prev };
        snap.docChanges().forEach((c) => {
          if (c.type === 'removed') delete next[c.doc.id];
          else next[c.doc.id] = { id: c.doc.id, ...(c.doc.data() as any) };
        });
        return next;
      });
      onChange();
    }, (err) => console.error('useRealtimeBriefs subscription error:', err));
    return () => unsub();
  }, [onChange]);
  return briefs;
}
