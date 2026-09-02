import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { RefreshCw, Check, X, TrendingUp, TrendingDown, Euro } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LineChart, Line } from 'recharts';

// ─── Types matching the backend admin/costs routes ──────────────────────────

interface CostsOverview {
  month: string;
  daysElapsed: number;
  daysInMonth: number;
  costs: {
    fixed: { mtd: number; eom: number; monthly: number };
    stripe_fees: { mtd: number; eom: number };
    ai: {
      mtd: number;
      eom: number;
      source: 'openrouter_api' | 'db_estimate';
      stories_this_month: number;
      characters_this_month: number;
    };
    total: { mtd: number; eom: number };
  };
  revenue: { stripe: { mtd: number; eom: number } };
  margin: { mtd_pct: number; eom_pct: number };
}

interface CostConfigRow {
  key: string;
  value_eur: string | number;
  unit: string | null;
  description: string | null;
  category: string | null;
  updated_at: string;
  updated_by: string | null;
}

interface StripeDayRow {
  snapshot_date: string;
  fees: number;
  revenue: number;
}

interface AiBreakdown {
  period: { from: string; to: string };
  breakdown: Array<{ model: string; count: number; unit_price: number; subtotal: number }>;
  total_pages_this_month: number;
}

// ─── Utilities ───────────────────────────────────────────────────────────────

const fmt = (n: number | undefined) =>
  typeof n === 'number' ? `€${n.toFixed(2)}` : '—';

const fmtPct = (n: number | undefined) =>
  typeof n === 'number' ? `${n.toFixed(1)}%` : '—';

// ─── Sub-components ──────────────────────────────────────────────────────────

