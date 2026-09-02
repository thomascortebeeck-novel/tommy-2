import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import {
  CheckCircle,
  AlertCircle,
  Clock,
  Database,
  Play,
  RefreshCw,
  TestTube
} from 'lucide-react';

interface SystemStatus {
  stories: {
    total: number;
    by_status: Record<string, number>;
  };
  characters: {
    total: number;
    by_status: Record<string, number>;
  };
  health: {
    database_connected: boolean;
    functions_available: boolean;
    realtime_active: boolean;
  };
}

export const SystemStatusPanel = () => {
  const [runningTests, setRunningTests] = useState(false);
  const [testResults, setTestResults] = useState<Record<string, boolean>>({});

  // Fetch system status from API
  const { data: systemStatus, isLoading, refetch } = useQuery({
    queryKey: ['system-status'],
    queryFn: async (): Promise<SystemStatus> => {
      // Get stories
      const stories = await api.get<any[]>('/api/stories');

      // Get characters
      const characters = await api.get<any[]>('/api/characters');

      // Process data
      const storiesByStatus = (stories || []).reduce((acc: Record<string, number>, story: any) => {
        const status = story.story_status || 'pending';
        acc[status] = (acc[status] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      const charactersByStatus = (characters || []).reduce((acc: Record<string, number>, char: any) => {
        acc[char.status] = (acc[char.status] || 0) + 1;
        return acc;
      }, {} as Record<string, number>);

      return {
        stories: {
          total: stories?.length || 0,
          by_status: storiesByStatus,
        },
        characters: {
          total: characters?.length || 0,
          by_status: charactersByStatus,
        },
        health: {
          database_connected: true, // If we got here, API is connected
          functions_available: true,
          realtime_active: true,
        },
      };
    },
    refetchInterval: 10000, // Refresh every 10 seconds
  });

  const runSystemTests = async () => {
    setRunningTests(true);
    const results: Record<string, boolean> = {};

    try {
      // Test 1: API connectivity (stories endpoint)
      try {
        await api.get('/api/stories');
        results['api_connectivity'] = true;
      } catch {
        results['api_connectivity'] = false;
      }

      // Test 2: Token functions
      try {
        await api.get('/api/tokens/balance');
        results['token_functions'] = true;
      } catch {
        results['token_functions'] = false;
      }

      // Test 3: Character styles (public endpoint)
      try {
        await api.get('/api/characters/styles');
        results['character_styles'] = true;
      } catch {
        results['character_styles'] = false;
      }

      setTestResults(results);
    } finally {
      setRunningTests(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'ready': return 'bg-green-100 text-green-800';
      case 'generating': return 'bg-blue-100 text-blue-800';
      case 'concept_ready': return 'bg-purple-100 text-purple-800';
      case 'pending': return 'bg-yellow-100 text-yellow-800';
      case 'error': return 'bg-red-100 text-red-800';
      default: return 'bg-gray-100 text-gray-800';
    }
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center p-8">
          <RefreshCw className="h-6 w-6 animate-spin mr-2" />
          Loading system status...
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* System Overview */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Database className="h-5 w-5" />
            System Status Overview
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="text-center p-4 bg-blue-50 rounded-lg">
              <div className="text-2xl font-bold text-blue-600">
                {systemStatus?.stories.total || 0}
              </div>
              <div className="text-sm text-blue-700">Total Stories</div>
            </div>

            <div className="text-center p-4 bg-green-50 rounded-lg">
              <div className="text-2xl font-bold text-green-600">
                {systemStatus?.characters.total || 0}
              </div>
              <div className="text-sm text-green-700">Total Characters</div>
            </div>
          </div>

          <Button
            onClick={() => refetch()}
            variant="outline"
            className="w-full"
          >
            <RefreshCw className="h-4 w-4 mr-2" />
            Refresh Status
          </Button>
        </CardContent>
      </Card>

      {/* Stories Breakdown */}
      {systemStatus && systemStatus.stories.total > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Stories by Status</CardTitle>
          </CardHeader>

          <CardContent>
            <div className="space-y-2">
              {Object.entries(systemStatus.stories.by_status).map(([status, count]) => (
                <div key={status} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge className={getStatusColor(status)}>
                      {status}
                    </Badge>
                  </div>
                  <span className="font-medium">{count}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Characters Breakdown */}
      {systemStatus && systemStatus.characters.total > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Characters Status</CardTitle>
          </CardHeader>

          <CardContent className="space-y-4">
            <div>
              <div className="text-sm font-medium mb-2">By Status:</div>
              <div className="space-y-2">
                {Object.entries(systemStatus.characters.by_status).map(([status, count]) => (
                  <div key={status} className="flex items-center justify-between">
                    <Badge variant={status === 'ready' ? 'default' : 'secondary'}>
                      {status}
                    </Badge>
                    <span className="font-medium">{count}</span>
                  </div>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* System Health Tests */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <TestTube className="h-5 w-5" />
            System Health Tests
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          <Button
            onClick={runSystemTests}
            disabled={runningTests}
            className="w-full"
          >
            {runningTests ? (
              <>
                <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                Running Tests...
              </>
            ) : (
              <>
                <Play className="h-4 w-4 mr-2" />
                Run System Tests
              </>
            )}
          </Button>

          {Object.keys(testResults).length > 0 && (
            <div className="space-y-2">
              {Object.entries(testResults).map(([test, passed]) => (
                <Alert key={test} className={passed ? 'border-green-200 bg-green-50' : 'border-red-200 bg-red-50'}>
                  <div className="flex items-center gap-2">
                    {passed ? (
                      <CheckCircle className="h-4 w-4 text-green-600" />
                    ) : (
                      <AlertCircle className="h-4 w-4 text-red-600" />
                    )}
                    <span className="font-medium">
                      {test.replace(/_/g, ' ').replace(/\b\w/g, l => l.toUpperCase())}
                    </span>
                  </div>
                  <AlertDescription className={passed ? 'text-green-700' : 'text-red-700'}>
                    {passed ? 'Passed' : 'Failed'}
                  </AlertDescription>
                </Alert>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
};
