import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { StylePicker } from '@/components/character/StylePicker';
interface StyleStepProps {
  selectedStyle: string;
  onStyleSelect: (style: string) => void;
}
export const StyleStep: React.FC<StyleStepProps> = ({
  selectedStyle,
  onStyleSelect
}) => {
  return <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-foreground mb-2">Pick a style you love! 🎨</h2>
        <p className="text-muted-foreground">
          Each style gives your character a unique look
        </p>
      </div>
      
      <Card className="max-w-6xl mx-auto bg-white">
        
        <CardContent>
          <StylePicker selectedStyle={selectedStyle} onStyleSelect={onStyleSelect} />
        </CardContent>
      </Card>
    </div>;
};