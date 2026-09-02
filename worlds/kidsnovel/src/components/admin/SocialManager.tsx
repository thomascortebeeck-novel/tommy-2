import React, { useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { api } from '@/integrations/api/client';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '@/integrations/firebase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import {
  Upload,
  Loader2,
  Instagram,
  Video,
  Image as ImageIcon,
  Trash2,
  Edit as EditIcon,
  CheckCircle,
  Clock,
  AlertCircle,
  ExternalLink,
  BarChart3,
  Calendar as CalendarIcon,
  Link2,
  Link2Off,
  Send,
  Music2,
} from 'lucide-react';
import { BriefForm } from './social/BriefForm';
import { BriefList } from './social/BriefList';

// ── Types ────────────────────────────────────────────────────────────
interface SocialPostResult {
  id: string;
  platform: 'instagram_feed' | 'instagram_reel' | 'tiktok';
  platform_post_id: string | null;
  platform_post_url: string | null;
  published_at: string | null;
  error: string | null;
  metrics: Record<string, number> | null;
  metrics_updated_at: string | null;
}

interface SocialPost {
  id: string;
  title: string | null;
  caption: string;
  media_url: string;
  media_path: string | null;
  media_type: 'image' | 'video';
  media_width: number | null;
  media_height: number | null;
  media_duration_seconds: number | null;
  platforms: string[];
  scheduled_at: string | null;
  status: 'draft' | 'scheduled' | 'published' | 'failed';
  created_at: string;
  results?: SocialPostResult[];
}

// ── Platform specs (client-side validation) ─────────────────────────
const PLATFORM_SPECS = {
  instagram_feed: {
    name: 'Instagram Feed',
    icon: Instagram,
    accepts: ['image', 'video'] as const,
    // Accepted feed ratios: 4:5 (0.80) to 1.91:1 (1.91)
    minRatio: 0.8,
    maxRatio: 1.91,
    maxSeconds: 60,
    recommendedLabel: '4:5 (1080×1350)',
  },
  instagram_reel: {
    name: 'Instagram Reel',
    icon: Video,
    accepts: ['video'] as const,
    minRatio: 0.5625, // 9/16
    maxRatio: 0.5625,
    minSeconds: 3,
    maxSeconds: 90,
    recommendedLabel: '9:16 (1080×1920), 5-90s',
  },
  tiktok: {
    name: 'TikTok',
    icon: Video,
    accepts: ['video'] as const,
    minRatio: 0.5625,
    maxRatio: 0.5625,
    minSeconds: 3,
    maxSeconds: 600,
    recommendedLabel: '9:16 (1080×1920)',
  },
} as const;

type PlatformKey = keyof typeof PLATFORM_SPECS;
const PLATFORM_KEYS: PlatformKey[] = ['instagram_feed', 'instagram_reel', 'tiktok'];

// ── Media validation ────────────────────────────────────────────────
interface MediaInfo {
  type: 'image' | 'video';
  width: number;
  height: number;
  durationSeconds: number | null;
}

