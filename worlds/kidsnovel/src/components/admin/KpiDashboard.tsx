import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Users, BookOpen, Sparkles, Coins, DollarSign, Star, TrendingUp, Percent } from 'lucide-react';
import { BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

interface AdminStats {
  total_users: number;
  total_characters: number;
  total_stories: number;
  completed_stories: number;
  total_tokens_purchased: number;
  total_revenue: number;
  avg_feedback_score: number;
  total_feedback: number;
  paid_users: number;
  conversion_rate: number;
  stories_over_time: { period: string; stories: number }[];
  signups_over_time: { period: string; signups: number }[];
  revenue_over_time: { period: string; revenue: number; purchases: number }[];
  stories_by_status: { status: string; count: number }[];
  stories_by_language: { language: string; count: number }[];
  top_themes: { theme: string; count: number }[];
  characters_by_style: { style: string; count: number }[];
}

const RANGES = [
  { value: '7d', label: '7 Days' },
  { value: '30d', label: '30 Days' },
  { value: '90d', label: '90 Days' },
  { value: '1y', label: '1 Year' },
  { value: 'all', label: 'All Time' },
];

const GROUP_BY = [
  { value: 'day', label: 'Daily' },
  { value: 'week', label: 'Weekly' },
  { value: 'month', label: 'Monthly' },
];

const PIE_COLORS = ['#b3d5f6', '#fbf2a6', '#e2ddf7', '#da805a', '#64754c', '#82ca9d', '#ffc658', '#ff7300'];

const LANG_MAP: Record<string, string> = { en: 'English', nl: 'Dutch', fr: 'French', de: 'German', es: 'Spanish' };

/** Safely convert any value to a finite number */
function safeNum(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

/** Safely convert any value to a string */
function safeStr(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

/** Safely convert API array fields — ensures each item has only primitive values */
function safeArray<T>(arr: unknown, mapper: (item: any) => T): T[] {
  if (!Array.isArray(arr)) return [];
  try {
    return arr.map(mapper);
  } catch {
    return [];
  }
}

export const KpiDashboard: React.FC = () => {
  const [range, setRange] = useState('30d');
  const [groupBy, setGroupBy] = useState('day');

  const { data: stats, isLoading, isError } = useQuery({
    queryKey: ['admin-stats', range, groupBy],
    queryFn: async (): Promise<AdminStats | null> => {
      try {
        const raw = await api.get<any>(`/api/admin/stats?range=${range}&groupBy=${groupBy}`);
        if (!raw || typeof raw !== 'object' || raw.error) return null;

        // Map everything to safe primitives — this is where we prevent error #62
        return {
          total_users: safeNum(raw.total_users),
          total_characters: safeNum(raw.total_characters),
          total_stories: safeNum(raw.total_stories),
          completed_stories: safeNum(raw.completed_stories),
          total_tokens_purchased: safeNum(raw.total_tokens_purchased),
          total_revenue: safeNum(raw.total_revenue),
          avg_feedback_score: safeNum(raw.avg_feedback_score),
          total_feedback: safeNum(raw.total_feedback),
          paid_users: safeNum(raw.paid_users),
          conversion_rate: safeNum(raw.conversion_rate),
          stories_over_time: safeArray(raw.stories_over_time, (i) => ({
            period: safeStr(i.period),
            stories: safeNum(i.stories),
          })),
          signups_over_time: safeArray(raw.signups_over_time, (i) => ({
            period: safeStr(i.period),
            signups: safeNum(i.signups),
          })),
          revenue_over_time: safeArray(raw.revenue_over_time, (i) => ({
            period: safeStr(i.period),
            revenue: safeNum(i.revenue),
            purchases: safeNum(i.purchases),
          })),
          stories_by_status: safeArray(raw.stories_by_status, (i) => ({
            status: safeStr(i.status),
            count: safeNum(i.count),
          })),
          stories_by_language: safeArray(raw.stories_by_language, (i) => ({
            language: safeStr(i.language),
            count: safeNum(i.count),
          })),
          top_themes: safeArray(raw.top_themes, (i) => ({
            theme: safeStr(i.theme),
            count: safeNum(i.count),
          })),
          characters_by_style: safeArray(raw.characters_by_style, (i) => ({
            style: safeStr(i.style),
            count: safeNum(i.count),
          })),
        };
      } catch {
        return null;
      }
    },
    retry: false,
  });

  if (isLoading) {
    return <div className="flex justify-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" /></div>;
  }

  if (isError || !stats) {
    return (
      <Card className="border-yellow-200 bg-yellow-50 mt-4">
        <CardContent className="p-4 text-yellow-800 text-sm">
          KPI endpoint not available. Ensure the admin API is deployed.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6 mt-4">
      {/* Date range & grouping controls */}
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div className="flex gap-1">
          {RANGES.map(r => (
            <Button key={r.value} variant={range === r.value ? 'default' : 'outline'} size="sm" onClick={() => setRange(r.value)}>
              {r.label}
            </Button>
          ))}
        </div>
        <div className="flex gap-1">
          {GROUP_BY.map(g => (
            <Button key={g.value} variant={groupBy === g.value ? 'default' : 'outline'} size="sm" onClick={() => setGroupBy(g.value)}>
              {g.label}
            </Button>
          ))}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card><CardContent className="p-4 text-center">
          <Users className="h-5 w-5 mx-auto mb-1 text-blue-600" />
          <div className="text-2xl font-bold">{stats.total_users}</div>
          <div className="text-xs text-muted-foreground">Total Users</div>
        </CardContent></Card>
        <Card><CardContent className="p-4 text-center">
          <BookOpen className="h-5 w-5 mx-auto mb-1 text-green-600" />
          <div className="text-2xl font-bold">{stats.completed_stories}/{stats.total_stories}</div>
          <div className="text-xs text-muted-foreground">Completed / Total Stories</div>
        </CardContent></Card>
        <Card><CardContent className="p-4 text-center">
          <DollarSign className="h-5 w-5 mx-auto mb-1 text-emerald-600" />
          <div className="text-2xl font-bold">{'\u20AC'}{stats.total_revenue.toFixed(2)}</div>
          <div className="text-xs text-muted-foreground">Total Revenue</div>
        </CardContent></Card>
        <Card><CardContent className="p-4 text-center">
          <Percent className="h-5 w-5 mx-auto mb-1 text-purple-600" />
          <div className="text-2xl font-bold">{stats.conversion_rate.toFixed(1)}%</div>
          <div className="text-xs text-muted-foreground">{'Conversion (' + stats.paid_users + ' paid)'}</div>
        </CardContent></Card>
        <Card><CardContent className="p-4 text-center">
          <Sparkles className="h-5 w-5 mx-auto mb-1 text-purple-600" />
          <div className="text-2xl font-bold">{stats.total_characters}</div>
          <div className="text-xs text-muted-foreground">Characters Created</div>
        </CardContent></Card>
        <Card><CardContent className="p-4 text-center">
          <Coins className="h-5 w-5 mx-auto mb-1 text-amber-500" />
          <div className="text-2xl font-bold">{stats.total_tokens_purchased}</div>
          <div className="text-xs text-muted-foreground">Tokens Purchased</div>
        </CardContent></Card>
        <Card><CardContent className="p-4 text-center">
          <Star className="h-5 w-5 mx-auto mb-1 text-amber-500" />
          <div className="text-2xl font-bold">{stats.avg_feedback_score > 0 ? stats.avg_feedback_score.toFixed(1) + '/5' : '\u2014'}</div>
          <div className="text-xs text-muted-foreground">{'Avg Feedback (' + stats.total_feedback + ')'}</div>
        </CardContent></Card>
        <Card><CardContent className="p-4 text-center">
          <TrendingUp className="h-5 w-5 mx-auto mb-1 text-blue-600" />
          <div className="text-2xl font-bold">{stats.total_users > 0 ? (stats.total_stories / stats.total_users).toFixed(1) : '0'}</div>
          <div className="text-xs text-muted-foreground">Stories per User</div>
        </CardContent></Card>
      </div>

      {/* Charts Row 1: Stories + Revenue over time */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-sm">Stories Created</CardTitle></CardHeader>
          <CardContent>
            {stats.stories_over_time.length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={stats.stories_over_time}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="stories" fill="#b3d5f6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : <p className="text-center text-muted-foreground py-12">No data for this period</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">{'Revenue (\u20AC)'}</CardTitle></CardHeader>
          <CardContent>
            {stats.revenue_over_time.length > 0 ? (
              <ResponsiveContainer width="100%" height={250}>
                <LineChart data={stats.revenue_over_time}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis />
                  <Tooltip formatter={(v: number | string) => ['\u20AC' + Number(v).toFixed(2), 'Revenue']} />
                  <Line type="monotone" dataKey="revenue" stroke="#64754c" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : <p className="text-center text-muted-foreground py-12">No revenue data for this period</p>}
          </CardContent>
        </Card>
      </div>

      {/* Charts Row 2: Signups + Purchases over time */}
      <div className="grid md:grid-cols-2 gap-4">
        <Card>
          <CardHeader><CardTitle className="text-sm">User Signups</CardTitle></CardHeader>
          <CardContent>
            {stats.signups_over_time.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={stats.signups_over_time}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="signups" fill="#e2ddf7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : <p className="text-center text-muted-foreground py-8">No signup data</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">Purchases</CardTitle></CardHeader>
          <CardContent>
            {stats.revenue_over_time.length > 0 ? (
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={stats.revenue_over_time}>
                  <CartesianGrid strokeDasharray="3 3" />
                  <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} />
                  <Tooltip />
                  <Bar dataKey="purchases" fill="#fbf2a6" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            ) : <p className="text-center text-muted-foreground py-8">No purchase data</p>}
          </CardContent>
        </Card>
      </div>

      {/* Breakdowns Row — using simple lists instead of PieCharts to avoid rendering issues */}
      <div className="grid md:grid-cols-4 gap-4">
        {/* Stories by Status */}
        <Card>
          <CardHeader><CardTitle className="text-sm">Story Status</CardTitle></CardHeader>
          <CardContent>
            {stats.stories_by_status.length > 0 ? (
              <div className="space-y-2">
                {stats.stories_by_status.map((s, i) => (
                  <div key={s.status || i} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                      <span className="text-xs">{s.status || 'unknown'}</span>
                    </div>
                    <Badge variant="outline" className="text-[10px]">{s.count}</Badge>
                  </div>
                ))}
              </div>
            ) : <p className="text-xs text-muted-foreground">No data</p>}
          </CardContent>
        </Card>

        {/* Stories by Language */}
        <Card>
          <CardHeader><CardTitle className="text-sm">Languages</CardTitle></CardHeader>
          <CardContent>
            {stats.stories_by_language.length > 0 ? (
              <div className="space-y-2">
                {stats.stories_by_language.map((s, i) => (
                  <div key={s.language || i} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                      <span className="text-xs">{LANG_MAP[s.language] || s.language || 'unknown'}</span>
                    </div>
                    <Badge variant="outline" className="text-[10px]">{s.count}</Badge>
                  </div>
                ))}
              </div>
            ) : <p className="text-xs text-muted-foreground">No data</p>}
          </CardContent>
        </Card>

        {/* Top Themes */}
        <Card>
          <CardHeader><CardTitle className="text-sm">Popular Themes</CardTitle></CardHeader>
          <CardContent>
            {stats.top_themes.length > 0 ? (
              <div className="space-y-2">
                {stats.top_themes.slice(0, 6).map((item, i) => (
                  <div key={item.theme || i} className="flex items-center justify-between text-sm">
                    <span className="text-xs truncate">{item.theme || 'unknown'}</span>
                    <Badge variant="outline" className="text-[10px]">{item.count}</Badge>
                  </div>
                ))}
              </div>
            ) : <p className="text-xs text-muted-foreground">No data</p>}
          </CardContent>
        </Card>

        {/* Characters by Style */}
        <Card>
          <CardHeader><CardTitle className="text-sm">Art Styles</CardTitle></CardHeader>
          <CardContent>
            {stats.characters_by_style.length > 0 ? (
              <div className="space-y-2">
                {stats.characters_by_style.map((item, i) => (
                  <div key={item.style || i} className="flex items-center justify-between text-sm">
                    <div className="flex items-center gap-2">
                      <div className="w-3 h-3 rounded-full flex-shrink-0" style={{ background: PIE_COLORS[i % PIE_COLORS.length] }} />
                      <span className="text-xs">{item.style || 'unknown'}</span>
                    </div>
                    <Badge variant="outline" className="text-[10px]">{item.count}</Badge>
                  </div>
                ))}
              </div>
            ) : <p className="text-xs text-muted-foreground">No data</p>}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};
