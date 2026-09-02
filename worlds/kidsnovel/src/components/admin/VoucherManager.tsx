import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { api } from '@/integrations/api/client';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Plus, Trash2, Gift, Copy, Check, Ticket } from 'lucide-react';

interface Voucher {
  id: string;
  code: string;
  tokens: number;
  max_uses: number;
  times_used: number;
  expires_at: string | null;
  created_by: string;
  is_active: boolean;
  created_at: string;
  redemptions: number;
}

export const VoucherManager: React.FC = () => {
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const { toast } = useToast();

  // Create form
  const [code, setCode] = useState('');
  const [tokens, setTokens] = useState(10);
  const [maxUses, setMaxUses] = useState(1);
  const [expiresAt, setExpiresAt] = useState('');
  const [bulkCount, setBulkCount] = useState(1);

  useEffect(() => { loadVouchers(); }, []);

  const loadVouchers = async () => {
    try {
      const data = await api.get<any>('/api/admin/vouchers');
      setVouchers(Array.isArray(data) ? data : []);
    } catch { setVouchers([]); }
    finally { setLoading(false); }
  };

  const handleCreate = async () => {
    if (bulkCount <= 1 && !code.trim()) return;
    setCreating(true);
    try {
      await api.post('/api/admin/vouchers', {
        code: code.trim().toUpperCase() || undefined,
        tokens,
        max_uses: maxUses,
        expires_at: expiresAt || undefined,
        count: bulkCount > 1 ? bulkCount : undefined,
      });
      toast({ title: `Voucher${bulkCount > 1 ? 's' : ''} created! 🎟️` });
      setCode(''); setTokens(10); setMaxUses(1); setExpiresAt(''); setBulkCount(1);
      setShowCreate(false);
      loadVouchers();
    } catch (error: any) {
      toast({ title: 'Failed to create', description: error?.message || 'Try a different code.', variant: 'destructive' });
    } finally { setCreating(false); }
  };

  const toggleActive = async (id: string, active: boolean) => {
    try {
      await api.patch(`/api/admin/vouchers/${id}`, { is_active: active });
      setVouchers(prev => prev.map(v => v.id === id ? { ...v, is_active: active } : v));
    } catch { toast({ title: 'Failed to update', variant: 'destructive' }); }
  };

  const deleteVoucher = async (id: string) => {
    if (!confirm('Delete this voucher?')) return;
    try {
      await api.delete(`/api/admin/vouchers/${id}`);
      setVouchers(prev => prev.filter(v => v.id !== id));
      toast({ title: 'Voucher deleted' });
    } catch { toast({ title: 'Failed to delete', variant: 'destructive' }); }
  };

  const copyCode = (voucherId: string, voucherCode: string) => {
    navigator.clipboard.writeText(voucherCode);
    setCopiedId(voucherId);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const activeVouchers = vouchers.filter(v => v.is_active);
  const totalRedemptions = vouchers.reduce((sum, v) => sum + (v.redemptions || v.times_used || 0), 0);
  const totalTokensGiven = vouchers.reduce((sum, v) => sum + (v.redemptions || v.times_used || 0) * v.tokens, 0);

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-4 gap-4">
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <Ticket className="h-5 w-5 mx-auto mb-1 text-purple-600" />
          <p className="text-2xl font-bold">{vouchers.length}</p>
          <p className="text-xs text-muted-foreground">Total Vouchers</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <p className="text-2xl font-bold text-green-600">{activeVouchers.length}</p>
          <p className="text-xs text-muted-foreground">Active</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <p className="text-2xl font-bold">{totalRedemptions}</p>
          <p className="text-xs text-muted-foreground">Redemptions</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <Gift className="h-5 w-5 mx-auto mb-1 text-amber-500" />
          <p className="text-2xl font-bold">{totalTokensGiven}</p>
          <p className="text-xs text-muted-foreground">Tokens Given</p>
        </CardContent></Card>
      </div>

      {/* Create button */}
      <div className="flex justify-between items-center">
        <h3 className="font-semibold text-sm">{vouchers.length} vouchers</h3>
        <Button size="sm" onClick={() => setShowCreate(!showCreate)}>
          <Plus className="h-4 w-4 mr-1" />{showCreate ? 'Cancel' : 'Create Voucher'}
        </Button>
      </div>

      {/* Create form */}
      {showCreate && (
        <Card className="bg-white border-primary/30">
          <CardContent className="pt-5 space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Code {bulkCount > 1 && '(prefix)'}</Label>
                <Input value={code} onChange={(e) => setCode(e.target.value)} placeholder={bulkCount > 1 ? 'KIDS' : 'WELCOME50'} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Tokens to grant</Label>
                <Input type="number" min={1} value={tokens} onChange={(e) => setTokens(parseInt(e.target.value) || 1)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Max uses per voucher</Label>
                <Input type="number" min={1} value={maxUses} onChange={(e) => setMaxUses(parseInt(e.target.value) || 1)} />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Expires at</Label>
                <Input type="date" value={expiresAt} onChange={(e) => setExpiresAt(e.target.value)} />
              </div>
            </div>
            <div className="flex items-center gap-4">
              <div className="space-y-1">
                <Label className="text-xs">Generate multiple unique codes?</Label>
                <Input type="number" min={1} max={100} value={bulkCount} onChange={(e) => setBulkCount(parseInt(e.target.value) || 1)} className="w-24" />
              </div>
              <p className="text-xs text-muted-foreground mt-4">
                {bulkCount > 1 ? `Will create ${bulkCount} unique codes like ${(code || 'KIDS').toUpperCase()}-A3B2C1` : 'Single voucher with exact code'}
              </p>
            </div>
            <Button onClick={handleCreate} disabled={creating || (bulkCount <= 1 && !code.trim())}>
              {creating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Gift className="h-4 w-4 mr-2" />}
              Create {bulkCount > 1 ? `${bulkCount} Vouchers` : 'Voucher'}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Voucher list */}
      {vouchers.length === 0 ? (
        <Card className="bg-white"><CardContent className="py-12 text-center text-muted-foreground">
          <Gift className="h-12 w-12 mx-auto mb-4 opacity-50" />
          <p>No vouchers yet. Create one to give free tokens to testers!</p>
        </CardContent></Card>
      ) : (
        <div className="space-y-2">
          {vouchers.map(v => {
            const isExpired = v.expires_at && new Date(v.expires_at) < new Date();
            const isFullyUsed = v.times_used >= v.max_uses;
            return (
              <Card key={v.id} className={`bg-white ${!v.is_active || isExpired || isFullyUsed ? 'opacity-60' : ''}`}>
                <CardContent className="py-3 px-4">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <button onClick={() => copyCode(v.id, v.code)} className="flex items-center gap-1 font-mono text-sm font-bold bg-vanilla-light px-3 py-1 rounded-lg hover:bg-vanilla transition-colors" title="Click to copy">
                        {v.code}
                        {copiedId === v.id ? <Check className="h-3 w-3 text-green-500" /> : <Copy className="h-3 w-3 text-muted-foreground" />}
                      </button>
                      <div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-[10px]">{v.tokens} tokens</Badge>
                          <Badge variant={v.is_active && !isExpired && !isFullyUsed ? 'default' : 'outline'} className="text-[10px]">
                            {!v.is_active ? 'disabled' : isExpired ? 'expired' : isFullyUsed ? 'fully used' : 'active'}
                          </Badge>
                          <span className="text-[10px] text-muted-foreground">{v.times_used}/{v.max_uses} used</span>
                        </div>
                        <div className="flex gap-2 text-[10px] text-muted-foreground mt-0.5">
                          {v.expires_at && <span>Expires: {new Date(v.expires_at).toLocaleDateString()}</span>}
                          <span>Created: {new Date(v.created_at).toLocaleDateString()}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch checked={v.is_active} onCheckedChange={(checked) => toggleActive(v.id, checked)} />
                      <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => deleteVoucher(v.id)}>
                        <Trash2 className="h-3.5 w-3.5 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};
