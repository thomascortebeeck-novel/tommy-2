import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Check, Lock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useStyleById } from '@/hooks/useCharacterStyles';

interface Character {
  id: string;
  name: string;
  render_url: string | null;
  style_id: string;
  target_age: number;
  gender?: string;
}

interface SelectableCharacterCardProps {
  character: Character;
  isSelected: boolean;
  isDisabled?: boolean;
  onClick: () => void;
  className?: string;
}

export const SelectableCharacterCard: React.FC<SelectableCharacterCardProps> = ({
  character,
  isSelected,
  isDisabled = false,
  onClick,
  className
}) => {
  const styleOption = useStyleById(character.style_id);
  const styleName = styleOption?.label || character.style_id;

  return (
    <Card
      className={cn(
        "cursor-pointer transition-all hover:shadow-md",
        isSelected && "ring-2 ring-primary",
        isDisabled && "opacity-50 cursor-not-allowed",
        className
      )}
      onClick={() => !isDisabled && onClick()}
    >
      <CardContent className="p-0">
        <div className="aspect-square bg-muted/20 rounded-t-lg overflow-hidden relative">
          <img
            src={character.render_url || '/placeholder.svg'}
            alt={character.name}
            className="w-full h-full object-cover"
          />
          {isSelected && (
            <div className="absolute top-2 right-2 bg-primary text-primary-foreground rounded-full p-1">
              <Check className="h-4 w-4" />
            </div>
          )}
          {isDisabled && (
            <div className="absolute top-2 left-2 bg-muted text-muted-foreground rounded-full p-1">
              <Lock className="h-4 w-4" />
            </div>
          )}
        </div>
        <div className="p-4">
          <h3 className="font-semibold">{character.name}</h3>
          <div className="flex gap-1 mt-2 flex-wrap">
            <Badge variant="tag-style" className="text-xs">
              {styleName}
            </Badge>
            <Badge variant="tag-age" className="text-xs">
              Age {character.target_age}
            </Badge>
            {character.gender && (
              <Badge variant="tag-gender" className="text-xs">
                {character.gender.charAt(0).toUpperCase() + character.gender.slice(1)}
              </Badge>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  );
};