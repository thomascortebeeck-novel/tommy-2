import React, { useState, useEffect } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { api } from '@/integrations/api/client';
import { Loader2, Search, Sparkles, Palette, Calendar } from 'lucide-react';

interface CharacterItem {
  id: string;
  name: string;
  target_age: number;
  gender: string;
  render_url: string;
  source_image_url: string;
  status: string;
  source: string;
  created_at: string;
  user_id: string;
  style_name: string;
  first_name: string;
  last_name: string;
  profile_name: string;
  stories_featured: number;
}

interface CharactersManagerProps {
  onUserClick?: (userId: string) => void;
}

export const CharactersManager: React.FC<CharactersManagerProps> = ({ onUserClick }) => {
  const [characters, setCharacters] = useState<CharacterItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  useEffect(() => { loadCharacters(); }, []);

  const loadCharacters = async () => {
    try {
      const data = await api.get<any>('/api/admin/characters');
      setCharacters(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error loading characters:', error);
    } finally {
      setLoading(false);
    }
  };

  const filtered = search
    ? characters.filter(c => `${c.name} ${c.first_name} ${c.last_name} ${c.style_name} ${c.gender}`.toLowerCase().includes(search.toLowerCase()))
    : characters;

  const styles = characters.reduce((acc: Record<string, number>, c) => {
    acc[c.style_name || 'Unknown'] = (acc[c.style_name || 'Unknown'] || 0) + 1;
    return acc;
  }, {});

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;

  return (
    <div className="space-y-6">
      {/* Stats */}
      <div className="grid grid-cols-4 gap-4">
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <Sparkles className="h-5 w-5 mx-auto mb-1 text-purple-600" />
          <p className="text-2xl font-bold">{characters.length}</p>
          <p className="text-xs text-muted-foreground">Total Characters</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <Palette className="h-5 w-5 mx-auto mb-1 text-blue-600" />
          <p className="text-2xl font-bold">{Object.keys(styles).length}</p>
          <p className="text-xs text-muted-foreground">Art Styles Used</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <p className="text-2xl font-bold">{characters.filter(c => c.stories_featured > 0).length}</p>
          <p className="text-xs text-muted-foreground">In Stories</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <div className="flex justify-center gap-1 flex-wrap">
            {Object.entries(styles).slice(0, 4).map(([name, count]) => (
              <Badge key={name} variant="outline" className="text-[9px]">{name}: {count}</Badge>
            ))}
          </div>
          <p className="text-xs text-muted-foreground mt-1">Style Breakdown</p>
        </CardContent></Card>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search characters by name, style, creator..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
      </div>

      {/* Character grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
        {filtered.map(char => (
          <Card key={char.id} className="bg-white hover:shadow-md transition-shadow overflow-hidden">
            <div className="aspect-square bg-vanilla-light">
              {char.render_url ? (
                <img src={char.render_url} alt={char.name} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-4xl">🎨</div>
              )}
            </div>
            <CardContent className="p-3 space-y-1">
              <h4 className="font-medium text-sm truncate">{char.name}</h4>
              <div className="flex flex-wrap gap-1">
                <Badge variant="outline" className="text-[9px]">{char.style_name || 'Unknown'}</Badge>
                <Badge variant="outline" className="text-[9px]">Age {char.target_age}</Badge>
                <Badge variant="outline" className="text-[9px]">{char.gender}</Badge>
              </div>
              <div className="flex items-center justify-between text-[10px] text-muted-foreground pt-1">
                <button
                  onClick={() => onUserClick?.(char.user_id)}
                  className="text-primary hover:underline"
                >
                  {char.first_name || char.profile_name || 'User'}
                </button>
                <span>{char.stories_featured} {char.stories_featured === 1 ? 'story' : 'stories'}</span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};
