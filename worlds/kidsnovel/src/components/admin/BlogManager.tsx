import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { api } from '@/integrations/api/client';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Plus, Pencil, Trash2, Eye, EyeOff, FileText } from 'lucide-react';

interface BlogPost {
  id: string;
  slug: string;
  title: string;
  description: string;
  content: string;
  author: string;
  published: boolean;
  published_at: string | null;
  created_at: string;
}

export const BlogManager: React.FC = () => {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<BlogPost | null>(null);
  const [isNew, setIsNew] = useState(false);
  const { toast } = useToast();

  // Form state
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [author, setAuthor] = useState('KidsNovel Team');

  useEffect(() => { loadPosts(); }, []);

  const loadPosts = async () => {
    try {
      const data = await api.get<any>('/api/admin/blog');
      setPosts(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Error loading posts:', error);
    } finally {
      setLoading(false);
    }
  };

  const generateSlug = (text: string) => {
    return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
  };

  const startNew = () => {
    setIsNew(true);
    setEditing(null);
    setTitle('');
    setSlug('');
    setDescription('');
    setContent('');
    setAuthor('KidsNovel Team');
  };

  const startEdit = (post: BlogPost) => {
    setIsNew(false);
    setEditing(post);
    setTitle(post.title);
    setSlug(post.slug);
    setDescription(post.description || '');
    setContent(post.content);
    setAuthor(post.author);
  };

  const cancelEdit = () => {
    setEditing(null);
    setIsNew(false);
  };

  const handleSave = async () => {
    try {
      if (isNew) {
        await api.post('/api/admin/blog', { title, slug, description, content, author });
        toast({ title: 'Post created!' });
      } else if (editing) {
        await api.patch(`/api/admin/blog/${editing.id}`, { title, slug, description, content, author });
        toast({ title: 'Post updated!' });
      }
      cancelEdit();
      loadPosts();
    } catch (error) {
      toast({ title: 'Error saving post', variant: 'destructive' });
    }
  };

  const togglePublish = async (post: BlogPost) => {
    try {
      await api.patch(`/api/admin/blog/${post.id}`, { published: !post.published });
      loadPosts();
      toast({ title: post.published ? 'Post unpublished' : 'Post published!' });
    } catch (error) {
      toast({ title: 'Error updating post', variant: 'destructive' });
    }
  };

  const handleDelete = async (post: BlogPost) => {
    if (!confirm(`Delete "${post.title}"? This cannot be undone.`)) return;
    try {
      await api.delete(`/api/admin/blog/${post.id}`);
      loadPosts();
      toast({ title: 'Post deleted' });
    } catch (error) {
      toast({ title: 'Error deleting post', variant: 'destructive' });
    }
  };

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  }

  // Editor view
  if (isNew || editing) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h3 className="text-xl font-semibold">{isNew ? 'New Blog Post' : 'Edit Blog Post'}</h3>
          <Button variant="outline" onClick={cancelEdit}>Cancel</Button>
        </div>
        <Card className="bg-white">
          <CardContent className="pt-6 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Title</Label>
                <Input value={title} onChange={(e) => { setTitle(e.target.value); if (isNew) setSlug(generateSlug(e.target.value)); }} placeholder="Blog post title" />
              </div>
              <div className="space-y-2">
                <Label>Slug</Label>
                <Input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="url-friendly-slug" />
              </div>
            </div>
            <div className="space-y-2">
              <Label>Description (SEO)</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description for search engines" />
            </div>
            <div className="space-y-2">
              <Label>Author</Label>
              <Input value={author} onChange={(e) => setAuthor(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Content (HTML)</Label>
              <Textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="<h2>Section title</h2><p>Content...</p>" className="min-h-[200px] font-mono text-sm" />
            </div>
            <Button onClick={handleSave} disabled={!title || !slug || !content}>
              {isNew ? 'Create Post' : 'Save Changes'}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // List view
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <FileText className="h-5 w-5" />
          <span className="text-sm text-muted-foreground">{posts.length} posts ({posts.filter(p => p.published).length} published)</span>
        </div>
        <Button onClick={startNew}>
          <Plus className="h-4 w-4 mr-2" />
          New Post
        </Button>
      </div>

      {posts.length === 0 ? (
        <Card className="bg-white">
          <CardContent className="py-12 text-center text-muted-foreground">
            <FileText className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No blog posts yet. Create your first one!</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {posts.map(post => (
            <Card key={post.id} className="bg-white">
              <CardContent className="py-4 px-5">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <h4 className="font-semibold text-sm">{post.title}</h4>
                      <Badge variant={post.published ? 'default' : 'outline'} className="text-[10px]">
                        {post.published ? 'Published' : 'Draft'}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">/blog/{post.slug}</p>
                    {post.description && <p className="text-xs text-muted-foreground mt-1 line-clamp-1">{post.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <Button variant="ghost" size="sm" onClick={() => togglePublish(post)} title={post.published ? 'Unpublish' : 'Publish'}>
                      {post.published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => startEdit(post)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="sm" onClick={() => handleDelete(post)}>
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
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
