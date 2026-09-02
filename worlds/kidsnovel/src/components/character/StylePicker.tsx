import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useCharacterStyles, type StyleOption } from '@/hooks/useCharacterStyles';

// Export the StyleOption type for backward compatibility - fixed cache issue
export type { StyleOption };

interface StylePickerProps {
  selectedStyle: string | null;
  onStyleSelect: (style: string) => void;
  disabled?: boolean;
}

export const StylePicker: React.FC<StylePickerProps> = ({
  selectedStyle,
  onStyleSelect,
  disabled = false
}) => {
  // Fetch styles from database
  const { data: styles, isLoading, error } = useCharacterStyles();

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardContent className="p-4 text-center">
                <div className="aspect-square bg-muted rounded-lg mb-2" />
                <div className="h-4 bg-muted rounded w-20 mx-auto" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (error || !styles) {
    return (
      <div className="space-y-4">
        <div className="text-center text-muted-foreground">
          Failed to load art styles. Please try again.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
        {styles.map(style => (
          <Card 
            key={style.id} 
            className={cn(
              "cursor-pointer transition-all hover:shadow-md bg-white",
              selectedStyle === style.id && "ring-2 ring-primary",
              disabled && "opacity-50 cursor-not-allowed"
            )} 
            onClick={() => !disabled && onStyleSelect(style.id)}
          >
            <CardContent className="p-4 text-center">
              <div className="aspect-square bg-muted rounded-lg mb-2 overflow-hidden">
                <img 
                  src={style.exampleImage} 
                  alt={`${style.label} example`} 
                  className="w-full h-full object-cover" 
                />
              </div>
              <p className="text-sm font-medium">{style.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
};