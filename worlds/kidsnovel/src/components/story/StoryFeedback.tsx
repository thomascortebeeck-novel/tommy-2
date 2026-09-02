import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api } from '@/integrations/api/client';
import { useToast } from '@/components/ui/use-toast';
import { ChevronDown, ChevronUp, Send, Sparkles } from 'lucide-react';

const EMOJI_RATINGS = [
  { value: 1, emoji: '😢', label: 'Not great' },
  { value: 2, emoji: '😕', label: 'Could be better' },
  { value: 3, emoji: '🙂', label: 'It was okay' },
  { value: 4, emoji: '😊', label: 'Really liked it!' },
  { value: 5, emoji: '🤩', label: 'Absolutely loved it!' },
];

interface StoryFeedbackProps {
  storyId: string;
  storyTitle: string;
}

export const StoryFeedback: React.FC<StoryFeedbackProps> = ({ storyId, storyTitle }) => {
  const [rating, setRating] = useState<number | null>(null);
  const [showReview, setShowReview] = useState(false);
  const [review, setReview] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  const handleSubmit = async () => {
    if (!rating) return;

    setIsSubmitting(true);
    try {
      await api.post(`/api/stories/${storyId}/feedback`, {
        rating,
        review: review.trim() || null,
      });
      setSubmitted(true);
      toast({ title: 'Thank you! 🎉', description: 'Your feedback helps us make better stories!' });
    } catch (error) {
      console.error('Feedback error:', error);
      toast({ title: 'Oops!', description: 'Could not save feedback. Try again!', variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <Card className="bg-white">
        <CardContent className="py-12 text-center space-y-6">
          <div className="text-6xl animate-bounce">🌟</div>
          <div className="space-y-2">
            <h3 className="text-2xl font-bold">You're a superstar!</h3>
            <p className="text-muted-foreground">
              Thanks for telling us what you think. We'll use it to make even more magical stories!
            </p>
          </div>
          <div className="flex justify-center gap-2">
            {['⭐', '✨', '🌈', '💫', '🎨'].map((e, i) => (
              <span key={i} className="text-2xl animate-pulse" style={{ animationDelay: `${i * 200}ms` }}>{e}</span>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="bg-white overflow-hidden">
      {/* Fun header */}
      <div className="bg-vanilla-light px-6 py-8 text-center space-y-3">
        <div className="flex justify-center gap-2">
          <Sparkles className="h-6 w-6 text-primary" />
          <span className="text-3xl">📖</span>
          <Sparkles className="h-6 w-6 text-primary" />
        </div>
        <h3 className="text-2xl font-bold">The End!</h3>
        <p className="text-muted-foreground">
          You just finished <span className="font-semibold text-foreground">{storyTitle}</span>
        </p>
      </div>

      <CardContent className="py-8 space-y-8">
        {/* Rating question */}
        <div className="text-center space-y-4">
          <h4 className="text-xl font-semibold">
            Did you enjoy this story? 🤔
          </h4>
          <p className="text-sm text-muted-foreground">
            Pick the face that matches how you feel!
          </p>

          {/* Emoji rating selector */}
          <div className="flex justify-center gap-3 sm:gap-5">
            {EMOJI_RATINGS.map((option) => (
              <button
                key={option.value}
                onClick={() => setRating(option.value)}
                className={`flex flex-col items-center gap-1 p-2 sm:p-3 rounded-xl transition-all duration-200 ${
                  rating === option.value
                    ? 'bg-vanilla scale-110 shadow-card ring-2 ring-primary'
                    : 'hover:bg-vanilla-light hover:scale-105'
                }`}
              >
                <span className="text-3xl sm:text-4xl">{option.emoji}</span>
                <span className={`text-[10px] sm:text-xs font-medium ${
                  rating === option.value ? 'text-foreground' : 'text-muted-foreground'
                }`}>
                  {option.label}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Rating response */}
        {rating && (
          <div className="text-center animate-fade-in">
            <p className="text-lg">
              {rating >= 4 ? '🎉 Yay! We\'re so happy you liked it!' :
               rating >= 3 ? '😊 Thanks for letting us know!' :
               '💙 We\'ll work hard to make the next one even better!'}
            </p>
          </div>
        )}

        {/* Optional review - hidden by default */}
        {rating && (
          <div className="space-y-3 animate-fade-in">
            <button
              onClick={() => setShowReview(!showReview)}
              className="flex items-center gap-2 mx-auto text-sm text-primary hover:underline"
            >
              {showReview ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              {showReview ? 'Hide' : 'Want to tell us more? ✏️'}
            </button>

            {showReview && (
              <div className="max-w-md mx-auto space-y-2 animate-fade-in">
                <Textarea
                  value={review}
                  onChange={(e) => setReview(e.target.value)}
                  placeholder="What did you like? What could be better? Tell us anything! 💬"
                  className="min-h-[80px] resize-none"
                  maxLength={500}
                />
                <p className="text-xs text-muted-foreground text-right">{review.length}/500</p>
              </div>
            )}
          </div>
        )}

        {/* Submit button */}
        {rating && (
          <div className="text-center animate-fade-in">
            <Button
              onClick={handleSubmit}
              variant="hero"
              size="lg"
              disabled={isSubmitting}
              className="px-8"
            >
              {isSubmitting ? (
                'Sending...'
              ) : (
                <span className="flex items-center gap-2">
                  <Send className="h-4 w-4" />
                  Send my feedback!
                </span>
              )}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
