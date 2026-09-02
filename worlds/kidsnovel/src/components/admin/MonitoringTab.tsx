import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  RefreshCw,
  Play,
  Activity,
  Database,
  Server,
  Clock,
  TestTube,
  Zap,
} from 'lucide-react';

// ── Types ────────────────────────────────────────────────────────────────────

interface TestResult {
  name: string;
  passed: boolean;
  duration_ms?: number;
  error?: string;
}

interface MonitoringRun {
  id: string;
  environment: 'prod' | 'dev';
  triggered_by: string;
  status: 'pass' | 'fail' | 'partial';
  tests: TestResult[];
  passed: number;
  failed: number;
  duration_ms?: number;
  run_at: string;
}

interface SystemStatus {
  stories: { total: number; by_status: Record<string, number> };
  characters: { total: number; by_status: Record<string, number> };
}

interface StuckStory {
  id: string;
  title: string;
  story_status: string;
  stuck_seconds: number;
}

// ── Helper components ────────────────────────────────────────────────────────

function StatusDot({ ok }: { ok: boolean | null }) {
  if (ok === null) return <span className="h-2.5 w-2.5 rounded-full bg-gray-300 inline-block" />;
  return ok
    ? <span className="h-2.5 w-2.5 rounded-full bg-green-500 inline-block" />
    : <span className="h-2.5 w-2.5 rounded-full bg-red-500 inline-block animate-pulse" />;
}

function RunStatusBadge({ status }: { status: MonitoringRun['status'] }) {
  if (status === 'pass') return <Badge className="bg-green-100 text-green-800 border-green-200">Pass</Badge>;
  if (status === 'fail') return <Badge className="bg-red-100 text-red-800 border-red-200">Fail</Badge>;
  return <Badge className="bg-amber-100 text-amber-800 border-amber-200">Partial</Badge>;
}

function timeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60_000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

// ── Service Health Grid ──────────────────────────────────────────────────────

const GATEWAY = 'https://kidsnovel-gateway-633811229890.europe-west1.run.app';

const SERVICES = [
  { name: 'Gateway', url: `${GATEWAY}/health` },
  { name: 'Auth & Profile', url: `${GATEWAY}/health` }, // via gateway
  { name: 'Character Styles', url: `${GATEWAY}/api/characters/styles` },
  { name: 'Blog Public API', url: `${GATEWAY}/api/admin/blog/public` },
];

