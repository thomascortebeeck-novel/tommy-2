import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Loader2 } from 'lucide-react';
import { api } from '@/integrations/api/client';
import { useRealtimeBriefs } from '@/hooks/useRealtimeBriefs';
import { BriefDetail } from './BriefDetail';

export const BriefList: React.FC<{ reloadKey: number }> = ({ reloadKey }) => {
  const [briefs, setBriefs] = useState<any[]>([]);
  const [detail, setDetail] = useState<{ brief: any; assets: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  // Tracks the currently-open brief id so the realtime handler can re-open it
  // without depending on `detail` state (keeps the subscription stable).
  const openIdRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setBriefs(await api.get<any[]>('/api/admin/social/briefs')); }
    catch (e) { console.error('Failed to load briefs', e); }
    finally { setLoading(false); }
  }, []);

  const openBrief = useCallback(async (id: string) => {
    openIdRef.current = id;
    try { setDetail(await api.get(`/api/admin/social/briefs/${id}`)); }
    catch (e) { console.error('Failed to open brief', e); }
  }, []);

  useEffect(() => { load(); }, [load, reloadKey]);
  // Realtime: any mirror change refetches the list (cheap) + re-opens the open
  // detail by id (read from a ref, so the subscription never re-subscribes).
  const onBriefsChange = useCallback(() => {
    load();
    if (openIdRef.current) openBrief(openIdRef.current);
  }, [load, openBrief]);
  useRealtimeBriefs(onBriefsChange);

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  return (
    <div className="grid grid-cols-3 gap-4">
      <div className="col-span-1 space-y-2">
        {briefs.length === 0 && <p className="text-sm text-muted-foreground">No briefs yet.</p>}
        {briefs.map((b) => (
          <Card key={b.id} className={`cursor-pointer ${detail?.brief.id === b.id ? 'border-primary' : ''}`} onClick={() => openBrief(b.id)}>
            <CardContent className="p-3">
              <p className="text-sm font-medium truncate">{b.campaign_slug}</p>
              <p className="text-[11px] text-muted-foreground truncate">{b.raw_prompt}</p>
              <p className="text-[10px] text-muted-foreground mt-1">{b.status}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <div className="col-span-2">
        {detail ? <BriefDetail brief={detail.brief} assets={detail.assets} onChange={() => openBrief(detail.brief.id)} />
                : <p className="text-sm text-muted-foreground">Select a brief.</p>}
      </div>
    </div>
  );
};
