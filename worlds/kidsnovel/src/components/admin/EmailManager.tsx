import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { api } from '@/integrations/api/client';
import { useToast } from '@/components/ui/use-toast';
import { Send, Mail, Zap, Clock, ArrowLeft, Loader2, BarChart3, Eye, MousePointer, AlertTriangle, CheckCircle, Users, Filter, Play, Pause, Trash2, Plus, Edit as EditIcon, RotateCcw } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';

interface Automation {
  id: string;
  name: string;
  trigger_event: string;
  description: string;
  enabled: boolean;
}

interface AudienceFilters {
  created_after?: string;
  created_before?: string;
  min_stories?: number;
  max_stories?: number;
  has_purchased?: boolean | null;
  min_tokens?: number;
  inactive_days?: number;
  active_days?: number;
  marketing_consent?: boolean;
}

export const EmailManager: React.FC = () => {
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedFlow, setSelectedFlow] = useState<string | null>(null);
  const [flowData, setFlowData] = useState<any>(null);
  const [flowLoading, setFlowLoading] = useState(false);
  const [audienceCount, setAudienceCount] = useState<number | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [autoLoading, setAutoLoading] = useState(true);
  const [editingTemplate, setEditingTemplate] = useState<string | null>(null);
  const [templateData, setTemplateData] = useState<any>(null);
  const [templateLoading, setTemplateLoading] = useState(false);
  const [templateSaving, setTemplateSaving] = useState(false);
  const { toast } = useToast();

  useEffect(() => { loadAutomations(); }, []);

  const loadAutomations = async () => {
    try {
      const data = await api.get<Automation[]>('/api/admin/automations');
      setAutomations(Array.isArray(data) ? data : []);
    } catch {
      setAutomations([]);
    }
    finally { setAutoLoading(false); }
  };

  const toggleAutomation = async (id: string, enabled: boolean) => {
    try {
      await api.patch(`/api/admin/automations/${id}`, { enabled });
      setAutomations(prev => prev.map(a => a.id === id ? { ...a, enabled } : a));
      toast({ title: enabled ? 'Automation enabled' : 'Automation paused' });
    } catch { toast({ title: 'Failed to update', variant: 'destructive' }); }
  };

  const openTemplateEditor = async (id: string) => {
    setEditingTemplate(id);
    setTemplateLoading(true);
    try {
      const data = await api.get<any>(`/api/admin/automations/${id}/template`);
      setTemplateData(data);
    } catch {
      toast({ title: 'Failed to load template', variant: 'destructive' });
      setEditingTemplate(null);
    } finally {
      setTemplateLoading(false);
    }
  };

  const saveTemplate = async () => {
    if (!editingTemplate || !templateData) return;
    setTemplateSaving(true);
    try {
      await api.put(`/api/admin/automations/${editingTemplate}/template`, {
        subject: templateData.subject,
        body_html: templateData.body_html,
      });
      toast({ title: 'Template saved' });
      setEditingTemplate(null);
      setTemplateData(null);
    } catch {
      toast({ title: 'Failed to save template', variant: 'destructive' });
    } finally {
      setTemplateSaving(false);
    }
  };

  const resetTemplate = () => {
    if (!templateData) return;
    setTemplateData({ ...templateData, subject: templateData.default_subject, body_html: templateData.default_body_html });
  };

  const insertVariable = (variable: string) => {
    const placeholder = `{${variable}}`;
    setTemplateData((prev: any) => prev ? { ...prev, body_html: (prev.body_html || '') + placeholder } : prev);
  };

  const deleteAutomation = async (id: string) => {
    if (!confirm('Delete this automation? This cannot be undone.')) return;
    try {
      await api.delete(`/api/admin/automations/${id}`);
      setAutomations(prev => prev.filter(a => a.id !== id));
      toast({ title: 'Automation deleted' });
    } catch { toast({ title: 'Failed to delete', variant: 'destructive' }); }
  };

  // Audience filters
  const [filters, setFilters] = useState<AudienceFilters>({});

  const updateFilter = (key: keyof AudienceFilters, value: any) => {
    setFilters(prev => ({ ...prev, [key]: value === '' ? undefined : value }));
    setAudienceCount(null);
  };

  const previewAudience = async () => {
    setPreviewLoading(true);
    try {
      const data = await api.post<{ count: number }>('/api/admin/audience/preview', { filters });
      setAudienceCount(data.count);
    } catch (error) {
      console.error('Preview error:', error);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSendCampaign = async () => {
    if (!subject || !body) return;
    setSending(true);
    try {
      const result = await api.post<{ sent: number; total: number }>('/api/admin/email/campaign', { subject, body, filters });
      toast({ title: 'Campaign sent! 🎉', description: `Sent to ${result.sent} of ${result.total} users.` });
      setSubject('');
      setBody('');
      setAudienceCount(null);
    } catch (error) {
      toast({ title: 'Failed to send', variant: 'destructive' });
    } finally {
      setSending(false);
    }
  };

  const openFlowAnalytics = async (flowTag: string) => {
    setSelectedFlow(flowTag);
    setFlowLoading(true);
    try {
      const data = await api.get<any>(`/api/admin/email/analytics?tag=${flowTag}`);
      setFlowData(data);
    } catch { setFlowData({ emails: [], total: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0 }); }
    finally { setFlowLoading(false); }
  };

  // Flow analytics view — look up the selected automation by id
  if (selectedFlow) {
    const flow = automations.find(a => a.id === selectedFlow);
    return (
      <div className="space-y-6">
        <Button variant="ghost" onClick={() => { setSelectedFlow(null); setFlowData(null); }}>
          <ArrowLeft className="h-4 w-4 mr-2" />Back
        </Button>
        <h3 className="text-xl font-semibold">{flow?.name || selectedFlow} — Analytics</h3>
        {flowLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : flowData && (
          <>
            <div className="grid grid-cols-5 gap-4">
              <Card className="bg-white"><CardContent className="pt-4 text-center">
                <Mail className="h-5 w-5 mx-auto mb-1 text-blue-500" />
                <p className="text-2xl font-bold">{flowData.total}</p><p className="text-xs text-muted-foreground">Sent</p>
              </CardContent></Card>
              <Card className="bg-white"><CardContent className="pt-4 text-center">
                <CheckCircle className="h-5 w-5 mx-auto mb-1 text-green-500" />
                <p className="text-2xl font-bold">{flowData.delivered}</p><p className="text-xs text-muted-foreground">Delivered</p>
              </CardContent></Card>
              <Card className="bg-white"><CardContent className="pt-4 text-center">
                <Eye className="h-5 w-5 mx-auto mb-1 text-purple-500" />
                <p className="text-2xl font-bold">{flowData.opened}</p><p className="text-xs text-muted-foreground">Opened {flowData.total > 0 && `(${((flowData.opened / flowData.total) * 100).toFixed(1)}%)`}</p>
              </CardContent></Card>
              <Card className="bg-white"><CardContent className="pt-4 text-center">
                <MousePointer className="h-5 w-5 mx-auto mb-1 text-blue-500" />
                <p className="text-2xl font-bold">{flowData.clicked}</p><p className="text-xs text-muted-foreground">Clicked</p>
              </CardContent></Card>
              <Card className="bg-white"><CardContent className="pt-4 text-center">
                <AlertTriangle className="h-5 w-5 mx-auto mb-1 text-red-500" />
                <p className="text-2xl font-bold">{flowData.bounced}</p><p className="text-xs text-muted-foreground">Bounced</p>
              </CardContent></Card>
            </div>
            <Card className="bg-white">
              <CardHeader><CardTitle className="text-sm">Recent Emails</CardTitle></CardHeader>
              <CardContent>
                {flowData.emails?.length === 0 ? <p className="text-center text-muted-foreground py-6">No emails sent yet.</p> : (
                  <div className="space-y-2">
                    {flowData.emails?.slice(0, 30).map((email: any, i: number) => (
                      <div key={i} className="flex items-center justify-between p-2 rounded border text-sm">
                        <div>
                          <p className="font-medium text-xs">{email.subject}</p>
                          <p className="text-[10px] text-muted-foreground">To: {Array.isArray(email.to) ? email.to.join(', ') : email.to}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-[10px]">{email.last_event || 'sent'}</Badge>
                          <span className="text-[10px] text-muted-foreground">{new Date(email.created_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Trigger-based automated flows — from database */}
      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Zap className="h-5 w-5 text-amber-500" />Trigger-Based Automations</CardTitle>
          <p className="text-sm text-muted-foreground">These emails send automatically when events happen in the app. Pause or delete as needed.</p>
        </CardHeader>
        <CardContent>
          {autoLoading ? (
            <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          ) : (
            <div className="space-y-3">
              {automations.map(auto => (
                <div key={auto.id} className={`flex items-center justify-between p-3 rounded-lg border ${auto.enabled ? 'bg-vanilla-light/30' : 'bg-muted/10 opacity-60'}`}>
                  <div className="flex-1 cursor-pointer" onClick={() => auto.enabled && openFlowAnalytics(auto.id)}>
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-sm">{auto.name}</p>
                      <Badge variant={auto.enabled ? 'default' : 'outline'} className="text-[10px]">
                        {auto.enabled ? 'active' : 'paused'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5"><Clock className="inline h-3 w-3 mr-1" />Trigger: {auto.trigger_event}</p>
                    {auto.description && <p className="text-[10px] text-muted-foreground">{auto.description}</p>}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    {auto.enabled && <BarChart3 className="h-4 w-4 text-muted-foreground mr-1 cursor-pointer" onClick={() => openFlowAnalytics(auto.id)} />}
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => openTemplateEditor(auto.id)} title="Edit template">
                      <EditIcon className="h-3.5 w-3.5 text-blue-500" />
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => toggleAutomation(auto.id, !auto.enabled)} title={auto.enabled ? 'Pause' : 'Enable'}>
                      {auto.enabled ? <Pause className="h-3.5 w-3.5 text-amber-500" /> : <Play className="h-3.5 w-3.5 text-green-500" />}
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => deleteAutomation(auto.id)} title="Delete">
                      <Trash2 className="h-3.5 w-3.5 text-destructive" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Batch campaign with audience builder */}
      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg"><Mail className="h-5 w-5 text-blue-500" />Send Campaign</CardTitle>
          <p className="text-sm text-muted-foreground">Build an audience segment and send a targeted email.</p>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Audience builder */}
          <div className="space-y-4 p-4 rounded-lg border bg-vanilla-light/20">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <h4 className="font-medium text-sm">Audience Segment</h4>
            </div>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Signed up after</Label>
                <Input type="date" value={filters.created_after || ''} onChange={(e) => updateFilter('created_after', e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Signed up before</Label>
                <Input type="date" value={filters.created_before || ''} onChange={(e) => updateFilter('created_before', e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Min stories created</Label>
                <Input type="number" min={0} value={filters.min_stories ?? ''} onChange={(e) => updateFilter('min_stories', e.target.value ? parseInt(e.target.value) : undefined)} placeholder="0" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max stories created</Label>
                <Input type="number" min={0} value={filters.max_stories ?? ''} onChange={(e) => updateFilter('max_stories', e.target.value ? parseInt(e.target.value) : undefined)} placeholder="∞" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Purchase status</Label>
                <Select value={filters.has_purchased === true ? 'yes' : filters.has_purchased === false ? 'no' : 'any'} onValueChange={(v) => updateFilter('has_purchased', v === 'yes' ? true : v === 'no' ? false : null)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="any">Any</SelectItem>
                    <SelectItem value="yes">Has purchased</SelectItem>
                    <SelectItem value="no">Never purchased</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Active in last X days</Label>
                <Input type="number" min={1} value={filters.active_days ?? ''} onChange={(e) => updateFilter('active_days', e.target.value ? parseInt(e.target.value) : undefined)} placeholder="e.g. 30" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Inactive for X days</Label>
                <Input type="number" min={1} value={filters.inactive_days ?? ''} onChange={(e) => updateFilter('inactive_days', e.target.value ? parseInt(e.target.value) : undefined)} placeholder="e.g. 30" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Min token balance</Label>
                <Input type="number" min={0} value={filters.min_tokens ?? ''} onChange={(e) => updateFilter('min_tokens', e.target.value ? parseInt(e.target.value) : undefined)} placeholder="0" />
              </div>
              <div className="flex items-end gap-2 pb-1">
                <div className="flex items-center gap-2">
                  <Switch checked={filters.marketing_consent || false} onCheckedChange={(v) => updateFilter('marketing_consent', v || undefined)} />
                  <Label className="text-xs">Marketing opt-in only</Label>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <Button variant="outline" size="sm" onClick={previewAudience} disabled={previewLoading}>
                {previewLoading ? <Loader2 className="h-3 w-3 mr-1 animate-spin" /> : <Users className="h-3 w-3 mr-1" />}
                Preview Audience
              </Button>
              {audienceCount !== null && (
                <Badge className="bg-primary/10 text-primary">
                  {audienceCount} users match
                </Badge>
              )}
              <Button variant="ghost" size="sm" onClick={() => { setFilters({}); setAudienceCount(null); }}>
                Clear filters
              </Button>
            </div>
          </div>

          {/* Email content */}
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Subject line</Label>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="e.g., New art styles are here! 🎨" />
            </div>
            <div className="space-y-2">
              <Label>Email body (HTML supported)</Label>
              <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="<h2>Exciting news!</h2><p>We've added new features...</p>" className="min-h-[120px] font-mono text-sm" />
            </div>
          </div>

          <Button onClick={handleSendCampaign} disabled={sending || !subject || !body} size="lg">
            <Send className="h-4 w-4 mr-2" />
            {sending ? 'Sending...' : `Send Campaign${audienceCount !== null ? ` to ${audienceCount} users` : ''}`}
          </Button>
        </CardContent>
      </Card>

      {/* Template editor dialog */}
      <Dialog open={!!editingTemplate} onOpenChange={(open) => { if (!open) { setEditingTemplate(null); setTemplateData(null); } }}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit template: {templateData?.name || editingTemplate}</DialogTitle>
          </DialogHeader>

          {templateLoading && (
            <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          )}

          {templateData && !templateLoading && (
            <div className="space-y-4">
              {/* Variable reference */}
              <div className="p-3 rounded border bg-vanilla-light/30">
                <p className="text-xs font-medium mb-2">Available variables (click to insert in body):</p>
                <div className="flex flex-wrap gap-1.5">
                  {(templateData.variables || []).map((v: string) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => insertVariable(v)}
                      className="text-[11px] font-mono bg-white border rounded px-2 py-0.5 hover:bg-primary/10 cursor-pointer"
                      title={`Inserts {${v}} in the body`}
                    >
                      {'{' + v + '}'}
                    </button>
                  ))}
                </div>
                <p className="text-[10px] text-muted-foreground mt-2">
                  Use {'{first_name}'} etc. in both subject and body. Missing values fall back to "there".
                </p>
              </div>

              <div className="space-y-2">
                <Label>Subject</Label>
                <Input
                  value={templateData.subject || ''}
                  onChange={(e) => setTemplateData({ ...templateData, subject: e.target.value })}
                  placeholder="e.g. {first_name}, welcome!"
                />
              </div>

              <div className="space-y-2">
                <Label>Body (HTML)</Label>
                <Textarea
                  value={templateData.body_html || ''}
                  onChange={(e) => setTemplateData({ ...templateData, body_html: e.target.value })}
                  className="min-h-[260px] font-mono text-xs"
                  placeholder="<h2>Hi {first_name}!</h2>..."
                />
                <p className="text-[10px] text-muted-foreground">
                  The body is wrapped in the standard KidsNovel header (logo) and footer (address, unsubscribe) automatically.
                </p>
              </div>

              {templateData.is_custom && (
                <div className="text-xs text-blue-600 flex items-center gap-1">
                  <EditIcon className="h-3 w-3" /> Using custom template — click Reset to use the default.
                </div>
              )}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={resetTemplate} disabled={!templateData || templateSaving}>
              <RotateCcw className="h-4 w-4 mr-1" /> Reset to default
            </Button>
            <Button onClick={saveTemplate} disabled={!templateData || templateSaving}>
              {templateSaving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}
              Save template
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};
