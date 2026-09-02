import React from 'react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { SelectableCharacterCard } from '@/components/story/SelectableCharacterCard';

interface Character {
  id: string;
  name: string;
  render_url: string | null;
  style_id: string;
  target_age: number;
  gender?: string;
}

interface MainCharacterStepProps {
  characters: Character[];
  selectedCharacters: string[];
  mainCharacter: string[];
  onMainCharacterChange: (characterIds: string[]) => void;
}

export const MainCharacterStep: React.FC<MainCharacterStepProps> = ({
  characters,
  selectedCharacters,
  mainCharacter,
  onMainCharacterChange
}) => {
  // Filter to only show selected characters
  const selectableCharacters = characters.filter(character => 
    selectedCharacters.includes(character.id)
  );

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-foreground mb-2">Choose Main Characters</h2>
        <p className="text-muted-foreground">
          Select one or more main characters for your story from your chosen characters
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-w-6xl mx-auto">
        {selectableCharacters.map((character) => {
          const isSelected = mainCharacter.includes(character.id);
          
          return (
            <SelectableCharacterCard
              key={character.id}
              character={character}
              isSelected={isSelected}
              onClick={() => {
                if (isSelected) {
                  onMainCharacterChange(mainCharacter.filter(id => id !== character.id));
                } else {
                  onMainCharacterChange([...mainCharacter, character.id]);
                }
              }}
            />
          );
        })}
      </div>

      {selectableCharacters.length === 0 && (
        <div className="text-center py-8">
          <p className="text-muted-foreground">
            No characters available. Please go back and select characters first.
          </p>
        </div>
      )}
    </div>
  );
};