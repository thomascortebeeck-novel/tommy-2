import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { SystemStatusPanel } from './SystemStatusPanel';

export const AdminDashboard = () => {
  return (
    <div className="container mx-auto px-4 py-8 max-w-4xl">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">System Administration</h1>
        <p className="text-muted-foreground mt-2">
          Monitor the story generation system status and performance.
        </p>
      </div>

      <SystemStatusPanel />
    </div>
  );
};