function HeadlineCard({ data }: { data: CostsOverview }) {
  const marginColor =
    data.margin.eom_pct >= 80 ? 'text-green-600' :
    data.margin.eom_pct >= 60 ? 'text-blue-600' :
    data.margin.eom_pct >= 30 ? 'text-amber-600' : 'text-red-600';
  const TrendIcon = data.margin.eom_pct >= 60 ? TrendingUp : TrendingDown;

  return (
    <Card className="bg-gradient-to-br from-yellow-50 to-blue-50">
      <CardHeader>
        <CardTitle className="flex items-center justify-between">
          <span>{data.month} — cost vs revenue</span>
          <Badge variant="outline">Day {data.daysElapsed} of {data.daysInMonth}</Badge>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid md:grid-cols-4 gap-4">
          <div>
            <p className="text-xs text-muted-foreground">Total cost MTD</p>
            <p className="text-2xl font-semibold">{fmt(data.costs.total.mtd)}</p>
            <p className="text-xs text-muted-foreground">→ {fmt(data.costs.total.eom)} EoM</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Revenue MTD</p>
            <p className="text-2xl font-semibold text-green-700">{fmt(data.revenue.stripe.mtd)}</p>
            <p className="text-xs text-muted-foreground">→ {fmt(data.revenue.stripe.eom)} EoM</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Gross margin (projected)</p>
            <p className={`text-2xl font-semibold ${marginColor} flex items-center gap-2`}>
              <TrendIcon className="h-5 w-5" /> {fmtPct(data.margin.eom_pct)}
            </p>
            <p className="text-xs text-muted-foreground">MTD {fmtPct(data.margin.mtd_pct)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Net profit (projected)</p>
            <p className="text-2xl font-semibold text-indigo-700">
              {fmt(data.revenue.stripe.eom - data.costs.total.eom)}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function CostBreakdownCard({ data }: { data: CostsOverview }) {
  const rows = [
    { label: 'Fixed infra (prorated)', mtd: data.costs.fixed.mtd, eom: data.costs.fixed.eom, note: `€${data.costs.fixed.monthly.toFixed(2)}/mo baseline` },
    { label: 'Stripe fees', mtd: data.costs.stripe_fees.mtd, eom: data.costs.stripe_fees.eom, note: 'From Stripe balance_transactions API' },
    {
      label: 'AI spend (OpenRouter)',
      mtd: data.costs.ai.mtd,
      eom: data.costs.ai.eom,
      note: data.costs.ai.source === 'openrouter_api'
        ? 'From OpenRouter /credits API (exact)'
        : `DB estimate: ${data.costs.ai.stories_this_month} stories + ${data.costs.ai.characters_this_month} characters`,
    },
  ];

  return (
    <Card>
      <CardHeader><CardTitle>Cost breakdown</CardTitle></CardHeader>
      <CardContent>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="pb-2">Line</th>
              <th className="pb-2 text-right">MTD</th>
              <th className="pb-2 text-right">Projected EoM</th>
              <th className="pb-2 text-muted-foreground hidden md:table-cell">Source</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.label} className="border-b last:border-b-0">
                <td className="py-2">{r.label}</td>
                <td className="py-2 text-right font-mono">{fmt(r.mtd)}</td>
                <td className="py-2 text-right font-mono">{fmt(r.eom)}</td>
                <td className="py-2 text-xs text-muted-foreground hidden md:table-cell">{r.note}</td>
              </tr>
            ))}
            <tr className="font-semibold bg-muted/30">
              <td className="py-2">Total</td>
              <td className="py-2 text-right font-mono">{fmt(data.costs.total.mtd)}</td>
              <td className="py-2 text-right font-mono">{fmt(data.costs.total.eom)}</td>
              <td />
            </tr>
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

function StripeDrill() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'costs', 'stripe-tx'],
    queryFn: () => api.get<StripeDayRow[]>('/api/admin/costs/stripe/transactions?days=30'),
  });

  if (isLoading) return <Card><CardContent className="py-6 text-sm text-muted-foreground">Loading Stripe transactions…</CardContent></Card>;
  if (!data || data.length === 0) {
    return (
      <Card>
        <CardHeader><CardTitle>Stripe fees — last 30 days</CardTitle></CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            No snapshots yet. Click <strong>Refresh now</strong> above or wait for the daily 02:03 UTC cron.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader><CardTitle>Stripe fees vs revenue — last 30 days</CardTitle></CardHeader>
      <CardContent>
        <ResponsiveContainer width="100%" height={240}>
          <BarChart data={data}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis dataKey="snapshot_date" tickFormatter={d => d.slice(5)} />
            <YAxis tickFormatter={v => `€${v}`} />
            <Tooltip formatter={(v: number) => fmt(v)} />
            <Bar dataKey="revenue" fill="#64754c" name="Revenue" />
            <Bar dataKey="fees" fill="#da805a" name="Fees" />
          </BarChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  );
}

