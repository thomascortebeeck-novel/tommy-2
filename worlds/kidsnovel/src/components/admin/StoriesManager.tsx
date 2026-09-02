import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { api } from '@/integrations/api/client';
import { Loader2, Search, BookOpen, Globe, Calendar, ExternalLink } from 'lucide-react';

interface StoryItem {
  id: string;
  title: string;
  story_status: string;
  language: string;
  child_age: number;
  theme: string;
  interest: string;
  pages_planned: number;
  cover_url: string;
  created_at: string;
  user_id: string;
  first_name: string;
  last_name: string;
  profile_name: string;
  page_count: number;
}

const statusColors: Record<string, string> = {
  completed: 'bg-green-100 text-green-800',
  approved: 'bg-blue-100 text-blue-800',
  awaiting_approval: 'bg-amber-100 text-amber-800',
  content_ready: 'bg-purple-100 text-purple-800',
  pending: 'bg-gray-100 text-gray-800',
  generating: 'bg-amber-100 text-amber-800',
  failed: 'bg-red-100 text-red-800',
};

interface StoriesManagerProps {
  onUserClick?: (userId: string) => void;
}

export const StoriesManager: React.FC<StoriesManagerProps> = ({ onUserClick }) => {
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => { loadStories(); }, []);

  const loadStories = async () => {
    try {
      const data = await api.get<any>('/api/admin/stories');
      setStories(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error loading stories:', error);
    } finally {
      setLoading(false);
    }
  };

  const filtered = search
    ? stories.filter(s => `${s.title} ${s.first_name} ${s.last_name} ${s.theme} ${s.language}`.toLowerCase().includes(search.toLowerCase()))
    : stories;

  const completed = stories.filter(s => s.story_status === 'completed').length;
  const generating = stories.filter(s => ['generating', 'approved', 'content_ready', 'awaiting_approval'].includes(s.story_status)).length;

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-4 gap-4">
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <BookOpen className="h-5 w-5 mx-auto mb-1 text-blue-600" />
          <p className="text-2xl font-bold">{stories.length}</p>
          <p className="text-xs text-muted-foreground">Total Stories</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <p className="text-2xl font-bold text-green-600">{completed}</p>
          <p className="text-xs text-muted-foreground">Completed</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <p className="text-2xl font-bold text-amber-600">{generating}</p>
          <p className="text-xs text-muted-foreground">In Progress</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <Globe className="h-5 w-5 mx-auto mb-1 text-purple-600" />
          <p className="text-2xl font-bold">{new Set(stories.map(s => s.language)).size}</p>
          <p className="text-xs text-muted-foreground">Languages</p>
        </CardContent></Card>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search stories by title, author, theme..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
      </div>

      {/* Story list */}
      <div className="space-y-2">
        {filtered.map(story => (
          <Link key={story.id} to={`/app/stories/${story.id}`} className="block">
            <Card className="bg-white hover:shadow-md transition-shadow cursor-pointer">
              <CardContent className="py-3 px-4">
                <div className="flex items-center gap-3">
                  {story.cover_url && (
                    <img src={story.cover_url} alt="" className="w-12 h-12 rounded-lg object-cover flex-shrink-0" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <h4 className="font-medium text-sm truncate">{story.title || 'Untitled'}</h4>
                      <Badge className={`${statusColors[story.story_status] || 'bg-gray-100'} text-[10px] flex-shrink-0`}>
                        {story.story_status}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-3 text-xs text-muted-foreground mt-0.5">
                      <button
                        onClick={(e) => { e.preventDefault(); onUserClick?.(story.user_id); }}
                        className="text-primary hover:underline"
                      >
                        {story.first_name || story.profile_name || story.user_id.substring(0, 8)}
                      </button>
                      <span>{story.language?.toUpperCase()}</span>
                      {story.theme && <span>{story.theme}</span>}
                      <span>Age {story.child_age}</span>
                      <span>{story.page_count}/{story.pages_planned} pages</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <Calendar className="h-3 w-3" />
                      {new Date(story.created_at).toLocaleDateString()}
                    </div>
                    <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
                  </div>
                </div>
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
};
