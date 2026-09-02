import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Loader2, ArrowLeft } from 'lucide-react';
import logoColor from '@/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080';

interface BlogPostData {
  slug: string;
  title: string;
  description: string;
  content: string;
  author: string;
  published_at: string;
}

export const BlogPost: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const [post, setPost] = useState<BlogPostData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!slug) return;
    fetch(`${API_URL}/api/admin/blog/public/${slug}`)
      .then(r => {
        if (!r.ok) throw new Error('Not found');
        return r.json();
      })
      .then(data => setPost(data))
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false));
  }, [slug]);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-background/95 backdrop-blur">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <Link to="/"><img src={logoColor} alt="KidsNovel" className="h-8" /></Link>
          <nav className="flex items-center gap-4">
            <Button asChild variant="ghost" size="sm"><Link to="/blog"><ArrowLeft className="h-4 w-4 mr-1" />Blog</Link></Button>
          </nav>
        </div>
      </header>

      <main className="container mx-auto px-4 py-12 max-w-3xl">
        {loading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>
        ) : notFound || !post ? (
          <div className="text-center py-12">
            <h1 className="text-2xl font-bold mb-4">Post not found</h1>
            <Button asChild variant="outline"><Link to="/blog">Back to Blog</Link></Button>
          </div>
        ) : (
          <article>
            <header className="mb-8">
              <h1 className="text-4xl font-bold mb-4">{post.title}</h1>
              <div className="flex items-center gap-3 text-muted-foreground">
                <span>{post.author}</span>
                {post.published_at && <span>·</span>}
                {post.published_at && <span>{new Date(post.published_at).toLocaleDateString()}</span>}
              </div>
            </header>
            <div
              className="prose prose-lg max-w-none"
              dangerouslySetInnerHTML={{ __html: post.content }}
            />
          </article>
        )}
      </main>
    </div>
  );
};
