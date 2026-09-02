import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '@/integrations/firebase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/integrations/api/client';
import {
  SOCIAL_PLATFORMS, ASSET_TYPES, ASPECT_RATIOS, PERSONA_SLUGS, PERSONA_LABELS,
} from '@/lib/socialBriefVocab';

export const BriefForm: React.FC<{ onCreated: () => void }> = ({ onCreated }) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [rawPrompt, setRawPrompt] = useState('');
  const [campaignSlug, setCampaignSlug] = useState('');
  const [platforms, setPlatforms] = useState<string[]>(['instagram']);
  const [assetTypes, setAssetTypes] = useState<string[]>(['image']);
  const [aspects, setAspects] = useState<string[]>(['9:16']);
  const [audience, setAudience] = useState<string>('default');
  const [abVariants, setAbVariants] = useState(1);
  const [includeLogo, setIncludeLogo] = useState(true);
  const [refFile, setRefFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  const toggle = (arr: string[], set: (v: string[]) => void, v: string) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const submit = async (thenSubmit: boolean) => {
    if (!rawPrompt.trim() || !user) return;
    setSaving(true);
    try {
      let reference_media_url: string | null = null;
      let reference_media_storage_path: string | null = null;
      if (refFile) {
        const ext = (refFile.name.split('.').pop() || 'bin').toLowerCase();
        const path = `social-briefs/${user.uid}/${Date.now()}.${ext}`;
        await uploadBytes(ref(storage, path), refFile, { contentType: refFile.type });
        reference_media_url = await getDownloadURL(ref(storage, path));
        reference_media_storage_path = path;
      }
      const brief = await api.post<{ id: string }>('/api/admin/social/briefs', {
        raw_prompt: rawPrompt, campaign_slug: campaignSlug || 'untitled',
        platforms, asset_types: assetTypes, aspect_ratios: aspects,
        target_audience_slug: audience, ab_variants: abVariants, include_logo: includeLogo,
        reference_media_url, reference_media_storage_path,
      });
      if (thenSubmit) await api.post(`/api/admin/social/briefs/${brief.id}/submit`);
      toast({ title: thenSubmit ? 'Brief submitted' : 'Draft saved' });
      setRawPrompt(''); setCampaignSlug(''); setRefFile(null);
      onCreated();
    } catch (err: any) {
      toast({ title: 'Failed', description: err?.message || '', variant: 'destructive' });
    } finally { setSaving(false); }
  };

  const chip = (active: boolean) =>
    `px-2 py-1 rounded border text-xs cursor-pointer ${active ? 'bg-vanilla-light border-primary' : 'bg-white'}`;

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="space-y-2">
        <Label>Campaign name</Label>
        <Input value={campaignSlug} onChange={(e) => setCampaignSlug(e.target.value)} placeholder="launch-be-nl" />
      </div>
      <div className="space-y-2">
        <Label>Brief *</Label>
        <Textarea value={rawPrompt} onChange={(e) => setRawPrompt(e.target.value)}
          className="min-h-[120px]" placeholder="e.g. 2 story-format images with the kidsnovel logo, parents reading a kidsnovel book on an iPad, NL-BE A/B variants" />
      </div>
      <div className="space-y-1">
        <Label>Platforms</Label>
        <div className="flex flex-wrap gap-2">
          {SOCIAL_PLATFORMS.map((p) => (
            <span key={p} className={chip(platforms.includes(p))} onClick={() => toggle(platforms, setPlatforms, p)}>{p}</span>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <Label>Asset types</Label>
        <div className="flex flex-wrap gap-2">
          {ASSET_TYPES.map((t) => (
            <span key={t} className={chip(assetTypes.includes(t))} onClick={() => toggle(assetTypes, setAssetTypes, t)}>{t}</span>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <Label>Aspect ratios</Label>
        <div className="flex flex-wrap gap-2">
          {ASPECT_RATIOS.map((a) => (
            <span key={a} className={chip(aspects.includes(a))} onClick={() => toggle(aspects, setAspects, a)}>{a}</span>
          ))}
        </div>
      </div>
      <div className="space-y-1">
        <Label>Target audience</Label>
        <select className="border rounded px-2 py-1 text-sm w-full" value={audience} onChange={(e) => setAudience(e.target.value)}>
          {PERSONA_SLUGS.map((s) => <option key={s} value={s}>{PERSONA_LABELS[s]}</option>)}
        </select>
      </div>
      <div className="flex items-center gap-4">
        <div className="space-y-1">
          <Label>A/B variants</Label>
          <Input type="number" min={1} max={6} value={abVariants}
            onChange={(e) => setAbVariants(Math.max(1, Number(e.target.value) || 1))} className="w-20" />
        </div>
        <label className="flex items-center gap-2 mt-5 text-sm">
          <Checkbox checked={includeLogo} onCheckedChange={(v) => setIncludeLogo(!!v)} /> Logo in-frame
        </label>
      </div>
      <div className="space-y-1">
        <Label>Reference image (optional)</Label>
        <input type="file" accept="image/*" onChange={(e) => setRefFile(e.target.files?.[0] || null)} />
      </div>
      <div className="flex gap-2">
        <Button variant="outline" disabled={saving || !rawPrompt.trim()} onClick={() => submit(false)}>Save draft</Button>
        <Button disabled={saving || !rawPrompt.trim()} onClick={() => submit(true)}>Submit to queue</Button>
      </div>
      <p className="text-[11px] text-muted-foreground">
        Research-agent mode (auto-ideation from ad-library data) — coming soon.
      </p>
    </div>
  );
};
