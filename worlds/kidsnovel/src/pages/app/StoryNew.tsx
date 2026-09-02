import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import { StepWizard } from '@/components/character/StepWizard';
import { LoadingOverlay } from '@/components/LoadingOverlay';
import { PurchaseModal } from '@/components/character/PurchaseModal';
import { StoryApprovalDialog } from '@/components/story/StoryApprovalDialog';
import { CharacterSelectionStep } from '@/components/story/steps/CharacterSelectionStep';
import { StoryDetailsStep } from '@/components/story/steps/StoryDetailsStep';
import { StoryContentStep } from '@/components/story/steps/StoryContentStep';
import { StoryConfirmStep } from '@/components/story/steps/StoryConfirmStep';
import { MainCharacterStep } from '@/components/story/steps/MainCharacterStep';
import { listCharacters } from '@/utils/characters';
import { getTokenBalance, debitTokens } from '@/utils/tokens';
import { api } from '@/integrations/api/client';
import { toast } from '@/hooks/use-toast';
import goldenCoinIcon from '@/assets/golden-token-n.png';
import { pushEvent } from '@/utils/analytics';

export interface StoryFormData {
  selectedCharacters: string[];
  mainCharacter: string[];
  language: string;
  childAge: number;
  contentType: 'theme' | 'custom';
  theme?: string;
  interest?: string;
  customPrompt?: string;
  pagesPlanned?: number;
}

