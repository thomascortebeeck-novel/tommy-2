import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { SelectableCharacterCard } from '@/components/story/SelectableCharacterCard';
import { Users } from 'lucide-react';

const MAX_CHARACTERS = 3;

interface Character {
  id: string;
  name: string;
  render_url: string;
  style_id: string;
  target_age: number;
  gender?: string;
}

interface CharacterSelectionStepProps {
  characters: Character[];
  selectedCharacters: string[];
  onSelectionChange: (selected: string[]) => void;
}

export const CharacterSelectionStep: React.FC<CharacterSelectionStepProps> = ({
  characters,
  selectedCharacters,
  onSelectionChange
}) => {
  const navigate = useNavigate();
  const [showMaxWarning, setShowMaxWarning] = useState(false);

  // Get the style of the first selected character
  const firstSelectedCharacter = characters.find(char => selectedCharacters.includes(char.id));
  const requiredStyle = firstSelectedCharacter?.style_id;

  const isAtMax = selectedCharacters.length >= MAX_CHARACTERS;

  const toggleCharacter = (characterId: string) => {
    const character = characters.find(char => char.id === characterId);

    // Don't allow selection of characters with different styles
    if (requiredStyle && character?.style_id !== requiredStyle) {
      return;
    }

    if (selectedCharacters.includes(characterId)) {
      // Always allow deselection
      onSelectionChange(selectedCharacters.filter(id => id !== characterId));
      setShowMaxWarning(false);
    } else {
      // Check max limit before adding
      if (isAtMax) {
        setShowMaxWarning(true);
        setTimeout(() => setShowMaxWarning(false), 3000);
        return;
      }
      onSelectionChange([...selectedCharacters, characterId]);
    }
  };

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-foreground mb-2">Who's in your story? 🌟</h2>
        <p className="text-muted-foreground">
          Pick up to {MAX_CHARACTERS} characters to star in your adventure
        </p>
      </div>

      {characters.length === 0 ? (
        <Card className="max-w-md mx-auto">
          <CardContent className="pt-6 text-center">
            <p className="text-muted-foreground mb-4">
              No characters yet — let's create one! 🎨
            </p>
            <Button variant="outline" onClick={() => navigate('/app/characters/new')}>
              Create Your First Character ✨
            </Button>
          </CardContent>
        </Card>
      ) : (
        <TooltipProvider>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-w-6xl mx-auto">
          {characters.map((character) => {
            const isSelected = selectedCharacters.includes(character.id);
            const isStyleDisabled = requiredStyle && character.style_id !== requiredStyle && !isSelected;
            const isMaxDisabled = isAtMax && !isSelected;
            const isDisabled = isStyleDisabled || isMaxDisabled;

            const characterCard = (
              <SelectableCharacterCard
                key={character.id}
                character={character}
                isSelected={isSelected}
                isDisabled={isDisabled}
                onClick={() => toggleCharacter(character.id)}
              />
            );

            if (isStyleDisabled) {
              return (
                <Tooltip key={character.id}>
                  <TooltipTrigger asChild>
                    {characterCard}
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>All characters in a story must have the same style.</p>
                  </TooltipContent>
                </Tooltip>
              );
            }

            if (isMaxDisabled) {
              return (
                <Tooltip key={character.id}>
                  <TooltipTrigger asChild>
                    {characterCard}
                  </TooltipTrigger>
                  <TooltipContent>
                    <p>Your story can have up to {MAX_CHARACTERS} characters. Tap one to swap!</p>
                  </TooltipContent>
                </Tooltip>
              );
            }

            return characterCard;
          })}
        </div>
        </TooltipProvider>
      )}

      {/* Selection counter and max warning */}
      <div className="text-center space-y-2">
        {selectedCharacters.length > 0 && (
          <div className="flex items-center justify-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {selectedCharacters.length} / {MAX_CHARACTERS} characters selected
            </p>
          </div>
        )}

        {/* Max reached warning */}
        {showMaxWarning && (
          <div className="inline-flex items-center gap-2 px-4 py-2 bg-vanilla rounded-lg border border-vanilla/50 animate-fade-in">
            <span className="text-sm font-medium text-foreground">
              Your cast is full! Tap a character to swap them out. 🎭
            </span>
          </div>
        )}

        {isAtMax && !showMaxWarning && (
          <Badge variant="outline" className="text-xs">
            Maximum characters selected
          </Badge>
        )}
      </div>
    </div>
  );
};
