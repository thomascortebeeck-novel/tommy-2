import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Loader2 } from 'lucide-react';
import logoColor from '@/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';

interface BlogPostSummary {
  slug: string;
  title: string;
  description: string;
  author: string;
  published_at: string;
}

export const BlogList: React.FC = () => {
  const [posts, setPosts] = useState<BlogPostSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${API_URL}/api/admin/blog/public`)
      .then(r => r.json())
      .then(data => setPosts(Array.isArray(data) ? data : []))
      .catch(() => setPosts([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-background/95 backdrop-blur">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <Link to="/"><img src={logoColor} alt="KidsNovel" className="h-8" /></Link>
          <nav className="flex items-center gap-4">
            <Button asChild variant="ghost" size="sm"><Link to="/">Home</Link></Button>
          </nav>
        </div>
      </header>

      <main className="container mx-auto px-4 py-12 max-w-4xl">
        <div className="text-center mb-12">
          <h1 className="text-4xl font-bold mb-4">KidsNovel Blog</h1>
          <p className="text-xl text-muted-foreground">Tips, guides, and inspiration for creating personalized children's books.</p>
        </div>

        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : posts.length === 0 ? (
          <div className="text-center text-muted-foreground py-12">
            <p>No blog posts yet. Check back soon!</p>
          </div>
        ) : (
          <div className="space-y-6">
            {posts.map(post => (
              <Link key={post.slug} to={`/blog/${post.slug}`}>
                <Card className="hover:shadow-card transition-all duration-200">
                  <CardContent className="p-6">
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-2">
                        <h2 className="text-xl font-semibold text-foreground hover:text-primary transition-colors">{post.title}</h2>
                        {post.description && <p className="text-muted-foreground">{post.description}</p>}
                        <div className="flex items-center gap-3 text-sm text-muted-foreground">
                          <span>{post.author}</span>
                          {post.published_at && <span>{new Date(post.published_at).toLocaleDateString()}</span>}
                        </div>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