function AiDrill() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'costs', 'ai-by-model'],
    queryFn: () => api.get<AiBreakdown>('/api/admin/costs/ai/by-model'),
  });

  if (isLoading) return <Card><CardContent className="py-6 text-sm text-muted-foreground">Loading AI breakdown…</CardContent></Card>;
  if (!data) return null;

  return (
    <Card>
      <CardHeader><CardTitle>AI spend by model ({data.period.from} → {data.period.to})</CardTitle></CardHeader>
      <CardContent>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th className="pb-2">Model</th>
              <th className="pb-2 text-right">Count</th>
              <th className="pb-2 text-right">Unit price</th>
              <th className="pb-2 text-right">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {data.breakdown.map(r => (
              <tr key={r.model} className="border-b last:border-b-0">
                <td className="py-2">{r.model}</td>
                <td className="py-2 text-right font-mono">{r.count}</td>
                <td className="py-2 text-right font-mono">€{Number(r.unit_price).toFixed(4)}</td>
                <td className="py-2 text-right font-mono">{fmt(r.subtotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-muted-foreground mt-3">
          {data.total_pages_this_month} total pages generated this month. Unit prices come from cost_config — edit them below if rates change.
        </p>
      </CardContent>
    </Card>
  );
}

function ConfigEditor() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'costs', 'config'],
    queryFn: () => api.get<CostConfigRow[]>('/api/admin/costs/config'),
  });
  const qc = useQueryClient();
  const [edits, setEdits] = useState<Record<string, string>>({});

  const update = useMutation({
    mutationFn: ({ key, value }: { key: string; value: number }) =>
      api.put(`/api/admin/costs/config/${encodeURIComponent(key)}`, { value_eur: value }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'costs'] });
    },
  });

  if (isLoading) return <Card><CardContent className="py-6 text-sm text-muted-foreground">Loading config…</CardContent></Card>;
  if (!data) return null;

  const grouped = data.reduce((acc, row) => {
    const cat = row.category || 'other';
    (acc[cat] = acc[cat] || []).push(row);
    return acc;
  }, {} as Record<string, CostConfigRow[]>);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Unit prices &amp; fixed costs</CardTitle>
        <p className="text-xs text-muted-foreground">
          Edit any value and click the check mark. Changes apply immediately to all cost calculations.
        </p>
      </CardHeader>
      <CardContent className="space-y-6">
        {Object.entries(grouped).map(([category, rows]) => (
          <div key={category}>
            <h4 className="text-xs font-semibold uppercase text-muted-foreground mb-2">{category}</h4>
            <table className="w-full text-sm">
              <tbody>
                {rows.map(row => {
                  const currentValue = String(row.value_eur);
                  const editValue = edits[row.key];
                  const isDirty = editValue !== undefined && editValue !== currentValue;
                  return (
                    <tr key={row.key} className="border-b last:border-b-0">
                      <td className="py-2 pr-3 w-full">
                        <code className="text-xs text-muted-foreground">{row.key}</code>
                        {row.description && <div className="text-xs text-muted-foreground mt-0.5">{row.description}</div>}
                      </td>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-muted-foreground">€</span>
                          <Input
                            className="h-8 w-28 font-mono text-right"
                            value={editValue ?? currentValue}
                            onChange={e => setEdits({ ...edits, [row.key]: e.target.value })}
                          />
                        </div>
                        <div className="text-xs text-muted-foreground text-right">{row.unit}</div>
                      </td>
                      <td className="py-2 w-16">
                        {isDirty && (
                          <div className="flex gap-1">
                            <Button
                              size="icon"
                              variant="outline"
                              className="h-7 w-7"
                              onClick={() => {
                                const v = Number(editValue);
                                if (Number.isFinite(v) && v >= 0) update.mutate({ key: row.key, value: v });
                                setEdits(prev => { const { [row.key]: _, ...rest } = prev; return rest; });
                              }}
                            >
                              <Check className="h-3 w-3" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              className="h-7 w-7"
                              onClick={() => setEdits(prev => { const { [row.key]: _, ...rest } = prev; return rest; })}
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

// ─── Main component ─────────────────────────────────────────────────────────

export function CostsManager() {
  const qc = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['admin', 'costs', 'overview'],
    queryFn: () => api.get<CostsOverview>('/api/admin/costs/overview'),
  });

  const refresh = useMutation({
    mutationFn: () => api.post('/api/admin/costs/refresh', {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'costs'] });
    },
  });

  if (isLoading) return <div className="p-6 text-sm text-muted-foreground">Loading cost overview…</div>;
  if (error) return <div className="p-6 text-sm text-red-600">Failed to load: {String((error as Error).message)}</div>;
  if (!data) return null;

  return (
    <div className="space-y-4 mt-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold flex items-center gap-2">
            <Euro className="h-5 w-5" /> Cost tracking
          </h2>
          <p className="text-sm text-muted-foreground">
            Real-time view of fixed infra, Stripe fees, and AI spend across all providers.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refresh.mutate()}
          disabled={refresh.isPending}
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${refresh.isPending ? 'animate-spin' : ''}`} />
          {refresh.isPending ? 'Refreshing…' : 'Refresh now'}
        </Button>
      </div>

      <HeadlineCard data={data} />
      <CostBreakdownCard data={data} />
      <div className="grid md:grid-cols-2 gap-4">
        <StripeDrill />
        <AiDrill />
      </div>
      <ConfigEditor />
    </div>
  );
}

export default CostsManager;
