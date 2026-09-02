import React, { useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Bell, Zap, Clock, Send, Smartphone } from 'lucide-react';

const PUSH_FLOWS = [
  { id: 'story_ready', name: 'Story Ready', trigger: 'Story generation complete', status: 'planned', description: 'Notify when a story finishes generating' },
  { id: 'new_feature', name: 'New Feature', trigger: 'Manual from admin', status: 'planned', description: 'Announce new features to all users' },
  { id: 'token_low', name: 'Low Token Balance', trigger: 'Balance drops to 0', status: 'planned', description: 'Remind users to buy more tokens' },
  { id: 'weekly_digest', name: 'Weekly Digest', trigger: 'Every Monday 9am', status: 'planned', description: 'Weekly summary of new stories and features' },
];

export const PushManager: React.FC = () => {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  return (
    <div className="space-y-6">
      {/* Setup Status */}
      <Card className="bg-white border-amber-200">
        <CardContent className="py-4">
          <div className="flex items-center gap-3">
            <Smartphone className="h-6 w-6 text-amber-500" />
            <div>
              <p className="font-medium">Push Notification Setup</p>
              <p className="text-sm text-muted-foreground">
                Firebase Cloud Messaging is configured in the app. Push tokens are collected when users install the mobile app.
                Web push notifications require additional setup (service worker + VAPID key).
              </p>
            </div>
            <Badge variant="outline" className="ml-auto">Mobile Ready</Badge>
          </div>
        </CardContent>
      </Card>

      {/* Automated Flows */}
      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Zap className="h-5 w-5 text-amber-500" />
            Automated Push Flows
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-3">
            {PUSH_FLOWS.map(flow => (
              <div key={flow.id} className="flex items-center justify-between p-3 rounded-lg border bg-vanilla-light/30">
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-sm">{flow.name}</p>
                    <Badge variant="outline" className="text-[10px]">{flow.status}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    <Clock className="inline h-3 w-3 mr-1" />
                    Trigger: {flow.trigger}
                  </p>
                  <p className="text-xs text-muted-foreground">{flow.description}</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Manual Push */}
      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Bell className="h-5 w-5 text-blue-500" />
            Send Push Notification
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>Title</Label>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., New art styles available! 🎨"
            />
          </div>
          <div className="space-y-2">
            <Label>Message</Label>
            <Textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Short notification message..."
              className="min-h-[80px]"
            />
          </div>
          <Button disabled={!title || !body}>
            <Send className="h-4 w-4 mr-2" />
            Send to All Users
          </Button>
          <p className="text-xs text-muted-foreground">
            Push notifications will be sent via Firebase Cloud Messaging to all users who have installed the mobile app.
          </p>
        </CardContent>
      </Card>

      {/* Analytics */}
      <Card className="bg-white">
        <CardHeader>
          <CardTitle className="text-lg">Push Analytics</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <p className="text-2xl font-bold">—</p>
              <p className="text-xs text-muted-foreground">Total Sent</p>
            </div>
            <div>
              <p className="text-2xl font-bold">—</p>
              <p className="text-xs text-muted-foreground">Delivered</p>
            </div>
            <div>
              <p className="text-2xl font-bold">—</p>
              <p className="text-xs text-muted-foreground">Opened</p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground text-center mt-4">
            Analytics will populate once push notifications are sent via the mobile app.
          </p>
        </CardContent>
      </Card>
    </div>
  );
};
