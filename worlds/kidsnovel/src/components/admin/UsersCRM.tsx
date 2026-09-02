import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api } from '@/integrations/api/client';
import { Loader2, Search, Users, BookOpen, Sparkles, Coins, ArrowLeft, DollarSign, Calendar, Star, MessageSquare } from 'lucide-react';

interface UserSummary {
  user_id: string;
  first_name: string;
  last_name: string;
  name: string;
  email: string;
  gender: string;
  created_at: string;
  free_token_granted: boolean;
  marketing_consent: boolean;
  token_balance: number;
  story_count: number;
  character_count: number;
  last_story_at: string | null;
  purchase_count: number;
  total_spent_cents: number;
}

interface UserDetail {
  profile: any;
  token_balance: number;
  stories: any[];
  characters: any[];
  tickets: any[];
  feedback: any[];
  purchases: any[];
  token_history: any[];
}

export const UsersCRM: React.FC = () => {
  const [users, setUsers] = useState<UserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selectedUser, setSelectedUser] = useState<string | null>(null);
  const [userDetail, setUserDetail] = useState<UserDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  useEffect(() => { loadUsers(); }, []);

  const loadUsers = async () => {
    try {
      const data = await api.get<any>('/api/admin/users');
      setUsers(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error loading users:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadUserDetail = async (userId: string) => {
    setDetailLoading(true);
    setSelectedUser(userId);
    try {
      const data = await api.get<UserDetail>(`/api/admin/users/${userId}`);
      setUserDetail(data);
    } catch (error) {
      console.error('Error loading user detail:', error);
    } finally {
      setDetailLoading(false);
    }
  };

  const filtered = search
    ? users.filter(u =>
        `${u.first_name} ${u.last_name} ${u.name} ${u.email} ${u.user_id}`.toLowerCase().includes(search.toLowerCase())
      )
    : users;

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  // User detail view
  if (selectedUser && userDetail) {
    const p = userDetail.profile;
    return (
      <div className="space-y-6">
        <Button variant="ghost" onClick={() => { setSelectedUser(null); setUserDetail(null); }}>
          <ArrowLeft className="h-4 w-4 mr-2" />Back to Users
        </Button>

        {/* User header */}
        <Card className="bg-white">
          <CardContent className="py-5">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center text-xl font-bold">
                {(p.first_name || p.name || '?').charAt(0).toUpperCase()}
              </div>
              <div className="flex-1">
                <h3 className="text-xl font-semibold">{p.first_name} {p.last_name}</h3>
                <p className="text-sm text-muted-foreground">{p.email || `UID: ${p.user_id}`}</p>
                <div className="flex gap-2 mt-2">
                  <Badge variant="outline">{p.gender || 'Not set'}</Badge>
                  <Badge variant="outline">Joined {new Date(p.created_at).toLocaleDateString()}</Badge>
                  {p.marketing_consent && <Badge className="bg-green-100 text-green-800">Marketing opt-in</Badge>}
                </div>
              </div>
              <div className="text-right">
                <p className="text-2xl font-bold">{userDetail.token_balance}</p>
                <p className="text-xs text-muted-foreground">Token balance</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Quick stats */}
        <div className="grid grid-cols-5 gap-3">
          <Card className="bg-white"><CardContent className="pt-3 text-center">
            <BookOpen className="h-4 w-4 mx-auto mb-1 text-blue-500" />
            <p className="text-lg font-bold">{userDetail.stories.length}</p>
            <p className="text-[10px] text-muted-foreground">Stories</p>
          </CardContent></Card>
          <Card className="bg-white"><CardContent className="pt-3 text-center">
            <Sparkles className="h-4 w-4 mx-auto mb-1 text-purple-500" />
            <p className="text-lg font-bold">{userDetail.characters.length}</p>
            <p className="text-[10px] text-muted-foreground">Characters</p>
          </CardContent></Card>
          <Card className="bg-white"><CardContent className="pt-3 text-center">
            <DollarSign className="h-4 w-4 mx-auto mb-1 text-green-500" />
            <p className="text-lg font-bold">€{(userDetail.purchases.reduce((s: number, p: any) => s + (p.amount_cents || 0), 0) / 100).toFixed(2)}</p>
            <p className="text-[10px] text-muted-foreground">Revenue</p>
          </CardContent></Card>
          <Card className="bg-white"><CardContent className="pt-3 text-center">
            <Star className="h-4 w-4 mx-auto mb-1 text-amber-500" />
            <p className="text-lg font-bold">{userDetail.feedback.length}</p>
            <p className="text-[10px] text-muted-foreground">Reviews</p>
          </CardContent></Card>
          <Card className="bg-white"><CardContent className="pt-3 text-center">
            <MessageSquare className="h-4 w-4 mx-auto mb-1 text-red-500" />
            <p className="text-lg font-bold">{userDetail.tickets.length}</p>
            <p className="text-[10px] text-muted-foreground">Tickets</p>
          </CardContent></Card>
        </div>

        {/* Stories */}
        {userDetail.stories.length > 0 && (
          <Card className="bg-white">
            <CardHeader><CardTitle className="text-sm">Stories ({userDetail.stories.length})</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {userDetail.stories.map((s: any) => (
                <div key={s.id} className="flex items-center justify-between p-2 rounded border text-sm">
                  <div className="flex items-center gap-2">
                    {s.cover_url && <img src={s.cover_url} className="w-8 h-8 rounded object-cover" />}
                    <span className="font-medium">{s.title || 'Untitled'}</span>
                  </div>
                  <div className="flex gap-2">
                    <Badge variant="outline" className="text-[10px]">{s.story_status}</Badge>
                    <Badge variant="outline" className="text-[10px]">{s.language}</Badge>
                    <span className="text-xs text-muted-foreground">{new Date(s.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Feedback */}
        {userDetail.feedback.length > 0 && (
          <Card className="bg-white">
            <CardHeader><CardTitle className="text-sm">Feedback ({userDetail.feedback.length})</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {userDetail.feedback.map((f: any, i: number) => (
                <div key={i} className="flex items-center justify-between p-2 rounded border text-sm">
                  <div>
                    <span className="mr-2">{['', '😢', '😕', '🙂', '😊', '🤩'][f.rating]}</span>
                    <span>{f.story_title || 'Story'}</span>
                    {f.review && <span className="text-muted-foreground ml-2 italic">"{f.review}"</span>}
                  </div>
                  <Badge variant="outline">{f.rating}/5</Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Tickets */}
        {userDetail.tickets.length > 0 && (
          <Card className="bg-white">
            <CardHeader><CardTitle className="text-sm">Support Tickets ({userDetail.tickets.length})</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {userDetail.tickets.map((t: any) => (
                <div key={t.id} className="flex items-center justify-between p-2 rounded border text-sm">
                  <span className="font-medium">{t.title}</span>
                  <div className="flex gap-2">
                    <Badge variant="outline" className="text-[10px]">{t.status}</Badge>
                    <Badge variant="outline" className="text-[10px]">{t.priority}</Badge>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Purchases */}
        {userDetail.purchases.length > 0 && (
          <Card className="bg-white">
            <CardHeader><CardTitle className="text-sm">Purchases ({userDetail.purchases.length})</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {userDetail.purchases.map((p: any) => (
                <div key={p.id} className="flex items-center justify-between p-2 rounded border text-sm">
                  <span>{p.tokens} tokens</span>
                  <div className="flex gap-2">
                    <span className="font-medium">€{(p.amount_cents / 100).toFixed(2)}</span>
                    <Badge variant="outline" className="text-[10px]">{p.status}</Badge>
                    <span className="text-xs text-muted-foreground">{new Date(p.created_at).toLocaleDateString()}</span>
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  if (detailLoading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  // User list view
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-4 gap-4">
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <Users className="h-5 w-5 mx-auto mb-1 text-blue-600" />
          <p className="text-2xl font-bold">{users.length}</p>
          <p className="text-xs text-muted-foreground">Total Users</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <p className="text-2xl font-bold">{users.filter(u => {
            const d = new Date(u.created_at); const now = new Date();
            return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
          }).length}</p>
          <p className="text-xs text-muted-foreground">New This Month</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <p className="text-2xl font-bold">{users.filter(u => u.purchase_count > 0).length}</p>
          <p className="text-xs text-muted-foreground">Paying Users</p>
        </CardContent></Card>
        <Card className="bg-white"><CardContent className="pt-4 text-center">
          <p className="text-2xl font-bold">€{(users.reduce((s, u) => s + (u.total_spent_cents || 0), 0) / 100).toFixed(0)}</p>
          <p className="text-xs text-muted-foreground">Total Revenue</p>
        </CardContent></Card>
      </div>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input placeholder="Search by name, email, or user ID..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
      </div>

      <div className="space-y-2">
        {filtered.map(user => (
          <Card key={user.user_id} className="bg-white cursor-pointer hover:shadow-md transition-shadow" onClick={() => loadUserDetail(user.user_id)}>
            <CardContent className="py-3 px-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-sm font-bold">
                    {(user.first_name || user.name || user.email || '?').charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-medium text-sm">
                      {user.first_name || user.name ? `${user.first_name || user.name} ${user.last_name || ''}`.trim() : 'No name'}
                    </p>
                    <p className="text-xs text-muted-foreground">{user.email || 'No email'}</p>
                    {!user.email && <p className="text-[10px] text-muted-foreground/60">{'UID: ' + user.user_id.substring(0, 12) + '...'}</p>}
                  </div>
                </div>
                <div className="flex items-center gap-4 text-xs">
                  <div className="flex items-center gap-1" title="Tokens"><Coins className="h-3 w-3 text-amber-500" /><span>{user.token_balance}</span></div>
                  <div className="flex items-center gap-1" title="Stories"><BookOpen className="h-3 w-3 text-blue-500" /><span>{user.story_count}</span></div>
                  <div className="flex items-center gap-1" title="Characters"><Sparkles className="h-3 w-3 text-purple-500" /><span>{user.character_count}</span></div>
                  {user.purchase_count > 0 && <Badge className="bg-green-100 text-green-800 text-[10px]">€{(user.total_spent_cents / 100).toFixed(0)}</Badge>}
                  <Badge variant="outline" className="text-[10px]">{new Date(user.created_at).toLocaleDateString()}</Badge>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};