async function analyseMedia(file: File): Promise<MediaInfo> {
  const isVideo = file.type.startsWith('video/');
  const url = URL.createObjectURL(file);
  try {
    if (isVideo) {
      return await new Promise<MediaInfo>((resolve, reject) => {
        const video = document.createElement('video');
        video.preload = 'metadata';
        video.muted = true;
        video.src = url;
        video.onloadedmetadata = () => {
          resolve({
            type: 'video',
            width: video.videoWidth,
            height: video.videoHeight,
            durationSeconds: video.duration,
          });
        };
        video.onerror = () => reject(new Error('Could not read video metadata'));
      });
    }
    return await new Promise<MediaInfo>((resolve, reject) => {
      const img = new Image();
      img.src = url;
      img.onload = () => resolve({ type: 'image', width: img.naturalWidth, height: img.naturalHeight, durationSeconds: null });
      img.onerror = () => reject(new Error('Could not read image dimensions'));
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

type ValidationLevel = 'ok' | 'warning' | 'error';

interface ValidationResult {
  level: ValidationLevel;
  message: string;
}

function validateForPlatform(info: MediaInfo | null, platform: PlatformKey): ValidationResult {
  if (!info) return { level: 'warning', message: 'No media yet' };
  const spec = PLATFORM_SPECS[platform];

  if (!(spec.accepts as readonly string[]).includes(info.type)) {
    return { level: 'error', message: `${spec.name} requires ${spec.accepts.join(' or ')}` };
  }

  const ratio = info.width / info.height;
  if (ratio < spec.minRatio - 0.02 || ratio > spec.maxRatio + 0.02) {
    const actual = ratio.toFixed(2);
    return { level: 'error', message: `Aspect ratio ${actual} outside ${spec.minRatio}–${spec.maxRatio}` };
  }

  if (info.type === 'video' && info.durationSeconds !== null) {
    if ('minSeconds' in spec && info.durationSeconds < (spec as any).minSeconds) {
      return { level: 'error', message: `Too short (${info.durationSeconds.toFixed(1)}s). Min ${(spec as any).minSeconds}s` };
    }
    if (info.durationSeconds > spec.maxSeconds) {
      return { level: 'error', message: `Too long (${info.durationSeconds.toFixed(1)}s). Max ${spec.maxSeconds}s` };
    }
  }

  return { level: 'ok', message: `OK (${spec.recommendedLabel})` };
}

// ── Create / Edit Post modal ────────────────────────────────────────
interface CreatePostDialogProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const CreatePostDialog: React.FC<CreatePostDialogProps> = ({ open, onClose, onSaved }) => {
  const { user } = useAuth();
  const { toast } = useToast();

  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [mediaInfo, setMediaInfo] = useState<MediaInfo | null>(null);
  const [selectedPlatforms, setSelectedPlatforms] = useState<PlatformKey[]>(['instagram_feed']);
  const [scheduleAt, setScheduleAt] = useState('');
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  const resetForm = () => {
    setTitle('');
    setCaption('');
    setFile(null);
    setMediaInfo(null);
    setSelectedPlatforms(['instagram_feed']);
    setScheduleAt('');
    setUploadProgress(0);
  };

  const handleFileChange = async (f: File | undefined) => {
    if (!f) return;
    if (!(f.type.startsWith('image/') || f.type.startsWith('video/'))) {
      toast({ title: 'Unsupported file', description: 'Use an image or video', variant: 'destructive' });
      return;
    }
    try {
      const info = await analyseMedia(f);
      setFile(f);
      setMediaInfo(info);
    } catch (err: any) {
      toast({ title: 'Could not read media', description: err?.message || '', variant: 'destructive' });
    }
  };

  const togglePlatform = (p: PlatformKey) => {
    setSelectedPlatforms((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));
  };

  const canSubmit =
    !!caption.trim() &&
    !!file &&
    !!mediaInfo &&
    selectedPlatforms.length > 0 &&
    selectedPlatforms.every((p) => validateForPlatform(mediaInfo, p).level !== 'error');

  const handleSave = async () => {
    if (!canSubmit || !file || !mediaInfo || !user) return;
    setSaving(true);
    try {
      // 1. Upload media to Firebase Storage at a social-media/ prefix
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
      const objectPath = `social-media/${user.uid}/${Date.now()}.${ext}`;
      const storageRef = ref(storage, objectPath);
      setUploadProgress(10);
      await uploadBytes(storageRef, file, { contentType: file.type });
      setUploadProgress(70);
      const downloadUrl = await getDownloadURL(storageRef);
      setUploadProgress(90);

      // 2. Create the post record
      await api.post('/api/admin/social/posts', {
        title: title || null,
        caption,
        media_url: downloadUrl,
        media_path: objectPath,
        media_type: mediaInfo.type,
        media_width: mediaInfo.width,
        media_height: mediaInfo.height,
        media_duration_seconds: mediaInfo.durationSeconds,
        platforms: selectedPlatforms,
        scheduled_at: scheduleAt ? new Date(scheduleAt).toISOString() : null,
      });

      setUploadProgress(100);
      toast({ title: scheduleAt ? 'Post scheduled' : 'Draft saved' });
      resetForm();
      onSaved();
      onClose();
    } catch (err: any) {
      console.error(err);
      toast({ title: 'Failed to save', description: err?.message || '', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { resetForm(); onClose(); } }}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create social post</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>Internal title (optional)</Label>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Launch teaser" />
          </div>

          <div className="space-y-2">
            <Label>Caption *</Label>
            <Textarea
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Write your post caption..."
              className="min-h-[120px]"
              maxLength={2200}
            />
            <p className="text-[10px] text-muted-foreground text-right">{caption.length} / 2200</p>
          </div>

          <div className="space-y-2">
            <Label>Media *</Label>
            <div className="flex items-center gap-3">
              <label className="flex-1 flex items-center justify-center border-2 border-dashed rounded-lg p-6 cursor-pointer hover:bg-vanilla-light/30">
                <input
                  type="file"
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                />
                <div className="text-center">
                  <Upload className="h-6 w-6 mx-auto mb-1 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">
                    {file ? file.name : 'Click to upload image or video'}
                  </p>
                  {mediaInfo && (
                    <p className="text-[10px] text-muted-foreground mt-1">
                      {mediaInfo.width}×{mediaInfo.height}
                      {mediaInfo.durationSeconds !== null ? ` · ${mediaInfo.durationSeconds.toFixed(1)}s` : ''}
                    </p>
                  )}
                </div>
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <Label>Publish to *</Label>
            <div className="space-y-2">
              {PLATFORM_KEYS.map((p) => {
                const spec = PLATFORM_SPECS[p];
                const Icon = spec.icon;
                const validation = validateForPlatform(mediaInfo, p);
                const selected = selectedPlatforms.includes(p);
                return (
                  <div
                    key={p}
                    className={`flex items-start gap-3 p-3 rounded border ${selected ? 'bg-vanilla-light/50 border-primary' : 'bg-white'}`}
                  >
                    <Checkbox
                      checked={selected}
                      onCheckedChange={() => togglePlatform(p)}
                      className="mt-0.5"
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Icon className="h-4 w-4" />
                        <span className="font-medium text-sm">{spec.name}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">Recommended: {spec.recommendedLabel}</p>
                      {mediaInfo && (
                        <div className="mt-1">
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${
                              validation.level === 'ok'
                                ? 'border-green-500 text-green-700'
                                : validation.level === 'warning'
                                ? 'border-amber-500 text-amber-700'
                                : 'border-red-500 text-red-700'
                            }`}
                          >
                            {validation.message}
                          </Badge>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Label>Schedule for (leave empty for draft)</Label>
            <Input type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} />
          </div>

          {saving && uploadProgress > 0 && (
            <div className="w-full bg-muted rounded-full h-1.5">
              <div className="bg-primary h-1.5 rounded-full transition-all" style={{ width: `${uploadProgress}%` }} />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => { resetForm(); onClose(); }} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!canSubmit || saving}>
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            {scheduleAt ? 'Schedule post' : 'Save draft'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ── Mark-published dialog ────────────────────────────────────────────
interface MarkPublishedDialogProps {
  post: SocialPost;
  platform: PlatformKey;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const MarkPublishedDialog: React.FC<MarkPublishedDialogProps> = ({ post, platform, open, onClose, onSaved }) => {
  const [url, setUrl] = useState('');
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const save = async () => {
    setSaving(true);
    try {
      await api.post(`/api/admin/social/posts/${post.id}/mark-published`, {
        platform,
        platform_post_url: url || null,
      });
      toast({ title: 'Marked as published' });
      setUrl('');
      onSaved();
      onClose();
    } catch (err: any) {
      toast({ title: 'Failed', description: err?.message || '', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Mark {PLATFORM_SPECS[platform].name} as published</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Paste the URL of the live post so we can link to it from the dashboard.
        </p>
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." autoFocus />
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            Confirm published
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ── Metrics edit dialog ──────────────────────────────────────────────
interface MetricsDialogProps {
  post: SocialPost;
  platform: PlatformKey;
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

const MetricsDialog: React.FC<MetricsDialogProps> = ({ post, platform, open, onClose, onSaved }) => {
  const existing = post.results?.find((r) => r.platform === platform);
  const [metrics, setMetrics] = useState({
    views: existing?.metrics?.views ?? 0,
    likes: existing?.metrics?.likes ?? 0,
    comments: existing?.metrics?.comments ?? 0,
    shares: existing?.metrics?.shares ?? 0,
    reach: existing?.metrics?.reach ?? 0,
    impressions: existing?.metrics?.impressions ?? 0,
  });
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  const save = async () => {
    setSaving(true);
    try {
      await api.post(`/api/admin/social/posts/${post.id}/metrics`, { platform, metrics });
      toast({ title: 'Metrics saved' });
      onSaved();
      onClose();
    } catch (err: any) {
      toast({ title: 'Failed', description: err?.message || '', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Update metrics — {PLATFORM_SPECS[platform].name}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          {(Object.keys(metrics) as Array<keyof typeof metrics>).map((key) => (
            <div key={key} className="space-y-1">
              <Label className="capitalize text-xs">{key}</Label>
              <Input
                type="number"
                min={0}
                value={metrics[key]}
                onChange={(e) => setMetrics({ ...metrics, [key]: Number(e.target.value) || 0 })}
              />
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
            Save metrics
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

// ── Types for connections ───────────────────────────────────────────
interface SocialConnection {
  platform: 'instagram' | 'tiktok';
  account_name: string | null;
  external_id: string | null;
  scopes: string | null;
  expires_at: string | null;
  connected_at: string;
}
interface ConnectionsResponse {
  connections: SocialConnection[];
  config: { meta_configured: boolean; tiktok_configured: boolean };
}

// ── Main SocialManager ──────────────────────────────────────────────
export const SocialManager: React.FC = () => {
  const [posts, setPosts] = useState<SocialPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [publishDialog, setPublishDialog] = useState<{ post: SocialPost; platform: PlatformKey } | null>(null);
  const [metricsDialog, setMetricsDialog] = useState<{ post: SocialPost; platform: PlatformKey } | null>(null);
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [connConfig, setConnConfig] = useState<{ meta_configured: boolean; tiktok_configured: boolean }>({ meta_configured: false, tiktok_configured: false });
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [briefReloadKey, setBriefReloadKey] = useState(0);
  const [briefFormOpen, setBriefFormOpen] = useState(false);
  const { toast } = useToast();

  const load = async () => {
    setLoading(true);
    try {
      const data = await api.get<SocialPost[]>('/api/admin/social/posts');
      setPosts(Array.isArray(data) ? data : []);
    } catch (err: any) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const loadConnections = async () => {
    try {
      const data = await api.get<ConnectionsResponse>('/api/admin/social/connections');
      setConnections(Array.isArray(data?.connections) ? data.connections : []);
      setConnConfig(data?.config || { meta_configured: false, tiktok_configured: false });
    } catch { /* 404 until deployed */ }
  };

  useEffect(() => {
    load();
    loadConnections();
    // Surface OAuth callback feedback via query params
    const params = new URLSearchParams(window.location.search);
    if (params.get('connected')) {
      toast({ title: `Connected to ${params.get('connected')}` });
      // Clean the URL
      window.history.replaceState({}, '', window.location.pathname);
    } else if (params.get('oauth_error')) {
      toast({ title: 'Connection failed', description: params.get('oauth_error') || '', variant: 'destructive' });
      window.history.replaceState({}, '', window.location.pathname);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const connectPlatform = async (platform: 'instagram' | 'tiktok') => {
    try {
      // Backend returns the platform's OAuth URL as JSON (authenticated).
      // We then open that URL in a new tab for the user to complete consent.
      const { url } = await api.get<{ url: string }>(`/api/admin/social/connect/${platform}`);
      if (url) window.open(url, '_blank');
    } catch (err: any) {
      toast({ title: 'Could not start OAuth flow', description: err?.message || '', variant: 'destructive' });
    }
  };

  const disconnectPlatform = async (platform: 'instagram' | 'tiktok') => {
    if (!confirm(`Disconnect ${platform}?`)) return;
    try {
      await api.delete(`/api/admin/social/connections/${platform}`);
      toast({ title: `${platform} disconnected` });
      loadConnections();
    } catch (err: any) {
      toast({ title: 'Failed to disconnect', description: err?.message, variant: 'destructive' });
    }
  };

  const publishNow = async (post: SocialPost) => {
    if (!confirm(`Publish "${post.title || 'this post'}" to ${post.platforms.join(', ')} now?`)) return;
    setPublishingId(post.id);
    try {
      const result = await api.post<{ status: string; results: Record<string, any> }>(`/api/admin/social/posts/${post.id}/publish`);
      if (result.status === 'published') {
        toast({ title: 'Post published', description: 'All platforms succeeded.' });
      } else {
        const errors = Object.entries(result.results || {})
          .filter(([, r]: any) => !r.success)
          .map(([p, r]: any) => `${p}: ${r.error}`)
          .join('; ');
        toast({ title: 'Publish had errors', description: errors, variant: 'destructive' });
      }
      load();
    } catch (err: any) {
      toast({ title: 'Publish failed', description: err?.message, variant: 'destructive' });
    } finally {
      setPublishingId(null);
    }
  };

  const igConnection = connections.find(c => c.platform === 'instagram');
  const tiktokConnection = connections.find(c => c.platform === 'tiktok');

  const deletePost = async (id: string) => {
    if (!confirm('Delete this post? This cannot be undone.')) return;
    try {
      await api.delete(`/api/admin/social/posts/${id}`);
      setPosts((prev) => prev.filter((p) => p.id !== id));
      toast({ title: 'Post deleted' });
    } catch (err: any) {
      toast({ title: 'Failed to delete', variant: 'destructive' });
    }
  };

  // Derived: group by status for quick tabs
  const drafts    = useMemo(() => posts.filter((p) => p.status === 'draft'), [posts]);
  const scheduled = useMemo(() => posts.filter((p) => p.status === 'scheduled'), [posts]);
  const published = useMemo(() => posts.filter((p) => p.status === 'published'), [posts]);

  // Aggregate analytics across platforms
  const totals = useMemo(() => {
    const agg = { views: 0, likes: 0, comments: 0, shares: 0, reach: 0 };
    for (const p of published) {
      for (const r of p.results || []) {
        if (!r.metrics) continue;
        agg.views    += r.metrics.views    || 0;
        agg.likes    += r.metrics.likes    || 0;
        agg.comments += r.metrics.comments || 0;
        agg.shares   += r.metrics.shares   || 0;
        agg.reach    += r.metrics.reach    || 0;
      }
    }
    return agg;
  }, [published]);

  const renderPostCard = (post: SocialPost) => (
    <Card key={post.id} className="bg-white">
      <CardContent className="p-4">
        <div className="flex gap-4">
          <div className="w-24 h-24 rounded overflow-hidden bg-muted flex-shrink-0">
            {post.media_type === 'video' ? (
              <video src={post.media_url} className="w-full h-full object-cover" muted />
            ) : (
              <img src={post.media_url} alt="" className="w-full h-full object-cover" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <p className="font-medium text-sm truncate">{post.title || 'Untitled'}</p>
                <p className="text-xs text-muted-foreground line-clamp-2">{post.caption}</p>
              </div>
              <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => deletePost(post.id)}>
                <Trash2 className="h-3.5 w-3.5 text-destructive" />
              </Button>
            </div>
            <div className="flex flex-wrap gap-1 mt-2">
              {post.platforms.map((p) => {
                const spec = PLATFORM_SPECS[p as PlatformKey];
                if (!spec) return null;
                const result = post.results?.find((r) => r.platform === p);
                const isPublished = !!result?.published_at;
                return (
                  <div key={p} className="flex items-center gap-1">
                    <Badge
                      variant="outline"
                      className={`text-[10px] flex items-center gap-1 ${isPublished ? 'border-green-500 text-green-700' : ''}`}
                    >
                      <spec.icon className="h-3 w-3" />
                      {spec.name}
                      {isPublished && <CheckCircle className="h-3 w-3" />}
                    </Badge>
                    {result?.platform_post_url && (
                      <a href={result.platform_post_url} target="_blank" rel="noopener noreferrer">
                        <ExternalLink className="h-3 w-3 text-muted-foreground" />
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
            <div className="flex items-center gap-2 mt-2 text-[10px] text-muted-foreground">
              {post.scheduled_at && (
                <span className="flex items-center gap-1">
                  <CalendarIcon className="h-3 w-3" />
                  {new Date(post.scheduled_at).toLocaleString()}
                </span>
              )}
              <span>Status: {post.status}</span>
            </div>
            {post.status !== 'published' && (
              <div className="flex flex-wrap gap-1 mt-2">
                <Button
                  size="sm"
                  className="h-6 text-[10px]"
                  onClick={() => publishNow(post)}
                  disabled={publishingId === post.id}
                >
                  {publishingId === post.id ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Send className="h-3 w-3 mr-1" />}
                  Publish now
                </Button>
                {post.platforms.map((p) => {
                  const result = post.results?.find((r) => r.platform === p);
                  if (result?.published_at) return null;
                  const spec = PLATFORM_SPECS[p as PlatformKey];
                  return (
                    <Button
                      key={p}
                      size="sm"
                      variant="outline"
                      className="h-6 text-[10px]"
                      onClick={() => setPublishDialog({ post, platform: p as PlatformKey })}
                    >
                      Mark {spec?.name} posted
                    </Button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );

  const renderAnalyticsRow = (post: SocialPost) => (
    <Card key={post.id} className="bg-white">
      <CardContent className="p-3">
        <div className="flex gap-3 items-center">
          <div className="w-14 h-14 rounded overflow-hidden bg-muted flex-shrink-0">
            {post.media_type === 'video' ? (
              <video src={post.media_url} className="w-full h-full object-cover" muted />
            ) : (
              <img src={post.media_url} alt="" className="w-full h-full object-cover" />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{post.title || 'Untitled'}</p>
            <p className="text-xs text-muted-foreground line-clamp-1">{post.caption}</p>
          </div>
        </div>
        <div className="mt-3 space-y-2">
          {post.results?.filter((r) => r.published_at).map((r) => {
            const spec = PLATFORM_SPECS[r.platform];
            if (!spec) return null;
            const m = r.metrics || {};
            const engagementRate = m.reach && m.reach > 0
              ? (((m.likes || 0) + (m.comments || 0) + (m.shares || 0)) / m.reach) * 100
              : null;
            return (
              <div key={r.id} className="rounded border p-2 text-xs">
                <div className="flex items-center justify-between mb-1">
                  <span className="flex items-center gap-1 font-medium">
                    <spec.icon className="h-3 w-3" />
                    {spec.name}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 text-[10px]"
                    onClick={() => setMetricsDialog({ post, platform: r.platform })}
                  >
                    <EditIcon className="h-3 w-3 mr-1" /> Edit metrics
                  </Button>
                </div>
                <div className="grid grid-cols-6 gap-2 text-[11px]">
                  <div><span className="text-muted-foreground">Views</span><br/><span className="font-semibold">{(m.views || 0).toLocaleString()}</span></div>
                  <div><span className="text-muted-foreground">Likes</span><br/><span className="font-semibold">{(m.likes || 0).toLocaleString()}</span></div>
                  <div><span className="text-muted-foreground">Comments</span><br/><span className="font-semibold">{(m.comments || 0).toLocaleString()}</span></div>
                  <div><span className="text-muted-foreground">Shares</span><br/><span className="font-semibold">{(m.shares || 0).toLocaleString()}</span></div>
                  <div><span className="text-muted-foreground">Reach</span><br/><span className="font-semibold">{(m.reach || 0).toLocaleString()}</span></div>
                  <div><span className="text-muted-foreground">Eng. rate</span><br/><span className="font-semibold">{engagementRate !== null ? engagementRate.toFixed(1) + '%' : '—'}</span></div>
                </div>
              </div>
            );
          })}
          {(!post.results || post.results.every((r) => !r.published_at)) && (
            <p className="text-xs text-muted-foreground text-center py-2">Not yet published</p>
          )}
        </div>
      </CardContent>
    </Card>
  );

  return (
    <div className="space-y-4 mt-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold">Social media publishing</h2>
          <p className="text-sm text-muted-foreground">
            Connect Instagram + TikTok below, then create and schedule posts. Scheduled posts auto-publish via the platform APIs when their time comes.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Upload className="h-4 w-4 mr-2" /> New post
        </Button>
      </div>

      {/* Connections card */}
      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2"><Link2 className="h-4 w-4" /> Connected accounts</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* Instagram row */}
          <div className="flex items-center justify-between p-3 rounded border">
            <div className="flex items-center gap-3">
              <Instagram className="h-5 w-5 text-pink-600" />
              <div>
                <p className="text-sm font-medium">Instagram</p>
                {igConnection ? (
                  <p className="text-xs text-muted-foreground">
                    {igConnection.account_name ? `@${igConnection.account_name}` : 'Connected'}
                    {igConnection.expires_at && ` · expires ${new Date(igConnection.expires_at).toLocaleDateString()}`}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {connConfig.meta_configured ? 'Not connected' : 'Set META_CLIENT_ID + META_CLIENT_SECRET env vars first'}
                  </p>
                )}
              </div>
            </div>
            <div>
              {igConnection ? (
                <Button size="sm" variant="outline" onClick={() => disconnectPlatform('instagram')}>
                  <Link2Off className="h-3 w-3 mr-1" /> Disconnect
                </Button>
              ) : (
                <Button size="sm" onClick={() => connectPlatform('instagram')} disabled={!connConfig.meta_configured}>
                  <Link2 className="h-3 w-3 mr-1" /> Connect
                </Button>
              )}
            </div>
          </div>
          {/* TikTok row */}
          <div className="flex items-center justify-between p-3 rounded border">
            <div className="flex items-center gap-3">
              <Music2 className="h-5 w-5" />
              <div>
                <p className="text-sm font-medium">TikTok</p>
                {tiktokConnection ? (
                  <p className="text-xs text-muted-foreground">
                    {tiktokConnection.account_name ? `@${tiktokConnection.account_name}` : 'Connected'}
                    {tiktokConnection.expires_at && ` · expires ${new Date(tiktokConnection.expires_at).toLocaleDateString()}`}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {connConfig.tiktok_configured ? 'Not connected' : 'Set TIKTOK_CLIENT_KEY + TIKTOK_CLIENT_SECRET env vars first'}
                  </p>
                )}
              </div>
            </div>
            <div>
              {tiktokConnection ? (
                <Button size="sm" variant="outline" onClick={() => disconnectPlatform('tiktok')}>
                  <Link2Off className="h-3 w-3 mr-1" /> Disconnect
                </Button>
              ) : (
                <Button size="sm" onClick={() => connectPlatform('tiktok')} disabled={!connConfig.tiktok_configured}>
                  <Link2 className="h-3 w-3 mr-1" /> Connect
                </Button>
              )}
            </div>
          </div>
          <p className="text-[10px] text-muted-foreground">
            TikTok currently uses the "Upload to Inbox" flow — video lands as a draft in your TikTok app for final approval. Direct posting requires extended review.
          </p>
        </CardContent>
      </Card>

      <Tabs defaultValue="posts">
        <TabsList>
          <TabsTrigger value="posts">Posts ({posts.length})</TabsTrigger>
          <TabsTrigger value="analytics"><BarChart3 className="h-3 w-3 mr-1" />Analytics</TabsTrigger>
          <TabsTrigger value="briefs">AI Briefs</TabsTrigger>
        </TabsList>

        <TabsContent value="posts" className="space-y-4 mt-4">
          {loading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          ) : posts.length === 0 ? (
            <Card className="bg-white">
              <CardContent className="p-12 text-center">
                <Upload className="h-8 w-8 mx-auto mb-3 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">No posts yet. Click "New post" to get started.</p>
              </CardContent>
            </Card>
          ) : (
            <>
              {scheduled.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium mb-2 flex items-center gap-1"><Clock className="h-3 w-3" /> Scheduled ({scheduled.length})</h3>
                  <div className="space-y-2">{scheduled.map(renderPostCard)}</div>
                </div>
              )}
              {drafts.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium mb-2 flex items-center gap-1"><EditIcon className="h-3 w-3" /> Drafts ({drafts.length})</h3>
                  <div className="space-y-2">{drafts.map(renderPostCard)}</div>
                </div>
              )}
              {published.length > 0 && (
                <div>
                  <h3 className="text-sm font-medium mb-2 flex items-center gap-1"><CheckCircle className="h-3 w-3" /> Published ({published.length})</h3>
                  <div className="space-y-2">{published.map(renderPostCard)}</div>
                </div>
              )}
            </>
          )}
        </TabsContent>

        <TabsContent value="analytics" className="space-y-4 mt-4">
          <div className="grid grid-cols-5 gap-3">
            <Card className="bg-white"><CardContent className="pt-4 text-center"><p className="text-2xl font-bold">{totals.views.toLocaleString()}</p><p className="text-xs text-muted-foreground">Total views</p></CardContent></Card>
            <Card className="bg-white"><CardContent className="pt-4 text-center"><p className="text-2xl font-bold">{totals.likes.toLocaleString()}</p><p className="text-xs text-muted-foreground">Likes</p></CardContent></Card>
            <Card className="bg-white"><CardContent className="pt-4 text-center"><p className="text-2xl font-bold">{totals.comments.toLocaleString()}</p><p className="text-xs text-muted-foreground">Comments</p></CardContent></Card>
            <Card className="bg-white"><CardContent className="pt-4 text-center"><p className="text-2xl font-bold">{totals.shares.toLocaleString()}</p><p className="text-xs text-muted-foreground">Shares</p></CardContent></Card>
            <Card className="bg-white"><CardContent className="pt-4 text-center"><p className="text-2xl font-bold">{totals.reach.toLocaleString()}</p><p className="text-xs text-muted-foreground">Reach</p></CardContent></Card>
          </div>

          {published.length === 0 ? (
            <Card className="bg-white">
              <CardContent className="p-12 text-center">
                <AlertCircle className="h-8 w-8 mx-auto mb-3 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">No published posts yet.</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-2">{published.map(renderAnalyticsRow)}</div>
          )}
        </TabsContent>

        <TabsContent value="briefs" className="space-y-4 mt-4">
          <div className="flex justify-between items-center">
            <h3 className="text-sm font-medium">AI brief pipeline</h3>
            <Button size="sm" onClick={() => setBriefFormOpen((v) => !v)}>{briefFormOpen ? 'Close' : 'New brief'}</Button>
          </div>
          {briefFormOpen && <BriefForm onCreated={() => { setBriefFormOpen(false); setBriefReloadKey((k) => k + 1); }} />}
          <BriefList reloadKey={briefReloadKey} />
        </TabsContent>
      </Tabs>

      <CreatePostDialog open={createOpen} onClose={() => setCreateOpen(false)} onSaved={load} />
      {publishDialog && (
        <MarkPublishedDialog
          post={publishDialog.post}
          platform={publishDialog.platform}
          open={!!publishDialog}
          onClose={() => setPublishDialog(null)}
          onSaved={load}
        />
      )}
      {metricsDialog && (
        <MetricsDialog
          post={metricsDialog.post}
          platform={metricsDialog.platform}
          open={!!metricsDialog}
          onClose={() => setMetricsDialog(null)}
          onSaved={load}
        />
      )}
    </div>
  );
};
