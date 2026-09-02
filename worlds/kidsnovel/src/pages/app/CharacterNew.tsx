
import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { useQuery } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';

import { StepWizard } from '@/components/character/StepWizard';
import { UploadStep } from '@/components/character/steps/UploadStep';
import { StyleStep } from '@/components/character/steps/StyleStep';
import { DetailsStep } from '@/components/character/steps/DetailsStep';
import { ConfirmStep } from '@/components/character/steps/ConfirmStep';
import { LoadingOverlay } from '@/components/LoadingOverlay';
import { PurchaseModal } from '@/components/character/PurchaseModal';
import { ApprovalDialog } from '@/components/character/ApprovalDialog';

import { getTokenBalance, shouldUseTokens } from '@/utils/tokens';
import { createCharacter } from '@/utils/characters';
import { api } from '@/integrations/api/client';
import goldenCoinIcon from '@/assets/golden-token-n.png';
import { pushEvent } from '@/utils/analytics';

export default function CharacterNewPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();

  // Form state
  const [currentStep, setCurrentStep] = useState(1);
  const [name, setName] = useState('');
  const [style, setStyle] = useState<string>('');
  const [age, setAge] = useState(7);
  const [gender, setGender] = useState<'male' | 'female' | ''>('');
  const [sourceImageUrl, setSourceImageUrl] = useState('');

  // UI state
  const [showPurchaseModal, setShowPurchaseModal] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [showApprovalDialog, setShowApprovalDialog] = useState(false);
  const [generatedImageUrl, setGeneratedImageUrl] = useState<string>('');
  const [isApproving, setIsApproving] = useState(false);
  const [pendingCharacterData, setPendingCharacterData] = useState<any>(null);
  const [currentCharacterId, setCurrentCharacterId] = useState<string>('');
  const [pollingInterval, setPollingInterval] = useState<NodeJS.Timeout | null>(null);

  // Check token balance
  const { data: tokenBalance = 0 } = useQuery({
    queryKey: ['tokenBalance', user?.uid],
    queryFn: async () => {
      if (!user) return 0;
      return await getTokenBalance(user.uid);
    },
    enabled: !!user,
  });

  const totalSteps = 4;

  // Cleanup polling interval on unmount
  useEffect(() => {
    return () => {
      if (pollingInterval) {
        clearInterval(pollingInterval);
      }
    };
  }, [pollingInterval]);

  // Step validation
  const canProceedFromStep = (step: number): boolean => {
    switch (step) {
      case 1: return !!sourceImageUrl.trim();
      case 2: return !!gender; // Name is optional, age has a default, gender must be chosen
      case 3: return !!style;
      case 4: return true; // Confirmation step
      default: return false;
    }
  };

  const handleNext = () => {
    if (currentStep === totalSteps) {
      handleCreateCharacterOpenRouter(); // Use OpenRouter instead of old function
    } else {
      setCurrentStep(prev => Math.min(prev + 1, totalSteps));
    }
  };

  const handlePrevious = () => {
    setCurrentStep(prev => Math.max(prev - 1, 1));
  };

  const handleCancel = () => {
    navigate('/app/home');
  };

  const handleCreateCharacter = async () => {
    if (!user) {
      toast.error('Please log in to create a character');
      return;
    }

    // Check token balance if tokens are enabled
    if (shouldUseTokens() && tokenBalance < 1) {
      setShowPurchaseModal(true);
      return;
    }

    setIsCreating(true);

    try {
      const result = await createCharacter({
        userId: user.uid,
        styleId: style,
        targetAge: age,
        gender: gender,
        sourceUrl: sourceImageUrl,
        renderUrl: sourceImageUrl,
        name: name.trim() || undefined
      });

      // Store character data for later use
      setPendingCharacterData(result.characterData);
      setCurrentCharacterId(result.character.id);

      // Start polling for character completion
      startPollingCharacter(result.character.id);

      toast.success('Character generation started! Please wait...');
    } catch (error) {
      console.error('Character creation error:', error);
      toast.error('Failed to start character generation. Please try again.');
      setIsCreating(false);
    }
  };

  const handleCreateCharacterOpenRouter = async () => {
    if (!user) {
      toast.error('Please log in to create a character');
      return;
    }

    // Check token balance if tokens are enabled
    if (shouldUseTokens() && tokenBalance < 1) {
      setShowPurchaseModal(true);
      return;
    }

    setIsCreating(true);

    try {
      const result = await api.post('/api/characters/generate', {
        character: {
          style_id: style,
          name: name.trim() || 'Character',
          age: age,
          gender: gender,
          image_url: sourceImageUrl
        }
      });

      if (result?.character) {
        const character = result.character;

        // Character is ready immediately with OpenRouter
        setIsCreating(false);
        setGeneratedImageUrl(character.render_url);
        setCurrentCharacterId(character.id);
        setShowApprovalDialog(true);

        toast.success('Character created successfully!');
      } else {
        throw new Error('Unexpected response from character creation');
      }
    } catch (error: any) {
      console.error('Character creation error:', error);
      if (error?.status === 422) {
        // Image model declined the photo (safety filter) — actionable message,
        // shown longer so the user reads the "try a different photo" advice.
        toast.error(error.message, { duration: 10000 });
      } else {
        toast.error(`Failed to create character: ${error.message}`);
      }
      setIsCreating(false);
    }
  };

  const startPollingCharacter = (characterId: string) => {
    const interval = setInterval(async () => {
      try {
        // Poll via the characters list endpoint and find our character
        const characters = await api.get<any[]>('/api/characters');
        const data = characters?.find((c: any) => c.id === characterId);

        if (!data) return;

        if ((data.status === 'ready' || data.status === 'completed') && data.render_url) {
          // Character is ready, show approval dialog
          clearInterval(interval);
          setPollingInterval(null);
          setIsCreating(false);
          setGeneratedImageUrl(data.render_url);
          setShowApprovalDialog(true);
        } else if (data.status === 'failed') {
          // Character generation failed
          clearInterval(interval);
          setPollingInterval(null);
          setIsCreating(false);
          toast.error(data.error_message || 'Character generation failed. Please try again.');
        }
      } catch (error) {
        console.error('Error polling character status:', error);
      }
    }, 3000); // Poll every 3 seconds

    setPollingInterval(interval);
  };

  const handleApproveCharacter = async () => {
    if (!user || !currentCharacterId) return;

    // The token debit already happened server-side when generation succeeded
    // (see backend/02-characters/src/routes/characters.ts). Approval is now a
    // pure "keep the record" action — no billing here.
    setIsApproving(true);
    try {
      pushEvent('character_created', { character_id: currentCharacterId, tokens_spent: 1 });

      toast.success('Character approved and saved successfully!');
      setShowApprovalDialog(false);
      navigate('/app/home');
    } catch (error) {
      console.error('Character approval error:', error);
      toast.error('Failed to approve character. Please try again.');
    } finally {
      setIsApproving(false);
    }
  };

  const handleRejectCharacter = async () => {
    if (currentCharacterId) {
      // Delete the rejected character via API
      try {
        await api.delete(`/api/characters/${currentCharacterId}`);
        console.log('Rejected character deleted successfully:', currentCharacterId);
      } catch (error) {
        console.error('Error deleting rejected character:', error);
        toast.error('Failed to reject character properly. Please try again.');
        return;
      }
    }

    setShowApprovalDialog(false);
    setGeneratedImageUrl('');
    setPendingCharacterData(null);
    setCurrentCharacterId('');
    setCurrentStep(1); // Reset to first step for regeneration
    toast.info('Character rejected. You can modify settings and generate a new one.');
  };

  const renderStepContent = () => {
    switch (currentStep) {
      case 1:
        return (
          <UploadStep
            sourceImageUrl={sourceImageUrl}
            onFileUpload={setSourceImageUrl}
          />
        );
      case 2:
        return (
          <DetailsStep
            name={name}
            age={age}
            gender={gender}
            onNameChange={setName}
            onAgeChange={setAge}
            onGenderChange={setGender}
          />
        );
      case 3:
        return (
          <StyleStep
            selectedStyle={style}
            onStyleSelect={setStyle}
          />
        );
      case 4:
        return (
          <ConfirmStep
            sourceImageUrl={sourceImageUrl}
            style={style}
            age={age}
            gender={gender}
            name={name}
          />
        );
      default:
        return null;
    }
  };

  if (!user) {
    return <div>Please log in to create characters.</div>;
  }

  return (
    <div className="min-h-screen bg-background">
      {(isCreating || isApproving) && (
        <LoadingOverlay
          message={isCreating ? t('character.create.generating') : t('character.create.saving')}
        />
      )}

      <StepWizard
        title={t('character.create.title')}
        currentStep={currentStep}
        totalSteps={4}
        onNext={currentStep === 4 ? handleCreateCharacterOpenRouter : handleNext}
        onPrevious={handlePrevious}
        onCancel={handleCancel}
        canProceed={canProceedFromStep(currentStep)}
        isLastStep={currentStep === 4}
        nextLabel={currentStep === 4 ? (shouldUseTokens() ? (
          <span className="flex items-center gap-1 text-sm">
            {t('character.create.createCost')}
            <img src={goldenCoinIcon} alt="token" className="h-4 w-4 mix-blend-multiply" />
          </span>
        ) : t('character.create.title')) : t('common.next')}
      >
        {renderStepContent()}
      </StepWizard>

      <PurchaseModal
        open={showPurchaseModal}
        onOpenChange={setShowPurchaseModal}
        onPurchaseComplete={() => {
          // Refresh token balance after purchase
          if (user?.uid) {
            getTokenBalance(user.uid).then(balance => {
              // Token balance will be refreshed automatically via the query
            });
          }
        }}
      />

      <ApprovalDialog
        open={showApprovalDialog}
        imageUrl={generatedImageUrl}
        characterName={name || 'Your Character'}
        onApprove={handleApproveCharacter}
        onReject={handleRejectCharacter}
        isProcessing={isApproving}
      />
    </div>
  );
}
