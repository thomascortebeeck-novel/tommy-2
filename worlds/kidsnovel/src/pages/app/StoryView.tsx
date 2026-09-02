import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { pushEvent } from '@/utils/analytics';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useToast } from '@/hooks/use-toast';
import { ChevronLeft, ChevronRight, Play, Pause, Volume2, Download, Loader2, Share2, Copy, Check, HelpCircle, RefreshCw } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { TopBar } from '@/components/TopBar';
import { LoadingOverlay } from '@/components/LoadingOverlay';
import { StoryFeedback } from '@/components/story/StoryFeedback';
import { ADMIN_EMAILS } from '@/pages/admin/AdminPage';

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
  with_video: boolean;
  pages_planned: number;
  pdf_generation_status?: string;
  pdf_url?: string | null;
  is_public?: boolean;
}

export const StoryView = () => {
  const { t } = useTranslation();
  const { storyId } = useParams<{ storyId: string }>();
  const [searchParams] = useSearchParams();
  const { user } = useAuth();
  const isAdmin = ADMIN_EMAILS.includes(user?.email || '');
  const initialPage = parseInt(searchParams.get('page') || '1', 10);
  const [currentPage, setCurrentPage] = useState(isNaN(initialPage) || initialPage < 1 ? 1 : initialPage);
  const [isPlaying, setIsPlaying] = useState(false);
  const [audio, setAudio] = useState<HTMLAudioElement | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [togglingShare, setTogglingShare] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const { toast } = useToast();

  // Fetch story details
  const { data: story, isLoading: storyLoading } = useQuery({
    queryKey: ['story', storyId],
    queryFn: async () => {
      if (!storyId) throw new Error('Story ID is required');
      const data = await api.get<Story>(`/api/stories/${storyId}`);
      return data;
    },
    enabled: !!storyId,
  });

  // Fetch story pages
  const { data: pages, isLoading: pagesLoading } = useQuery({
    queryKey: ['story-pages', storyId],
    queryFn: async () => {
      if (!storyId) throw new Error('Story ID is required');
      const data = await api.get<StoryPage[]>(`/api/stories/${storyId}/pages`);
      return data;
    },
    enabled: !!storyId,
  });

  const currentPageData = pages?.find(page => page.page_no === currentPage);
  const totalPages = pages?.length || 0;
  const totalSlidesWithFeedback = totalPages + 1; // +1 for feedback page
  const isFeedbackPage = currentPage > totalPages;

  const handlePrevious = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
      pauseAudio();
    }
  };

  const handleNext = () => {
    if (currentPage < totalSlidesWithFeedback) {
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

    pauseAudio(); // Stop any existing audio

    const newAudio = new Audio(currentPageData.audio_url);
    newAudio.onended = () => {
      setIsPlaying(false);
      setAudio(null);
    };
    newAudio.onerror = () => {
      setIsPlaying(false);
      setAudio(null);
      console.error('Error playing audio');
    };

    newAudio.play()
      .then(() => {
        setIsPlaying(true);
        setAudio(newAudio);
      })
      .catch(error => {
        console.error('Error playing audio:', error);
        setIsPlaying(false);
      });
  };

  const pauseAudio = () => {
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      setAudio(null);
    }
    setIsPlaying(false);
  };

  const handleDownloadPDF = async () => {
    if (!storyId) return;
    setDownloading(true);
    try {
      pushEvent('file_download', { story_id: storyId, format: 'pdf' });
      const { auth } = await import('@/integrations/firebase/client');
      const token = await auth.currentUser?.getIdToken();
      const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:8080';
      const response = await fetch(`${apiBase}/api/stories/${storyId}/pdf`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      if (!response.ok) throw new Error('Failed to download PDF');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `story-${storyId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (error) {
      console.error('PDF download error:', error);
      toast({ title: 'Download failed', description: 'Could not download the PDF. Please try again.', variant: 'destructive' });
    } finally {
      setDownloading(false);
    }
  };

  const queryClient = useQueryClient();

  const shareUrl = `https://kidsnovel.com/stories/${storyId}`;

  const handleToggleShare = async (makePublic: boolean) => {
    if (!storyId || togglingShare) return;
    setTogglingShare(true);
    try {
      await api.patch(`/api/stories/${storyId}`, { is_public: makePublic });
      queryClient.invalidateQueries({ queryKey: ['story', storyId] });
      if (makePublic) {
        try {
          await navigator.clipboard.writeText(shareUrl);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          /* clipboard may be blocked — popover still shows the link */
        }
        toast({ title: t('share.enabled') });
      } else {
        toast({ title: t('share.disabled') });
      }
    } catch {
      toast({ variant: 'destructive', title: t('common.error') });
    } finally {
      setTogglingShare(false);
    }
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast({ title: t('share.linkCopied') });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ variant: 'destructive', title: t('common.error') });
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator.share !== 'function') {
      await handleCopyShareLink();
      return;
    }
    try {
      await navigator.share({ title: story?.title, url: shareUrl });
    } catch {
      /* user cancelled — no-op */
    }
  };

  const handleRegeneratePage = async () => {
    if (!storyId || regenerating) return;
    setRegenerating(true);
    try {
      await api.post(`/api/admin/stories/${storyId}/pages/${currentPage}/regenerate`, {});
      queryClient.invalidateQueries({ queryKey: ['story-pages', storyId] });
      toast({ title: 'Image regenerated', description: `Page ${currentPage} has a new image.` });
    } catch (error: any) {
      console.error('Regeneration error:', error);
      toast({ variant: 'destructive', title: 'Regeneration failed', description: error?.message || 'Please try again.' });
    } finally {
      setRegenerating(false);
    }
  };

  // Track story read
  useEffect(() => {
    if (story && storyId) {
      pushEvent('story_read', { story_id: storyId });
    }
  }, [story, storyId]);

  useEffect(() => {
    return () => {
      pauseAudio();
    };
  }, [currentPage]);


  if (storyLoading || pagesLoading) {
    return <LoadingOverlay />;
  }

  if (!story || !pages || pages.length === 0) {
    return (
      <div className="min-h-screen bg-background">
        <TopBar />
        <main className="container mx-auto px-4 py-8">
          <div className="text-center">
            <h1 className="text-2xl font-bold text-foreground mb-4">Story not found</h1>
            <p className="text-muted-foreground">The story you're looking for doesn't exist or hasn't been generated yet.</p>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <head>
        <title>{story.title} - Story View</title>
        <meta name="description" content={`Read ${story.title} - an interactive children's story with audio and images.`} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>

      <TopBar />

      <main className="container mx-auto px-4 py-8 max-w-4xl">
        <header className="text-center mb-8">
          <h1 className="text-3xl font-bold text-foreground mb-2">{story.title}</h1>
          <div className="flex items-center justify-center gap-4">
            <p className="text-muted-foreground">
              {isFeedbackPage ? '✨ Feedback' : t('story.view.page', { current: currentPage, total: totalPages })}
            </p>
            {story.pdf_generation_status === 'completed' && story.pdf_url && (
              <Button
                onClick={handleDownloadPDF}
                disabled={downloading}
                variant="outline"
                size="sm"
                className="flex items-center gap-2"
              >
                {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                {t('story.view.downloadPdf')}
              </Button>
            )}
            {story.pdf_generation_status === 'generating' && (
              <Button
                disabled
                variant="outline"
                size="sm"
                className="flex items-center gap-2"
              >
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('common.loading')}
              </Button>
            )}
            {/* Share */}
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="flex items-center gap-2"
                >
                  <Share2 className="h-4 w-4" />
                  {t('share.shareStory')}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80">
                <div className="space-y-4">
                  <div>
                    <h3 className="font-semibold text-sm">{t('share.title')}</h3>
                    <p className="text-xs text-muted-foreground mt-1">{t('share.description')}</p>
                  </div>
                  <div className="flex items-center justify-between gap-3 rounded-md border p-3">
                    <Label htmlFor="share-toggle" className="text-sm cursor-pointer flex-1">
                      {t('share.anyoneWithLink')}
                    </Label>
                    {togglingShare ? (
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    ) : (
                      <Switch
                        id="share-toggle"
                        checked={!!story.is_public}
                        onCheckedChange={handleToggleShare}
                        disabled={togglingShare}
                      />
                    )}
                  </div>
                  {story.is_public && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <Input
                          readOnly
                          value={shareUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          className="text-xs h-9"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleCopyShareLink}
                          className="shrink-0 h-9"
                          aria-label={t('share.copyLink')}
                        >
                          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                        </Button>
                      </div>
                      {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                        <Button
                          type="button"
                          size="sm"
                          variant="default"
                          onClick={handleNativeShare}
                          className="w-full flex items-center gap-2"
                        >
                          <Share2 className="h-4 w-4" />
                          {t('share.shareVia')}
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>
        </header>

        {/* Feedback page (after last story page) */}
        {isFeedbackPage && story && (
          <div className="mb-8">
            <StoryFeedback storyId={story.id} storyTitle={story.title} />
          </div>
        )}

        {/* Story pages */}
        {!isFeedbackPage && currentPageData && (
          <Card className="mb-8">
            <CardContent className="p-6">
              {/* Media Section - Image/Video with text overlay */}
              <section>
                {story.with_video && currentPageData.video_url ? (
                  <div className="aspect-[4/5] w-full max-w-2xl mx-auto md:max-w-3xl lg:max-w-4xl relative">
                    <video
                      className="w-full h-full object-cover rounded-lg"
                      controls
                      poster={currentPageData.image_url || undefined}
                      aria-label={`Video for page ${currentPage}`}
                    >
                      <source src={currentPageData.video_url} type="video/mp4" />
                      Your browser does not support the video tag.
                    </video>
                  </div>
                ) : currentPageData.image_url ? (
                  <div className="aspect-[4/5] w-full max-w-2xl mx-auto md:max-w-3xl lg:max-w-4xl relative">
                    <img
                      src={currentPageData.image_url}
                      alt={`Illustration for page ${currentPage} of ${story.title}`}
                      className="w-full h-full object-cover rounded-lg"
                      loading="lazy"
                    />

                    {/* Report image quality */}
                    <Link
                      to={`/app/support?story_id=${storyId}&page_no=${currentPage}`}
                      className="absolute top-3 right-3 z-10 bg-black/40 hover:bg-black/60 text-white rounded-full p-1.5 transition-colors"
                      title="Report image quality issue"
                    >
                      <HelpCircle className="h-4 w-4" />
                    </Link>

                    {/* Admin: regenerate image */}
                    {isAdmin && (
                      <button
                        onClick={handleRegeneratePage}
                        disabled={regenerating}
                        className="absolute top-3 left-3 z-10 flex items-center gap-1.5 bg-black/50 hover:bg-black/70 disabled:opacity-60 text-white text-xs font-medium rounded-full px-3 py-1.5 transition-colors"
                        title="Regenerate this page's image (admin)"
                      >
                        {regenerating
                          ? <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Regenerating…</>
                          : <><RefreshCw className="h-3.5 w-3.5" /> Regenerate image</>
                        }
                      </button>
                    )}

                    {currentPageData.text && (
                      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent px-10 md:px-16 lg:px-20 py-6 md:py-10 rounded-b-lg">
                        <p className="text-white text-xl md:text-2xl lg:text-3xl leading-relaxed text-center font-semibold drop-shadow-md">
                          {currentPageData.text}
                        </p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="aspect-[4/5] w-full max-w-2xl mx-auto md:max-w-3xl lg:max-w-4xl bg-muted rounded-lg flex items-center justify-center">
                    <p className="text-muted-foreground">{t('common.loading')}</p>
                  </div>
                )}
              </section>

              {/* Audio Section */}
              {currentPageData.audio_url && (
                <section className="flex justify-center mt-6">
                  <Button
                    onClick={toggleAudio}
                    variant="outline"
                    size="lg"
                    className="flex items-center gap-2"
                    aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
                  >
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
        <nav className="flex justify-between items-center" aria-label="Story navigation">
          <Button
            onClick={handlePrevious}
            disabled={currentPage <= 1}
            variant="outline"
            className="flex items-center gap-2"
            aria-label="Go to previous page"
          >
            <ChevronLeft className="h-4 w-4" />
            {t('common.back')}
          </Button>

          <span className="text-sm text-muted-foreground">
            {isFeedbackPage ? '✨' : `${currentPage} / ${totalPages}`}
          </span>

          <Button
            onClick={handleNext}
            disabled={currentPage >= totalSlidesWithFeedback}
            variant="outline"
            className="flex items-center gap-2"
            aria-label="Go to next page"
          >
            {t('common.next')}
            <ChevronRight className="h-4 w-4" />
          </Button>
        </nav>
      </main>
    </div>
  );
};
