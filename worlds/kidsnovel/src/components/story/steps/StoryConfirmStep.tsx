import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TokenBadge } from '@/components/TokenBadge';
import { useCharacterStyles } from '@/hooks/useCharacterStyles';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { StoryFormData } from '@/pages/app/StoryNew';
import { Book } from 'lucide-react';

interface Character {
  id: string;
  name: string;
  render_url: string;
  style_id: string;
  target_age: number;
  gender: string;
}

interface StoryConfirmStepProps {
  formData: StoryFormData;
  characters: Character[];
  tokenCost: number;
  currentBalance: number;
  onUpdateFormData: (updates: Partial<StoryFormData>) => void;
}

export const StoryConfirmStep: React.FC<StoryConfirmStepProps> = ({
  formData,
  characters,
  tokenCost,
  currentBalance,
  onUpdateFormData
}) => {
  const { data: styles = [] } = useCharacterStyles();
  const { user } = useAuth();
  const { toast } = useToast();

  const getStyleName = (styleId: string) => {
    const style = styles.find(s => s.id === styleId);
    return style ? style.label : 'Unknown Style';
  };
  const selectedCharacters = characters.filter(char =>
    formData.selectedCharacters.includes(char.id)
  );

  const mainCharacters = characters.filter(char => formData.mainCharacter.includes(char.id));

  const getLanguageLabel = (code: string) => {
    const languages = {
      'en': 'English',
      'es': 'Spanish',
      'fr': 'French',
      'de': 'German',
      'it': 'Italian',
      'pt': 'Portuguese',
      'nl': 'Dutch',
      'pl': 'Polish',
      'ru': 'Russian',
      'ja': 'Japanese',
      'ko': 'Korean',
      'zh': 'Chinese'
    };
    return languages[code as keyof typeof languages] || code;
  };

  const getThemeLabel = (theme: string) => {
    const themes = {
      'adventure': 'Adventure',
      'friendship': 'Friendship',
      'family': 'Family',
      'animals': 'Animals',
      'magic': 'Magic & Fantasy',
      'space': 'Space & Sci-Fi',
      'mystery': 'Mystery',
      'learning': 'Learning & Education',
      'nature': 'Nature & Environment',
      'holidays': 'Holidays & Celebrations'
    };
    return themes[theme as keyof typeof themes] || theme;
  };

  const getInterestLabel = (interest: string) => {
    const interests = {
      'dinosaurs': 'Dinosaurs',
      'princesses': 'Princesses',
      'superheroes': 'Superheroes',
      'pirates': 'Pirates',
      'robots': 'Robots',
      'unicorns': 'Unicorns',
      'dragons': 'Dragons',
      'cars': 'Cars & Vehicles',
      'sports': 'Sports',
      'cooking': 'Cooking',
      'music': 'Music',
      'art': 'Art & Creativity'
    };
    return interests[interest as keyof typeof interests] || interest;
  };


  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-foreground mb-2">Review Your Story</h2>
        <p className="text-muted-foreground">
          Please review your story settings before generating your preview
        </p>
      </div>

      <div className="max-w-4xl mx-auto space-y-6">
        {/* Main Characters */}
        {mainCharacters.length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Main Characters ({mainCharacters.length})</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {mainCharacters.map((character) => (
                  <div key={character.id} className="flex items-center space-x-4">
                    <div className="w-20 h-20 bg-muted/20 rounded-lg overflow-hidden">
                      <img
                        src={character.render_url || '/placeholder.svg'}
                        alt={character.name}
                        className="w-full h-full object-contain bg-white"
                      />
                    </div>
                    <div>
                      <h4 className="font-medium text-lg">{character.name}</h4>
                      <div className="flex gap-2 mt-1">
                        <Badge variant="tag-style">{getStyleName(character.style_id)}</Badge>
                        <Badge variant="tag-age">Age {character.target_age}</Badge>
                        <Badge variant="tag-gender">{character.gender}</Badge>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Selected Characters (excluding main character) */}
        {selectedCharacters.filter(char => !formData.mainCharacter.includes(char.id)).length > 0 && (
          <Card>
            <CardHeader>
              <CardTitle>Story Characters ({selectedCharacters.filter(char => !formData.mainCharacter.includes(char.id)).length})</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {selectedCharacters
                  .filter(character => !formData.mainCharacter.includes(character.id))
                  .map((character) => (
                    <div key={character.id} className="flex items-center space-x-3">
                      <div className="w-16 h-16 bg-muted/20 rounded-lg overflow-hidden">
                        <img
                          src={character.render_url || '/placeholder.svg'}
                          alt={character.name}
                          className="w-full h-full object-contain bg-white"
                        />
                      </div>
                       <div>
                         <h4 className="font-medium">{character.name}</h4>
                         <div className="flex gap-2 mt-1">
                           <Badge variant="tag-style" className="text-xs">{getStyleName(character.style_id)}</Badge>
                           <Badge variant="tag-age" className="text-xs">Age {character.target_age}</Badge>
                           <Badge variant="tag-gender" className="text-xs">{character.gender}</Badge>
                         </div>
                       </div>
                    </div>
                  ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Story Settings */}
        <Card>
          <CardHeader>
            <CardTitle>Story Settings</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <h4 className="font-medium mb-2">Language</h4>
                <Badge variant="tag-language">{getLanguageLabel(formData.language)}</Badge>
              </div>
              <div>
                <h4 className="font-medium mb-2">Target Age</h4>
                <Badge variant="tag-age">{formData.childAge} years old</Badge>
              </div>
              <div>
                <Label htmlFor="pages" className="flex items-center gap-2 font-medium mb-2">
                  <Book className="h-4 w-4" />
                  Number of Pages
                </Label>
                <Input
                  id="pages"
                  type="number"
                  min={5}
                  max={20}
                  value={formData.pagesPlanned || 5}
                  onChange={e => onUpdateFormData({ pagesPlanned: parseInt(e.target.value) || 5 })}
                  className="w-24"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Choose between 5-20 pages
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Story Content */}
        <Card>
          <CardHeader>
            <CardTitle>Story Content</CardTitle>
          </CardHeader>
          <CardContent>
            {formData.contentType === 'theme' ? (
              <div className="flex gap-2">
                <Badge variant="tag-theme">Theme: {getThemeLabel(formData.theme || '')}</Badge>
                <Badge variant="tag-interest">Interest: {getInterestLabel(formData.interest || '')}</Badge>
              </div>
            ) : (
              <div className="space-y-2">
                <Badge variant="outline">Custom Prompt</Badge>
                <p className="text-sm bg-muted/50 p-3 rounded-lg">
                  "{formData.customPrompt}"
                </p>
              </div>
            )}
          </CardContent>
        </Card>


        {/* Insufficient tokens warning */}
        {currentBalance < 1 && (
          <Card>
            <CardContent className="mt-6">
              <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg">
                <p className="text-sm text-destructive">
                  Insufficient tokens. You need 1 token to generate the story preview.
                </p>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};