export const StoryNew: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const storyId = searchParams.get('storyId');
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<StoryFormData>({
    selectedCharacters: [],
    mainCharacter: [],
    language: 'en',
    childAge: 4,
    contentType: 'theme',
    pagesPlanned: 5
  });

  // Loading and modal states
  const [isCreating, setIsCreating] = useState(false);
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [showApprovalDialog, setShowApprovalDialog] = useState(false);
  const [generatedStory, setGeneratedStory] = useState<any>(null);
  const [pollingTimeout, setPollingTimeout] = useState<NodeJS.Timeout | null>(null);

  // Fetch user's characters and token balance
  const { data: characters = [] } = useQuery({
    queryKey: ['characters', user?.uid],
    queryFn: () => listCharacters(user?.uid || ''),
    enabled: !!user?.uid
  });

  // NOTE: key must match TokenBadge + CharacterNew (['tokenBalance', uid])
  // so cache invalidations after debits/credits propagate everywhere.
  const { data: tokenBalance = 0, refetch: refetchTokens } = useQuery({
    queryKey: ['tokenBalance', user?.uid],
    queryFn: () => getTokenBalance(user?.uid || ''),
    enabled: !!user?.uid
  });

  // Fetch existing story if storyId is provided
  const { data: existingStory } = useQuery({
    queryKey: ['story', storyId],
    queryFn: async () => {
      if (!storyId) return null;
      const data = await api.get(`/api/stories/${storyId}`);
      return data;
    },
    enabled: !!storyId
  });

  const totalSteps = 5;
  const PREVIEW_COST = 1; // 1 token for preview generation

  // Show approval dialog directly if we have an existing story
  useEffect(() => {
    if (existingStory && existingStory.story_status === 'awaiting_approval') {
      setGeneratedStory(existingStory);
      setShowApprovalDialog(true);
    }
  }, [existingStory]);

  const canProceed = (): boolean => {
    switch (currentStep) {
      case 1:
        return formData.selectedCharacters.length > 0;
      case 2:
        return formData.mainCharacter.length > 0;
      case 3:
        return !!formData.language && formData.childAge >= 2 && formData.childAge <= 8;
      case 4:
        if (formData.contentType === 'theme') {
          return !!formData.theme && !!formData.interest;
        }
        return !!formData.customPrompt && formData.customPrompt.trim().length > 10;
      case 5:
        return true;
      default:
        return false;
    }
  };

  const handleNext = () => {
    if (currentStep < totalSteps) {
      setCurrentStep(prev => prev + 1);
    } else {
      // If on final step and insufficient tokens, show purchase modal
      if (tokenBalance < PREVIEW_COST) {
        setShowPurchaseModal(true);
        return;
      }
      handleCreateStory();
    }
  };

  const handlePrevious = () => {
    if (currentStep > 1) {
      setCurrentStep(prev => prev - 1);
    }
  };

  const handleCancel = () => {
    navigate('/app/home');
  };

  const updateFormData = (updates: Partial<StoryFormData>) => {
    setFormData(prev => ({ ...prev, ...updates }));
  };

  const handleCreateStory = async () => {
    if (!user) return;

    // Check token balance for preview generation
    if (tokenBalance < PREVIEW_COST) {
      setShowPurchaseModal(true);
      return;
    }

    try {
      console.log('[StoryNew] Starting story creation process');
      setIsCreating(true);

      // Build story content based on user selection
      let storyContent = '';
      if (formData.contentType === 'theme') {
        storyContent = `Theme: ${formData.theme}, Interest: ${formData.interest}`;
      } else {
        storyContent = formData.customPrompt || '';
      }

      console.log('[StoryNew] About to call stories/preview API');

      const response = await api.post('/api/stories/preview', {
        character_ids: formData.selectedCharacters,
        main_character_id: formData.mainCharacter,
        age: formData.childAge.toString(),
        language: formData.language,
        story_content: storyContent,
        content_type: formData.contentType,
        pages_planned: formData.pagesPlanned || 5
      });

      console.log('[StoryNew] API response:', response);

      const { story_id } = response;

      // Fetch the created story to show in approval dialog
      const storyData = await api.get(`/api/stories/${story_id}`);

      if (storyData) {
        setIsCreating(false);
        setGeneratedStory(storyData);
        setShowApprovalDialog(true);

        pushEvent('story_preview_created', { tokens_spent: 1 });

        // The backend now debits 1 token after the preview finishes generating.
        // Invalidate the local cache so the top-bar TokenBadge refetches and
        // reflects the new balance immediately instead of staying stale until
        // the user navigates.
        queryClient.invalidateQueries({ queryKey: ['tokenBalance'] });

        toast({
          title: "Story Ready",
          description: "Your story preview is ready for review!",
          variant: "default"
        });
      }

    } catch (error: any) {
      console.error('[StoryNew] Error creating story:', error);
      toast({
        title: "Error",
        description: "Failed to create story. Please try again.",
        variant: "destructive"
      });
      setIsCreating(false);
    }
  };


  const handleApproveStory = async (pages: number, withVideo: boolean) => {
    if (!generatedStory || !user) return;

    try {
      console.log('Starting story approval:', {
        storyId: generatedStory.id,
        pages,
        withVideo,
        userId: user?.uid,
        currentBalance: tokenBalance
      });

      // Clear any existing timeout since user is taking action
      if (pollingTimeout) {
        clearTimeout(pollingTimeout);
        setPollingTimeout(null);
      }

      // Approve story via API (backend handles token debit atomically)
      await api.patch(`/api/stories/${generatedStory.id}/approve`, {
        pages_planned: pages,
        with_video: withVideo,
      });

      pushEvent('story_created', { tokens_spent: pages });

      // Close dialog and navigate
      setShowApprovalDialog(false);
      setGeneratedStory(null);

      toast({
        title: "Story Approved",
        description: `Your ${pages}-page story generation has started! Check back soon.`,
        variant: "default"
      });

      navigate('/app/home');

    } catch (error) {
      console.error('Error in handleApproveStory:', error);
      toast({
        title: "Error",
        description: "Failed to approve story. Please try again.",
        variant: "destructive"
      });
    }
  };

  const handleRejectStory = async () => {
    if (!generatedStory) return;

    try {
      await api.delete(`/api/stories/${generatedStory.id}`);

      setShowApprovalDialog(false);
      setGeneratedStory(null);

      toast({
        title: "Story Rejected",
        description: "You can try creating a new story."
      });
    } catch (error) {
      console.error('Error rejecting story:', error);
    }
  };

  const renderStepContent = () => {
    switch (currentStep) {
      case 1:
        return (
          <CharacterSelectionStep
            characters={characters.filter(character => (character.status === 'ready' || character.status === 'completed') && !character.error_message && character.source === 'user')}
            selectedCharacters={formData.selectedCharacters}
            onSelectionChange={(selected) => {
              updateFormData({
                selectedCharacters: selected,
                // Reset main character if any are no longer in selected characters
                mainCharacter: formData.mainCharacter.filter(id => selected.includes(id))
              });
            }}
          />
        );
      case 2:
        return (
          <MainCharacterStep
            characters={characters.filter(character => (character.status === 'ready' || character.status === 'completed') && !character.error_message && character.source === 'user')}
            selectedCharacters={formData.selectedCharacters}
            mainCharacter={formData.mainCharacter}
            onMainCharacterChange={(mainCharacter) => updateFormData({ mainCharacter })}
          />
        );
      case 3:
        return (
          <StoryDetailsStep
            language={formData.language}
            childAge={formData.childAge}
            onLanguageChange={(language) => updateFormData({ language })}
            onAgeChange={(childAge) => updateFormData({ childAge })}
          />
        );
      case 4:
        return (
          <StoryContentStep
            contentType={formData.contentType}
            theme={formData.theme}
            interest={formData.interest}
            customPrompt={formData.customPrompt}
            onContentTypeChange={(contentType) => updateFormData({ contentType })}
            onThemeChange={(theme) => updateFormData({ theme })}
            onInterestChange={(interest) => updateFormData({ interest })}
            onCustomPromptChange={(customPrompt) => updateFormData({ customPrompt })}
          />
        );
      case 5:
        return (
          <>
            <StoryConfirmStep
              formData={formData}
              characters={characters}
              tokenCost={PREVIEW_COST}
              currentBalance={tokenBalance}
              onUpdateFormData={updateFormData}
            />
            <div className="max-w-2xl mx-auto mt-4 p-3 bg-vanilla-light rounded-lg border border-vanilla/30">
              <p className="text-xs text-muted-foreground text-center">
                ⚠️ AI-generated story previews are creative and unique each time. Exact outcomes cannot be guaranteed. You can reject the preview and try again.
              </p>
            </div>
          </>
        );
      default:
        return null;
    }
  };

  return (
    <>
      <StepWizard
        title="Create Story"
        currentStep={currentStep}
        totalSteps={totalSteps}
        onNext={handleNext}
        onPrevious={handlePrevious}
        onCancel={handleCancel}
        canProceed={canProceed()}
        isLastStep={currentStep === totalSteps}
        nextLabel={currentStep === totalSteps ?
          (tokenBalance >= 1 ? (
            <span className="flex items-center gap-2 px-3 py-1.5">
              Preview 1
              <img src={goldenCoinIcon} alt="Golden Coin" className="h-5 w-5 mix-blend-multiply" />
            </span>
          ) : "Buy Tokens") :
          "Next"
        }
      >
        {renderStepContent()}
      </StepWizard>

      {isCreating && (
        <LoadingOverlay
          message="Creating your story preview..."
          subMessage="Generating story content and cover image..."
        />
      )}

      <PurchaseModal
        open={showPurchaseModal}
        onOpenChange={setShowPurchaseModal}
        onPurchaseComplete={() => {
          // Refresh token balance after purchase
          refetchTokens();
        }}
      />

      <StoryApprovalDialog
        open={showApprovalDialog}
        story={generatedStory}
        currentBalance={tokenBalance}
        initialPages={formData.pagesPlanned || 5}
        onApprove={handleApproveStory}
        onReject={() => {
          setShowApprovalDialog(false);
          setGeneratedStory(null);
        }}
        onBuyTokens={() => {
          setShowPurchaseModal(true);
        }}
      />
    </>
  );
};
