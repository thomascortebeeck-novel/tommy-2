import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ChevronLeft, ChevronRight, Play, Pause, Volume2, Sparkles } from 'lucide-react';
import logoColor from '@/assets/logos/Logopackage/RGB/color/Kidsnovel_C_RGB.png';

interface StoryPage {
  id: string;
  page_no: number;
  text: string;
  image_url: string | null;
  audio_url: string | null;
  video_url: string | null;
  status: string;
}

interface Story {
  id: string;
  title: string;
  cover_url: string | null;
  with_video: boolean;
  pages_planned: number;
  is_public: boolean;
}

export const SharedStoryView = () => {
  const { t } = useTranslation();
  const { storyId } = useParams<{ storyId: string }>();
  const navigate = useNavigate();
  const [currentPage, setCurrentPage] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);

  // Fetch story WITHOUT auth (skipAuth: true for unauthenticated visitors)
  const { data: story, isLoading: storyLoading, error: storyError } = useQuery({
    queryKey: ['shared-story', storyId],
    queryFn: async () => {
      if (!storyId) throw new Error('Story ID is required');
      return apiFetch<Story>(`/api/stories/${storyId}`, { skipAuth: true });
    },
    enabled: !!storyId,
  });

  const { data: pages, isLoading: pagesLoading } = useQuery({
    queryKey: ['shared-story-pages', storyId],
    queryFn: async () => {
      if (!storyId) throw new Error('Story ID is required');
      return apiFetch<StoryPage[]>(`/api/stories/${storyId}/pages`, { skipAuth: true });
    },
    enabled: !!storyId,
  });

  const currentPageData = pages?.find(page => page.page_no === currentPage);
  const totalPages = pages?.length || 0;

  // Update document meta tags for social sharing
  useEffect(() => {
    if (story) {
      document.title = `${story.title} — KidsNovel`;
      const setMeta = (property: string, content: string) => {
        let el = document.querySelector(`meta[property="${property}"]`) as HTMLMetaElement;
        if (!el) {
          el = document.createElement('meta');
          el.setAttribute('property', property);
          document.head.appendChild(el);
        }
        el.content = content;
      };
      setMeta('og:title', `${story.title} — A KidsNovel Story`);
      setMeta('og:description', 'A personalized children\'s storybook created with KidsNovel. Create your own at kidsnovel.com');
      setMeta('og:url', `https://kidsnovel.com/stories/${storyId}`);
      setMeta('og:type', 'article');
      if (story.cover_url) {
        setMeta('og:image', story.cover_url);
      }
    }
    return () => {
      document.title = 'KidsNovel — Create Personalized Children\'s Books with AI';
    };
  }, [story, storyId]);

  const handlePrevious = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
      pauseAudio();
    }
  };

  const handleNext = () => {
    if (currentPage < totalPages) {
      setCurrentPage(currentPage + 1);
      pauseAudio();
    }
  };

  const toggleAudio = () => {
    if (!currentPageData?.audio_url) return;
    if (isPlaying) {
      pauseAudio();
    } else {
      playAudio();
    }
  };

  const playAudio = () => {
    if (!currentPageData?.audio_url) return;
    pauseAudio();
    const newAudio = new Audio(currentPageData.audio_url);
    newAudio.onended = () => { setIsPlaying(false); setAudio(null); };
    newAudio.onerror = () => { setIsPlaying(false); setAudio(null); };
    newAudio.play()
      .then(() => { setIsPlaying(true); setAudio(newAudio); })
      .catch(() => setIsPlaying(false));
  };

  const pauseAudio = () => {
    if (audio) { audio.pause(); audio.currentTime = 0; setAudio(null); }
    setIsPlaying(false);
  };

  useEffect(() => { return () => { pauseAudio(); }; }, [currentPage]);

  if (storyLoading || pagesLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  if (storyError || !story || !pages || pages.length === 0) {
    return (
      <div className="min-h-screen bg-background">
        <SharedHeader />
        <main className="container mx-auto px-4 py-16 text-center">
          <h1 className="text-2xl font-bold text-foreground mb-4">{t('share.notFound')}</h1>
          <p className="text-muted-foreground mb-8">{t('share.notFoundDescription')}</p>
          <Button variant="hero" onClick={() => navigate('/')}>
            <Sparkles className="mr-2 h-4 w-4" />
            {t('share.createYourOwn')}
          </Button>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <SharedHeader />

      <main className="container mx-auto px-4 py-8 max-w-4xl">
        <header className="text-center mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">{story.title}</h1>
          <p className="text-muted-foreground">
            {t('story.view.page', { current: currentPage, total: totalPages })}
          </p>
        </header>

        {/* Story page content */}
        {currentPageData && (
          <Card className="mb-8">
            <CardContent className="p-6">
              {/* Media with text overlay */}
              <section>
                {story.with_video && currentPageData.video_url ? (
                  <div className="aspect-[4/5] w-full max-w-2xl mx-auto md:max-w-3xl lg:max-w-4xl relative">
                    <video
                      className="w-full h-full object-cover rounded-lg"
                      controls
                      poster={currentPageData.image_url || undefined}
                    >
                      <source src={currentPageData.video_url} type="video/mp4" />
                    </video>
                  </div>
                ) : currentPageData.image_url ? (
                  <div className="aspect-[4/5] w-full max-w-2xl mx-auto md:max-w-3xl lg:max-w-4xl relative">
                    <img
                      src={currentPageData.image_url}
                      alt={`Page ${currentPage} of ${story.title}`}
                      className="w-full h-full object-cover rounded-lg"
                      loading="lazy"
                    />
                    {currentPageData.text && (
                      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-10 md:px-16 lg:px-20 py-6 md:py-10 rounded-b-lg">
                        <p className="text-white text-xl md:text-2xl lg:text-3xl leading-relaxed text-center font-semibold drop-shadow-md">
                          {currentPageData.text}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="aspect-[4/5] w-full max-w-2xl mx-auto bg-muted rounded-lg flex items-center justify-center">
                    <p className="text-muted-foreground">{t('common.loading')}</p>
                  </div>
                )}
              </section>

              {/* Audio */}
              {currentPageData.audio_url && (
                <section className="flex justify-center mt-6">
                  <Button onClick={toggleAudio} variant="outline" size="lg" className="flex items-center gap-2">
                    {isPlaying ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
                    <Volume2 className="h-4 w-4" />
                    {isPlaying ? 'Pause' : 'Play Audio'}
                  </Button>
                </section>
              )}
            </CardContent>
          </Card>
        )}

        {/* Navigation */}
        <nav className="flex justify-between items-center mb-8">
          <Button onClick={handlePrevious} disabled={currentPage <= 1} variant="outline" className="flex items-center gap-2">
            <ChevronLeft className="h-4 w-4" />
            {t('common.back')}
          </Button>
          <span className="text-sm text-muted-foreground">{currentPage} / {totalPages}</span>
          <Button onClick={handleNext} disabled={currentPage >= totalPages} variant="outline" className="flex items-center gap-2">
            {t('common.next')}
            <ChevronRight className="h-4 w-4" />
          </Button>
        </nav>

        {/* CTA Banner */}
        <Card className="border-2 border-primary/30 bg-vanilla-light">
          <CardContent className="p-6 text-center">
            <h2 className="text-xl font-heading font-bold mb-2">{t('share.ctaTitle')}</h2>
            <p className="text-muted-foreground mb-4">{t('share.ctaDescription')}</p>
            <Button variant="hero" size="lg" onClick={() => navigate('/auth/signin')}>
              <Sparkles className="mr-2 h-4 w-4" />
              {t('share.createYourOwn')}
            </Button>
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

/** Minimal header for shared (unauthenticated) story views. */
function SharedHeader() {
  const navigate = useNavigate();
  return (
    <header className="sticky top-0 z-50 w-full bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="container mx-auto px-4 py-4 flex items-center justify-between">
        <img
          src={logoColor}
          alt="KidsNovel"
          className="h-10 cursor-pointer hover:opacity-80 transition-opacity"
          onClick={() => navigate('/')}
        />
        <Button variant="hero" size="sm" onClick={() => navigate('/auth/signin')}>
          <Sparkles className="mr-2 h-4 w-4" />
          Get Started
        </Button>
      </div>
    </header>
  );
}

export default SharedStoryView;