function ServiceHealthGrid() {
  const [statuses, setStatuses] = useState<Record<string, boolean | null>>(
    Object.fromEntries(SERVICES.map(s => [s.name, null]))
  );
  const [checking, setChecking] = useState(false);

  const checkAll = async () => {
    setChecking(true);
    const results: Record<string, boolean> = {};
    await Promise.all(
      SERVICES.map(async svc => {
        try {
          const resp = await fetch(svc.url, { signal: AbortSignal.timeout(8000) });
          results[svc.name] = resp.ok;
        } catch {
          results[svc.name] = false;
        }
      })
    );
    setStatuses(results);
    setChecking(false);
  };

  const allNull = Object.values(statuses).every(v => v === null);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Server className="h-4 w-4" />
          Service Health
        </CardTitle>
        <Button size="sm" variant="outline" onClick={checkAll} disabled={checking}>
          {checking ? <RefreshCw className="h-3 w-3 animate-spin mr-1" /> : <Zap className="h-3 w-3 mr-1" />}
          {allNull ? 'Check Now' : 'Re-check'}
        </Button>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-2">
          {SERVICES.map(svc => (
            <div key={svc.name} className="flex items-center gap-2 p-2 rounded bg-muted/40 text-sm">
              <StatusDot ok={statuses[svc.name]} />
              <span className="truncate">{svc.name}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

// ── Playwright Run History ───────────────────────────────────────────────────

function PlaywrightHistory() {
  const qc = useQueryClient();
  const { data: runs, isLoading, refetch } = useQuery<MonitoringRun[]>({
    queryKey: ['monitoring-results'],
    queryFn: () => api.get('/api/admin/monitoring/results?limit=30'),
    refetchInterval: 60_000,
  });

  const triggerMut = useMutation({
    mutationFn: () => api.post('/api/admin/monitoring/trigger', {}),
    onSuccess: () => {
      setTimeout(() => qc.invalidateQueries({ queryKey: ['monitoring-results'] }), 5000);
    },
  });

  const prod = runs?.filter(r => r.environment === 'prod') ?? [];
  const dev = runs?.filter(r => r.environment === 'dev') ?? [];

  const lastProd = prod[0];
  const lastDev = dev[0];

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <TestTube className="h-4 w-4" />
          Playwright Monitor
        </CardTitle>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => refetch()}>
            <RefreshCw className="h-3 w-3" />
          </Button>
          <Button
            size="sm"
            onClick={() => triggerMut.mutate()}
            disabled={triggerMut.isPending}
          >
            {triggerMut.isPending
              ? <><RefreshCw className="h-3 w-3 mr-1 animate-spin" />Triggering…</>
              : <><Play className="h-3 w-3 mr-1" />Run Now</>}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {triggerMut.isSuccess && (
          <Alert className="border-green-200 bg-green-50">
            <CheckCircle2 className="h-4 w-4 text-green-600" />
            <AlertDescription className="text-green-700 text-sm">
              Workflow dispatched — results will appear here in ~2 minutes.
            </AlertDescription>
          </Alert>
        )}
        {triggerMut.isError && (
          <Alert className="border-red-200 bg-red-50">
            <XCircle className="h-4 w-4 text-red-600" />
            <AlertDescription className="text-red-700 text-sm">
              Failed to trigger workflow. Check GITHUB_MONITORING_TOKEN is configured.
            </AlertDescription>
          </Alert>
        )}

        {/* Last run summary cards */}
        <div className="grid grid-cols-2 gap-3">
          {(['prod', 'dev'] as const).map(env => {
            const last = env === 'prod' ? lastProd : lastDev;
            return (
              <div key={env} className="p-3 rounded-lg border bg-muted/30 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-sm capitalize">{env}</span>
                  {last ? <RunStatusBadge status={last.status} /> : <Badge variant="secondary">No data</Badge>}
                </div>
                {last && (
                  <>
                    <div className="text-xs text-muted-foreground">
                      {last.passed}/{last.passed + last.failed} passed · {timeAgo(last.run_at)}
                    </div>
                    {last.duration_ms && (
                      <div className="text-xs text-muted-foreground">
                        {(last.duration_ms / 1000).toFixed(1)}s
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Run history table */}
        {isLoading ? (
          <div className="flex items-center justify-center py-6 text-muted-foreground text-sm">
            <RefreshCw className="h-4 w-4 animate-spin mr-2" /> Loading history…
          </div>
        ) : !runs || runs.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">
            No runs yet. Click "Run Now" to trigger the first Playwright suite.
          </p>
        ) : (
          <div className="space-y-1 max-h-72 overflow-y-auto">
            {runs.slice(0, 30).map(run => (
              <details key={run.id} className="group rounded border px-3 py-2 text-sm">
                <summary className="flex items-center gap-2 cursor-pointer list-none">
                  <RunStatusBadge status={run.status} />
                  <span className="font-mono text-xs bg-muted px-1 rounded">{run.environment}</span>
                  <span className="flex-1 text-muted-foreground text-xs">{timeAgo(run.run_at)}</span>
                  <span className="text-xs text-muted-foreground">
                    {run.passed}/{run.passed + run.failed} passed
                    {run.duration_ms ? ` · ${(run.duration_ms / 1000).toFixed(1)}s` : ''}
                  </span>
                </summary>
                {Array.isArray(run.tests) && run.tests.length > 0 && (
                  <div className="mt-2 space-y-1 pl-4 border-l-2 border-muted">
                    {run.tests.map((t, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs">
                        {t.passed
                          ? <CheckCircle2 className="h-3.5 w-3.5 text-green-500 mt-0.5 shrink-0" />
                          : <XCircle className="h-3.5 w-3.5 text-red-500 mt-0.5 shrink-0" />}
                        <span className={t.passed ? '' : 'text-red-700'}>
                          {t.name}
                          {t.error && <span className="block text-red-500 font-mono text-xs mt-0.5">{t.error}</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </details>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Stuck Stories Alert ──────────────────────────────────────────────────────

function StuckStoriesPanel() {
  const { data, isLoading, refetch } = useQuery<{ stuck_count: number; stories: StuckStory[] }>({
    queryKey: ['stuck-stories'],
    queryFn: () => api.get('/api/admin/monitoring/stuck-stories'),
    refetchInterval: 30_000,
  });

  if (isLoading) return null;
  if (!data || data.stuck_count === 0) return (
    <div className="flex items-center gap-2 text-sm text-green-700 bg-green-50 rounded-lg p-3">
      <CheckCircle2 className="h-4 w-4" />
      No stories stuck in generation
    </div>
  );

  return (
    <Alert className="border-red-200 bg-red-50">
      <AlertTriangle className="h-4 w-4 text-red-600" />
      <AlertDescription>
        <div className="flex items-center justify-between mb-2">
          <span className="font-semibold text-red-700">
            {data.stuck_count} stor{data.stuck_count === 1 ? 'y' : 'ies'} stuck in generation
          </span>
          <Button size="sm" variant="ghost" onClick={() => refetch()} className="h-6 px-2">
            <RefreshCw className="h-3 w-3" />
          </Button>
        </div>
        <div className="space-y-1">
          {data.stories.slice(0, 5).map(s => (
            <div key={s.id} className="text-xs text-red-700 flex items-center gap-2">
              <Clock className="h-3 w-3 shrink-0" />
              <span className="truncate font-medium">{s.title || 'Untitled'}</span>
              <Badge className="bg-red-100 text-red-700 text-xs shrink-0">{s.story_status}</Badge>
              <span className="text-red-500 shrink-0">{Math.round(s.stuck_seconds / 60)}m</span>
            </div>
          ))}
        </div>
      </AlertDescription>
    </Alert>
  );
}

// ── System Stats (absorbed from SystemStatusPanel) ───────────────────────────

function SystemStatsGrid() {
  const { data: systemStatus, isLoading, refetch } = useQuery<SystemStatus>({
    queryKey: ['system-status'],
    queryFn: async () => {
      const [stories, characters] = await Promise.all([
        api.get<any[]>('/api/stories'),
        api.get<any[]>('/api/characters'),
      ]);
      const storyByStatus = (stories || []).reduce((acc: Record<string, number>, s: any) => {
        const k = s.story_status || 'pending';
        acc[k] = (acc[k] || 0) + 1;
        return acc;
      }, {});
      const charByStatus = (characters || []).reduce((acc: Record<string, number>, c: any) => {
        acc[c.status] = (acc[c.status] || 0) + 1;
        return acc;
      }, {});
      return {
        stories: { total: stories?.length || 0, by_status: storyByStatus },
        characters: { total: characters?.length || 0, by_status: charByStatus },
      };
    },
    refetchInterval: 30_000,
  });

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Database className="h-4 w-4" />
          My Account Snapshot
        </CardTitle>
        <Button size="sm" variant="ghost" onClick={() => refetch()} disabled={isLoading}>
          <RefreshCw className={`h-3 w-3 ${isLoading ? 'animate-spin' : ''}`} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="text-center p-3 bg-blue-50 rounded-lg">
            <div className="text-xl font-bold text-blue-600">{systemStatus?.stories.total ?? '—'}</div>
            <div className="text-xs text-blue-700">Stories</div>
          </div>
          <div className="text-center p-3 bg-green-50 rounded-lg">
            <div className="text-xl font-bold text-green-600">{systemStatus?.characters.total ?? '—'}</div>
            <div className="text-xs text-green-700">Characters</div>
          </div>
        </div>
        {systemStatus && Object.keys(systemStatus.stories.by_status).length > 0 && (
          <div className="text-xs space-y-1">
            <div className="font-medium text-muted-foreground mb-1">Stories by status</div>
            {Object.entries(systemStatus.stories.by_status).map(([status, count]) => (
              <div key={status} className="flex justify-between items-center">
                <span className="font-mono">{status}</span>
                <Badge variant="secondary" className="text-xs">{count}</Badge>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Quick API Health Tests (from SystemStatusPanel) ───────────────────────────

function QuickApiTests() {
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<Record<string, boolean>>({});

  const run = async () => {
    setRunning(true);
    const r: Record<string, boolean> = {};
    const tests: Array<{ key: string; fn: () => Promise<any> }> = [
      { key: 'API connectivity', fn: () => api.get('/api/stories') },
      { key: 'Token balance', fn: () => api.get('/api/tokens/balance') },
      { key: 'Character styles', fn: () => api.get('/api/characters/styles') },
      { key: 'Profile fetch', fn: () => api.get('/api/profile') },
    ];
    for (const t of tests) {
      try { await t.fn(); r[t.key] = true; } catch { r[t.key] = false; }
    }
    setResults(r);
    setRunning(false);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Activity className="h-4 w-4" />
          Quick API Tests
        </CardTitle>
        <Button size="sm" onClick={run} disabled={running}>
          {running ? <RefreshCw className="h-3 w-3 animate-spin mr-1" /> : <Play className="h-3 w-3 mr-1" />}
          {running ? 'Running…' : 'Run'}
        </Button>
      </CardHeader>
      <CardContent>
        {Object.keys(results).length === 0 ? (
          <p className="text-sm text-muted-foreground">Hit "Run" to test authenticated API endpoints.</p>
        ) : (
          <div className="space-y-2">
            {Object.entries(results).map(([key, passed]) => (
              <Alert key={key} className={passed ? 'border-green-200 bg-green-50 py-2' : 'border-red-200 bg-red-50 py-2'}>
                <div className="flex items-center gap-2">
                  {passed
                    ? <CheckCircle2 className="h-4 w-4 text-green-600" />
                    : <XCircle className="h-4 w-4 text-red-600" />}
                  <span className="text-sm font-medium">{key}</span>
                  <AlertDescription className={`text-xs ml-auto ${passed ? 'text-green-700' : 'text-red-700'}`}>
                    {passed ? 'OK' : 'FAILED'}
                  </AlertDescription>
                </div>
              </Alert>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// ── Main MonitoringTab ────────────────────────────────────────────────────────

export function MonitoringTab() {
  return (
    <div className="space-y-6">
      {/* Stuck stories alert — shown prominently at top if any */}
      <StuckStoriesPanel />

      {/* Top row: service health + playwright history */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <ServiceHealthGrid />
        <PlaywrightHistory />
      </div>

      {/* Bottom row: system stats + quick API tests */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SystemStatsGrid />
        <QuickApiTests />
      </div>
    </div>
  );
}
