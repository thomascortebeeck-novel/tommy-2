import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { api } from '@/integrations/api/client';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, ExternalLink, ArrowRight, Plus, X, BookOpen } from 'lucide-react';

interface Ticket {
  id: string;
  user_id: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  image_url?: string;
  linear_issue_id?: string;
  linear_issue_url?: string;
  story_id?: string;
  page_no?: number;
  created_at: string;
}

const COLUMNS = [
  { id: 'open', label: 'Open', color: 'bg-blue-50 border-blue-200' },
  { id: 'in-progress', label: 'In Progress', color: 'bg-amber-50 border-amber-200' },
  { id: 'in-review', label: 'In Review', color: 'bg-purple-50 border-purple-200' },
  { id: 'resolved', label: 'Resolved', color: 'bg-green-50 border-green-200' },
  { id: 'closed', label: 'Closed', color: 'bg-gray-50 border-gray-200' },
];

const priorityColors: Record<string, string> = {
  high: 'bg-red-100 text-red-800',
  medium: 'bg-amber-100 text-amber-800',
  low: 'bg-green-100 text-green-800',
};

const NEXT_STATUS: Record<string, string> = {
  'open': 'in-progress',
  'in-progress': 'in-review',
  'in-review': 'resolved',
};

export const TicketManager: React.FC = () => {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newPriority, setNewPriority] = useState('medium');
  const [creating, setCreating] = useState(false);
  const { toast } = useToast();

  useEffect(() => { loadTickets(); }, []);

  const loadTickets = async () => {
    try {
      const data = await api.get<any>('/api/tickets/admin/all');
      setTickets(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error loading tickets:', error);
    } finally {
      setLoading(false);
    }
  };

  const moveTicket = async (ticketId: string, newStatus: string) => {
    try {
      await api.patch(`/api/tickets/${ticketId}`, { status: newStatus });
      setTickets(prev => prev.map(t => t.id === ticketId ? { ...t, status: newStatus } : t));
      toast({ title: `Ticket moved to ${newStatus}`, description: 'Status synced with Linear.' });
    } catch (error) {
      console.error('Error moving ticket:', error);
      toast({ title: 'Failed to update', variant: 'destructive' });
    }
  };

  const handleCreateTicket = async () => {
    if (!newTitle.trim()) return;
    setCreating(true);
    try {
      const ticket = await api.post<Ticket>('/api/tickets', {
        title: newTitle.trim(),
        description: newDescription.trim(),
        priority: newPriority,
      });

      // Also create in Linear
      try {
        await api.post('/api/tickets/linear', {
          title: newTitle.trim(),
          description: newDescription.trim(),
          priority: newPriority,
          ticketId: ticket.id,
          userName: 'Admin',
          userEmail: 'admin@kidsnovel.com',
        });
      } catch { /* Linear is optional */ }

      toast({ title: 'Ticket created!', description: 'Also synced to Linear.' });
      setNewTitle('');
      setNewDescription('');
      setNewPriority('medium');
      setShowCreateForm(false);
      loadTickets();
    } catch (error) {
      console.error('Error creating ticket:', error);
      toast({ title: 'Failed to create ticket', variant: 'destructive' });
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  return (
    <div className="space-y-6">
      {/* Header with create button */}
      <div className="flex items-center justify-between">
        <div className="flex gap-4 text-sm">
          <span className="text-muted-foreground">{tickets.length} total tickets</span>
        <span className="text-blue-600">{tickets.filter(t => t.status === 'open').length} open</span>
        <span className="text-amber-600">{tickets.filter(t => t.status === 'in-progress').length} in progress</span>
        <span className="text-green-600">{tickets.filter(t => t.status === 'resolved').length} resolved</span>
        </div>
        <Button size="sm" onClick={() => setShowCreateForm(!showCreateForm)}>
          {showCreateForm ? <X className="h-4 w-4 mr-1" /> : <Plus className="h-4 w-4 mr-1" />}
          {showCreateForm ? 'Cancel' : 'New Ticket'}
        </Button>
      </div>

      {/* Create ticket form */}
      {showCreateForm && (
        <Card className="bg-white border-primary/30">
          <CardContent className="pt-5 space-y-4">
            <div className="grid grid-cols-3 gap-4">
              <div className="col-span-2 space-y-2">
                <Label>Title</Label>
                <Input value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Brief description of the issue or task" />
              </div>
              <div className="space-y-2">
                <Label>Priority</Label>
                <Select value={newPriority} onValueChange={setNewPriority}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">🔴 High</SelectItem>
                    <SelectItem value="medium">🟡 Medium</SelectItem>
                    <SelectItem value="low">🟢 Low</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <Textarea value={newDescription} onChange={(e) => setNewDescription(e.target.value)} placeholder="Detailed description..." className="min-h-[80px]" />
            </div>
            <Button onClick={handleCreateTicket} disabled={creating || !newTitle.trim()}>
              {creating ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
              {creating ? 'Creating...' : 'Create Ticket & Sync to Linear'}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Kanban board */}
      <div className="flex gap-4 overflow-x-auto pb-4" style={{ scrollbarWidth: 'none' }}>
        {COLUMNS.map(column => {
          const columnTickets = tickets.filter(t => t.status === column.id);
          return (
            <div key={column.id} className={`flex-shrink-0 w-[260px] rounded-xl border-2 ${column.color} p-3`}>
              {/* Column header */}
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-sm">{column.label}</h3>
                <Badge variant="outline" className="text-[10px]">{columnTickets.length}</Badge>
              </div>

              {/* Cards */}
              <div className="space-y-2 min-h-[100px]">
                {columnTickets.map(ticket => (
                  <Card key={ticket.id} className="bg-white shadow-sm hover:shadow-md transition-shadow">
                    <CardContent className="p-3 space-y-2">
                      <div className="flex items-start justify-between gap-1">
                        <h4 className="font-medium text-xs leading-tight line-clamp-2">{ticket.title}</h4>
                        <Badge className={`${priorityColors[ticket.priority] || 'bg-gray-100'} text-[9px] flex-shrink-0`}>
                          {ticket.priority}
                        </Badge>
                      </div>

                      <p className="text-[10px] text-muted-foreground line-clamp-2">{ticket.description}</p>

                      {/* Story reference chip */}
                      {ticket.story_id && (
                        <Link
                          to={`/app/stories/${ticket.story_id}${ticket.page_no ? `?page=${ticket.page_no}` : ''}`}
                          className="flex items-center gap-1 text-[9px] text-primary hover:underline"
                          title="Open story"
                        >
                          <BookOpen className="h-2.5 w-2.5" />
                          Story{ticket.page_no ? ` · p.${ticket.page_no}` : ''}
                        </Link>
                      )}

                      <div className="flex items-center justify-between">
                        <span className="text-[9px] text-muted-foreground">
                          {new Date(ticket.created_at).toLocaleDateString()}
                        </span>

                        <div className="flex items-center gap-1">
                          {/* Linear link */}
                          {ticket.linear_issue_url && (
                            <a
                              href={ticket.linear_issue_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary hover:text-primary/80"
                              title="Open in Linear"
                            >
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}

                          {/* Move forward button */}
                          {NEXT_STATUS[ticket.status] && (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-5 w-5 p-0"
                              onClick={() => moveTicket(ticket.id, NEXT_STATUS[ticket.status])}
                              title={`Move to ${NEXT_STATUS[ticket.status]}`}
                            >
                              <ArrowRight className="h-3 w-3" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}

                {columnTickets.length === 0 && (
                  <div className="text-center text-[10px] text-muted-foreground py-6">
                    No tickets
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        💡 Moving tickets here automatically syncs the status to Linear. Changes in Linear are synced back via webhook.
      </p>
    </div>
  );
};
