import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
interface StoryContentStepProps {
  contentType: 'theme' | 'custom';
  theme?: string;
  interest?: string;
  customPrompt?: string;
  onContentTypeChange: (type: 'theme' | 'custom') => void;
  onThemeChange: (theme: string) => void;
  onInterestChange: (interest: string) => void;
  onCustomPromptChange: (prompt: string) => void;
}
const THEME_OPTIONS = [{
  value: 'friendship',
  label: 'Friendship'
}, {
  value: 'family',
  label: 'Family'
}, {
  value: 'kindness',
  label: 'Kindness & Empathy'
}, {
  value: 'courage',
  label: 'Courage & Bravery'
}, {
  value: 'self_confidence',
  label: 'Self-Confidence'
}, {
  value: 'honesty',
  label: 'Honesty'
}, {
  value: 'perseverance',
  label: 'Perseverance'
}, {
  value: 'teamwork',
  label: 'Teamwork'
}, {
  value: 'responsibility',
  label: 'Responsibility'
}, {
  value: 'adventure',
  label: 'Adventure'
}, {
  value: 'problem_solving',
  label: 'Problem-Solving'
}, {
  value: 'cultures',
  label: 'Cultures & Diversity'
}, {
  value: 'environment',
  label: 'Environment & Nature'
}, {
  value: 'math',
  label: 'Math'
}, {
  value: 'science',
  label: 'Science'
}, {
  value: 'safety',
  label: 'Safety'
}, {
  value: 'community',
  label: 'Community'
}, {
  value: 'health',
  label: 'Health & Wellness'
}, {
  value: 'history',
  label: 'History'
}, {
  value: 'magic',
  label: 'Magic & Fantasy'
}];
const INTEREST_OPTIONS = [{
  value: 'dragons',
  label: 'Dragons'
}, {
  value: 'cars',
  label: 'Cars'
}, {
  value: 'dinosaurs',
  label: 'Dinosaurs'
}, {
  value: 'pirates',
  label: 'Pirates'
}, {
  value: 'unicorns',
  label: 'Unicorns'
}, {
  value: 'football',
  label: 'Football'
}, {
  value: 'superheroes',
  label: 'Superheroes'
}, {
  value: 'farm_animals',
  label: 'Farm Animals'
}, {
  value: 'space',
  label: 'Space & Astronauts'
}, {
  value: 'wild_animals',
  label: 'Wild Animals'
}, {
  value: 'trains',
  label: 'Trains'
}, {
  value: 'knights',
  label: 'Knights'
}, {
  value: 'ocean_animals',
  label: 'Ocean Animals'
}, {
  value: 'fairies',
  label: 'Fairies'
}, {
  value: 'pets',
  label: 'Pets'
}, {
  value: 'airplanes',
  label: 'Airplanes'
}, {
  value: 'cowboys',
  label: 'Cowboys'
}, {
  value: 'music',
  label: 'Music'
}, {
  value: 'construction',
  label: 'Construction'
}, {
  value: 'cooking',
  label: 'Food & Cooking'
}];
export const StoryContentStep: React.FC<StoryContentStepProps> = ({
  contentType,
  theme,
  interest,
  customPrompt,
  onContentTypeChange,
  onThemeChange,
  onInterestChange,
  onCustomPromptChange
}) => {
  return <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-foreground mb-2">Story Content</h2>
        <p className="text-muted-foreground">
          Choose how you want to create your story
        </p>
      </div>

      {/* Content Type Selection */}
      <div className="flex justify-center gap-4 max-w-2xl mx-auto">
        <Button variant={contentType === 'theme' ? 'default' : 'outline'} onClick={() => onContentTypeChange('theme')} className="flex-1">
          Theme & Interest
        </Button>
        <Button variant={contentType === 'custom' ? 'default' : 'outline'} onClick={() => onContentTypeChange('custom')} className="flex-1">
          Free
        </Button>
      </div>

      {contentType === 'theme' ? <Card className="max-w-2xl mx-auto">
          <CardHeader>
            <CardTitle>Choose Theme & Interest</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="space-y-2">
              <Label htmlFor="theme">Story Theme</Label>
              <Select value={theme} onValueChange={onThemeChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a theme" />
                </SelectTrigger>
                <SelectContent>
                  {THEME_OPTIONS.map(option => <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>)}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="interest">Child's Interest</Label>
              <Select value={interest} onValueChange={onInterestChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Select an interest" />
                </SelectTrigger>
                <SelectContent>
                  {INTEREST_OPTIONS.map(option => <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </CardContent>
        </Card> : <Card className="max-w-2xl mx-auto">
          <CardHeader>
            <CardTitle>Free</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="prompt">What should your story be about?</Label>
              <Textarea id="prompt" value={customPrompt || ''} onChange={e => onCustomPromptChange(e.target.value)} placeholder="Describe your story idea! What do you want the story to be about? Maybe something you learned, did today, or will do tomorrow." className="min-h-32" />
            </div>
          </CardContent>
        </Card>}
    </div>;
};