import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

interface StepWizardProps {
  title: string;
  currentStep: number;
  totalSteps: number;
  onNext: () => void;
  onPrevious: () => void;
  onCancel: () => void;
  canProceed: boolean;
  isLastStep: boolean;
  nextLabel?: React.ReactNode;
  children: React.ReactNode;
}

export const StepWizard: React.FC<StepWizardProps> = ({
  title,
  currentStep,
  totalSteps,
  onNext,
  onPrevious,
  onCancel,
  canProceed,
  isLastStep,
  nextLabel,
  children
}) => {
  const { t } = useTranslation();
  const steps = Array.from({ length: totalSteps }, (_, i) => i + 1);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Progress Header — same background, no borders */}
      <div className="container mx-auto px-4 pt-6 pb-4">
        <div className="flex items-center justify-between mb-4">
          <h1 className="text-2xl">{title}</h1>
          <div className="text-sm text-muted-foreground">
            {t('character.create.step', { current: currentStep, total: totalSteps })}
          </div>
        </div>

        <div className="flex items-center space-x-2">
          {steps.map((step, index) => (
            <React.Fragment key={step}>
              <div className={cn(
                "flex items-center justify-center w-8 h-8 rounded-full text-sm font-medium transition-colors",
                step <= currentStep
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-muted-foreground"
              )}>
                {step}
              </div>
              {index < steps.length - 1 && (
                <div className={cn(
                  "flex-1 h-1 rounded-full transition-colors",
                  step < currentStep ? "bg-primary" : "bg-muted"
                )} />
              )}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Step Content — grows to fill available space */}
      <main className="container mx-auto px-4 py-6 flex-1">
        {children}
      </main>

      {/* Navigation — sticky at bottom, same background */}
      <div className="sticky bottom-0 bg-background/95 backdrop-blur-sm">
        <div className="container mx-auto px-4 py-4">
          <div className="flex justify-center items-center gap-3">
            <Button variant="outline" onClick={onCancel} size="lg">
              {t('common.cancel')}
            </Button>
            {currentStep > 1 && (
              <Button variant="outline" onClick={onPrevious} size="lg">
                <ChevronLeft className="h-4 w-4 mr-1" />
                {t('common.back')}
              </Button>
            )}
            <Button
              onClick={onNext}
              disabled={!canProceed}
              size="lg"
              variant={isLastStep ? "hero" : "default"}
            >
              {isLastStep ? (nextLabel || t('common.next')) : t('common.next')}
              {!isLastStep && <ChevronRight className="h-4 w-4 ml-1" />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
