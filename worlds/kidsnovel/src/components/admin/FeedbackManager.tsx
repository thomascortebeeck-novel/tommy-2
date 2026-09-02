import React, { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { api } from '@/integrations/api/client';
import { Loader2, Star, ThumbsUp, ThumbsDown } from 'lucide-react';

interface FeedbackItem {
  id: string;
  story_id: string;
  user_id: string;
  rating: number;
  review: string | null;
  created_at: string;
  story_title: string;
  language: string;
  first_name: string;
  last_name: string;
  profile_name: string;
}

interface FeedbackStats {
  total: number;
  avg_rating: number;
  positive: number;
  negative: number;
}

const EMOJIS = ['', '😢', '😕', '🙂', '😊', '🤩'];

export const FeedbackManager: React.FC = () => {
  const [feedback, setFeedback] = useState<FeedbackItem[]>([]);
  const [stats, setStats] = useState<FeedbackStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadFeedback();
  }, []);

  const loadFeedback = async () => {
    try {
      const data = await api.get<any>('/api/admin/feedback');
      setFeedback(Array.isArray(data?.feedback) ? data.feedback : []);
      setStats(data?.stats || null);
    } catch (error) {
      console.error('Error loading feedback:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="space-y-6">
      {/* Stats */}
      {stats && (
        <div className="grid grid-cols-4 gap-4">
          <Card className="bg-white">
            <CardContent className="pt-4 text-center">
              <Star className="h-5 w-5 mx-auto mb-1 text-amber-500" />
              <p className="text-2xl font-bold">{stats.avg_rating > 0 ? stats.avg_rating.toFixed(1) : '—'}</p>
              <p className="text-xs text-muted-foreground">Avg Rating</p>
            </CardContent>
          </Card>
          <Card className="bg-white">
            <CardContent className="pt-4 text-center">
              <p className="text-2xl font-bold">{stats.total}</p>
              <p className="text-xs text-muted-foreground">Total Reviews</p>
            </CardContent>
          </Card>
          <Card className="bg-white">
            <CardContent className="pt-4 text-center">
              <ThumbsUp className="h-5 w-5 mx-auto mb-1 text-green-500" />
              <p className="text-2xl font-bold">{stats.positive}</p>
              <p className="text-xs text-muted-foreground">Positive (4-5)</p>
            </CardContent>
          </Card>
          <Card className="bg-white">
            <CardContent className="pt-4 text-center">
              <ThumbsDown className="h-5 w-5 mx-auto mb-1 text-red-500" />
              <p className="text-2xl font-bold">{stats.negative}</p>
              <p className="text-xs text-muted-foreground">Negative (1-2)</p>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Feedback list */}
      {feedback.length === 0 ? (
        <Card className="bg-white">
          <CardContent className="py-12 text-center text-muted-foreground">
            <Star className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No feedback yet. Feedback appears after users finish reading stories.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {feedback.map(item => (
            <Card key={item.id} className="bg-white">
              <CardContent className="py-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xl">{EMOJIS[item.rating] || '❓'}</span>
                      <span className="font-medium text-sm">
                        {item.first_name || item.profile_name || item.user_id.substring(0, 8)}
                      </span>
                      <Badge variant="outline" className="text-[10px]">
                        {item.rating}/5
                      </Badge>
                    </div>
                    <p className="text-sm text-muted-foreground">
                      Story: <span className="text-foreground">{item.story_title || 'Unknown'}</span>
                    </p>
                    {item.review && (
                      <p className="text-sm italic text-muted-foreground mt-1">"{item.review}"</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {new Date(item.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
};
