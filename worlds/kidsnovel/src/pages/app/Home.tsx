
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { TopBar } from '@/components/TopBar';
import { HorizontalRail, MediaCard } from '@/components/MediaCard';
import { StoryProgressCard } from '@/components/story/StoryProgressCard';
import { useRealtimeStories } from '@/hooks/useRealtimeStories';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Button } from '@/components/ui/button';
import { Plus, Sparkles } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { listCharacters, deleteCharacter } from '@/utils/characters';
import { getTokenBalance } from '@/utils/tokens';
import { api } from '@/integrations/api/client';
import { PurchaseModal } from '@/components/character/PurchaseModal';
import { StartStoryDialog } from '@/components/story/StartStoryDialog';
import { StoryApprovalDialog } from '@/components/story/StoryApprovalDialog';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { pushEvent } from '@/utils/analytics';

const AppHome: React.FC = () => {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [selectedCharacter, setSelectedCharacter] = useState<any>(null);
  const [showStoryDialog, setShowStoryDialog] = useState(false);
  const [selectedStoryForApproval, setSelectedStoryForApproval] = useState<any>(null);
  const [showStoryApprovalDialog, setShowStoryApprovalDialog] = useState(false);

  // Track Stripe purchase success and handle buy-tokens redirect from native app
  useEffect(() => {
    if (searchParams.get('payment') === 'success') {
      pushEvent('purchase');
      window.history.replaceState({}, '', window.location.pathname);
    }
    if (searchParams.get('action') === 'buy-tokens') {
      setShowPurchaseModal(true);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, [searchParams]);

  // Enable real-time updates
  useRealtimeStories();

  const handleCharacterClick = (character: any) => {
    // Pass the whole character — the dialog reads age, gender, style,
    // created_at, etc. to render the detail view and inline-edit the name.
    setSelectedCharacter(character);
    setShowStoryDialog(true);
  };

  const handleDeleteCharacter = async (characterId: string) => {
    try {
      await deleteCharacter(characterId);
      queryClient.invalidateQueries({ queryKey: ['characters', user?.uid] });
      toast.success('Character deleted successfully');
    } catch (error) {
      console.error('Failed to delete character:', error);
      toast.error('Failed to delete character');
    }
  };

  const handleStoryApprove = (story: any) => {
    setSelectedStoryForApproval(story);
    setShowStoryApprovalDialog(true);
  };

  const { data: characters = [] } = useQuery({
    queryKey: ['characters', user?.uid],
    queryFn: async () => {
      if (!user) return [];
      return await listCharacters(user.uid);
    },
    enabled: !!user,
  });

  // Token balance — shared cache key with TokenBadge, CharacterNew, StoryNew,
  // and the voucher redemption handler so the same number is visible everywhere.
  const { data: tokenBalance = 0 } = useQuery({
    queryKey: ['tokenBalance', user?.uid],
    queryFn: async () => (user ? await getTokenBalance(user.uid) : 0),
    enabled: !!user,
  });

  const { data: stories = [] } = useQuery({
    queryKey: ['stories', user?.uid],
    queryFn: async () => {
      if (!user) return [];
      const data = await api.get<any[]>('/api/stories');
      return data || [];
    },
    // Polling fallback for the Firestore realtime subscription. If any story
    // is mid-generation, refetch every 5s so the UI eventually reflects
    // completion even if the onSnapshot listener dropped silently (Firestore
    // rules hiccup, network blip, tab was backgrounded). Once all stories
    // are in a terminal state this drops to no polling (just invalidations).
    refetchInterval: (query) => {
      const data = query.state.data as any[] | undefined;
      if (!Array.isArray(data)) return false;
      const anyInFlight = data.some((s) => {
        const st = s?.story_status;
        return st === 'approved' || st === 'content_ready' || st === 'pages_generating' || st === 'characters_generating' || st === 'cover_generating' || st === 'content_generating';
      });
      return anyInFlight ? 5000 : false;
    },
    enabled: !!user,
  });

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
      </div>
    );
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background">
        <TopBar onCreateClick={() => setShowPurchaseModal(true)} />

      <main className="container mx-auto px-4 py-8 space-y-12">
        {/* Welcome Section */}
        <section className="text-center space-y-6 py-12">
          <div className="space-y-4">
            <h1 className="text-4xl lg:text-5xl font-bold">
              {t('app.home.welcome').split('Story Universe')[0]}
              <span className="text-primary block">Story Universe</span>
            </h1>
            <p className="text-xl text-muted-foreground max-w-2xl mx-auto">
              {t('app.home.welcomeDesc')}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <Button asChild variant="hero" size="lg">
              <Link to="/app/characters/new">
                <Plus className="h-5 w-5 mr-2" />
                {t('app.home.createCharacter')}
              </Link>
            </Button>
            <Button asChild variant="vanilla" size="lg">
              <Link to="/app/stories/new">
                <Sparkles className="h-5 w-5 mr-2" />
                {t('app.home.createStory')}
              </Link>
            </Button>
          </div>
        </section>

        {/* Stories Rail */}
        <HorizontalRail title={t('app.home.yourStories')}>
          {stories.length > 0 && (
            <div className="flex-shrink-0 w-64 sm:w-80">
              <div className="h-full border-2 border-dashed border-border rounded-2xl hover:border-primary hover:bg-primary/5 transition-colors cursor-pointer">
                <Link to="/app/stories/new" className="block h-full">
                  <div className="h-full flex flex-col items-center justify-center p-6 sm:p-8 space-y-4 min-h-[400px]">
                    <Plus className="h-12 w-12 text-muted-foreground" />
                    <div className="text-center">
                      <p className="font-semibold text-lg">{t('app.home.addStory')}</p>
                      <p className="text-sm text-muted-foreground">{t('app.home.createNewStory')}</p>
                    </div>
                  </div>
                </Link>
              </div>
            </div>
          )}
          {stories.length > 0 ? (
            stories
              .filter(story => {
                // Show all stories except pending status
                return story.story_status !== 'pending';
              })
              .map((story) => (
                <div key={story.id} className="flex-shrink-0 w-64 sm:w-80">
                  <ErrorBoundary>
                     <StoryProgressCard
                       story={story}
                       onDelete={() => {
                         queryClient.invalidateQueries({ queryKey: ['stories', user?.uid] });
                       }}
                       onApprove={handleStoryApprove}
                     />
                  </ErrorBoundary>
                </div>
              ))
          ) : (
            <div className="flex-shrink-0 w-64 sm:w-80 text-center space-y-4 p-6 sm:p-8 border-2 border-dashed border-border rounded-2xl min-h-[400px] flex flex-col justify-center">
              <div className="text-muted-foreground">
                <Sparkles className="h-12 w-12 mx-auto mb-4" />
                <p className="text-lg font-medium">{t('app.home.createFirstStory')}</p>
                <p className="text-sm">Bring your characters to life in magical adventures</p>
              </div>
              <Button asChild variant="vanilla" size="sm">
                <Link to="/app/stories/new">
                  Start Writing
                </Link>
              </Button>
            </div>
          )}
        </HorizontalRail>

        {/* Characters Rail */}
        <HorizontalRail title={t('app.home.yourCharacters')}>
          {characters.length > 0 ? (
            <>
            <div className="flex-shrink-0 w-56 sm:w-64">
              <Link to="/app/characters/new" className="block h-full">
                <div className="border-2 border-dashed border-border rounded-2xl hover:border-primary hover:bg-primary/5 transition-colors cursor-pointer h-full">
                  <div className="aspect-story bg-muted/20 rounded-t-2xl flex items-center justify-center">
                    <Plus className="h-12 w-12 text-muted-foreground" />
                  </div>
                  <div className="p-4 text-center">
                    <p className="font-semibold text-ink">{t('app.home.addCharacter')}</p>
                    <p className="text-sm text-muted-foreground">{t('app.home.createNewCharacter')}</p>
                  </div>
                </div>
              </Link>
            </div>
            {characters
              .filter(character => (character.status === 'ready' || character.status === 'completed') && !character.error_message && character.source === 'user')
              .slice(0, 10)
              .map((character) => (
              <MediaCard
                key={character.id}
                title={character.name}
                imageUrl={character.render_url || '/placeholder.svg'}
                status={character.status}
                onClick={() => handleCharacterClick(character)}
                onDelete={() => handleDeleteCharacter(character.id)}
              />
            ))}
            </>
          ) : (
            <div className="flex-shrink-0 w-56 sm:w-64 text-center space-y-4 p-6 sm:p-8 border-2 border-dashed border-border rounded-2xl h-full flex flex-col justify-center">
              <div className="text-muted-foreground">
                <Plus className="h-12 w-12 mx-auto mb-4" />
                <p className="text-lg font-medium">{t('app.home.createFirstCharacter')}</p>
                <p className="text-sm">Upload a photo and choose a style to get started</p>
              </div>
              <Button asChild variant="hero" size="sm">
                <Link to="/app/characters/new">
                  {t('common.getStarted')}
                </Link>
              </Button>
            </div>
          )}
        </HorizontalRail>

        {/* Quick Actions */}
        <section className="grid md:grid-cols-2 gap-8 py-8">
          <div className="space-y-4 p-8 bg-vanilla-light rounded-2xl">
            <h3 className="text-2xl font-semibold">{t('app.home.buyExtraTokens')}</h3>
            <p className="text-muted-foreground">
              {t('app.home.buyExtraTokensDesc')}
            </p>
            <Button variant="vanilla" onClick={() => setShowPurchaseModal(true)}>
              {t('common.buyTokens')}
            </Button>
          </div>

          <div className="space-y-4 p-8 bg-accent/20 rounded-2xl">
            <h3 className="text-2xl font-semibold">{t('app.home.manageProfile')}</h3>
            <p className="text-muted-foreground">
              {t('app.home.manageProfileDesc')}
            </p>
            <Button variant="outline" onClick={() => navigate('/app/profile')}>
              {t('app.home.editProfile')}
            </Button>
          </div>
        </section>
      </main>

      <PurchaseModal
        open={showPurchaseModal}
        onOpenChange={setShowPurchaseModal}
        onPurchaseComplete={() => {
          // Token balance will refresh automatically
        }}
      />

      <StartStoryDialog
        open={showStoryDialog}
        onOpenChange={setShowStoryDialog}
        character={selectedCharacter}
      />

      <StoryApprovalDialog
        open={showStoryApprovalDialog}
        story={selectedStoryForApproval}
        currentBalance={tokenBalance}
        onApprove={() => {
          setShowStoryApprovalDialog(false);
          setSelectedStoryForApproval(null);
        }}
        onReject={() => {
          setShowStoryApprovalDialog(false);
          setSelectedStoryForApproval(null);
        }}
        onBuyTokens={() => {
          setShowStoryApprovalDialog(false);
          setShowPurchaseModal(true);
        }}
      />
      </div>
    </ErrorBoundary>
  );
};

export default AppHome;
