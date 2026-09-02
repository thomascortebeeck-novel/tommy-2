import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { api } from '@/integrations/api/client';
import { useToast } from '@/hooks/use-toast';

interface Asset {
  id: string; asset_type: string; aspect_ratio: string; platform_fit: string | null;
  result_url: string | null; status: string; cost_credits: number | null;
  critic_verdict: { verdict?: string; checks?: { name: string; ok: boolean; reason: string }[] } | null;
  scenes: any[] | null; promoted_to_post_id: string | null; caption: string | null;
}
interface Brief { id: string; campaign_slug: string; status: string; estimated_cost_credits: number | null; }

export const BriefDetail: React.FC<{ brief: Brief; assets: Asset[]; onChange: () => void }> = ({ brief, assets, onChange }) => {
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const act = async (fn: () => Promise<any>, label: string) => {
    setBusy(label);
    try { await fn(); onChange(); } catch (e: any) { toast({ title: 'Failed', description: e?.message, variant: 'destructive' }); }
    finally { setBusy(null); }
  };

  const approveCost = () => act(() => api.post(`/api/admin/social/briefs/${brief.id}/approve-cost`), 'cost');
  const approve = (id: string) => act(() => api.post(`/api/admin/social/brief-assets/${id}/approve`), id);
  const reject = (id: string) => act(() => api.post(`/api/admin/social/brief-assets/${id}/reject`), id);
  const regenerate = (id: string) => {
    const notes = window.prompt('Regenerate notes (what to fix)?') || '';
    return act(() => api.post(`/api/admin/social/brief-assets/${id}/regenerate`, { notes }), id);
  };
  const promote = (id: string) => act(() => api.post(`/api/admin/social/brief-assets/${id}/promote-to-post`), id);

  const verdictColor = (v?: string) =>
    v === 'pass' ? 'border-green-500 text-green-700' : v === 'reject' ? 'border-red-500 text-red-700' : 'border-amber-500 text-amber-700';

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="font-medium">{brief.campaign_slug}</span>
        <Badge variant="outline">{brief.status}</Badge>
        {brief.status === 'awaiting_cost_approval' && (
          <Button size="sm" disabled={busy === 'cost'} onClick={approveCost}>
            Approve cost ({brief.estimated_cost_credits ?? '?'} cr) & generate
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        {assets.map((a) => (
          <div key={a.id} className="border rounded p-2 space-y-2 bg-white">
            <div className="w-full h-40 bg-muted rounded overflow-hidden flex items-center justify-center">
              {a.result_url ? (
                a.asset_type === 'video'
                  ? <video src={a.result_url} className="w-full h-full object-cover" controls muted />
                  : <img src={a.result_url} alt="" className="w-full h-full object-cover" />
              ) : <span className="text-xs text-muted-foreground">{a.status}</span>}
            </div>
            <div className="flex items-center gap-2 text-[11px]">
              <Badge variant="outline">{a.asset_type} · {a.aspect_ratio}</Badge>
              {a.critic_verdict?.verdict && (
                <Badge variant="outline" className={verdictColor(a.critic_verdict.verdict)}>
                  critic: {a.critic_verdict.verdict}
                </Badge>
              )}
              <span className="text-muted-foreground">{a.cost_credits ?? '—'} cr</span>
            </div>
            {a.critic_verdict?.checks && (
              <ul className="text-[10px] text-muted-foreground list-disc pl-4">
                {a.critic_verdict.checks.filter((c) => !c.ok).map((c) => <li key={c.name}>{c.name}: {c.reason}</li>)}
              </ul>
            )}
            {a.status === 'needs_review' && (
              <div className="flex flex-wrap gap-1">
                <Button size="sm" className="h-6 text-[10px]" disabled={busy === a.id} onClick={() => approve(a.id)}>Approve</Button>
                <Button size="sm" variant="outline" className="h-6 text-[10px]" disabled={busy === a.id} onClick={() => regenerate(a.id)}>Regenerate</Button>
                <Button size="sm" variant="outline" className="h-6 text-[10px]" disabled={busy === a.id} onClick={() => reject(a.id)}>Reject</Button>
              </div>
            )}
            {a.status === 'approved' && !a.promoted_to_post_id && (
              <Button size="sm" className="h-6 text-[10px]" disabled={busy === a.id} onClick={() => promote(a.id)}>Promote to post</Button>
            )}
            {a.promoted_to_post_id && <Badge variant="outline" className="text-[10px] border-green-500 text-green-700">Promoted</Badge>}
          </div>
        ))}
      </div>
    </div>
  );
};
