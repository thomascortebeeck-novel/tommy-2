import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useStyleById } from '@/hooks/useCharacterStyles';

interface ConfirmStepProps {
  sourceImageUrl: string;
  style: string;
  age: number;
  gender: 'male' | 'female';
  name: string;
}

export const ConfirmStep: React.FC<ConfirmStepProps> = ({
  sourceImageUrl,
  style,
  age,
  gender,
  name
}) => {
  const selectedStyleOption = useStyleById(style);
  const styleName = selectedStyleOption?.label || 'Unknown Style';

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-foreground mb-2">Ready to create? ✨</h2>
        <p className="text-muted-foreground">
          Take a final look before we bring your character to life
        </p>
      </div>
      
      <Card className="max-w-2xl mx-auto bg-white">
        <CardHeader>
          <CardTitle>Character Preview</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Image Preview */}
          <div className="bg-vanilla-light rounded-lg overflow-hidden flex items-center justify-center p-4">
            <img 
              src={sourceImageUrl || '/placeholder.svg'} 
              alt="Character preview"
              className="max-w-full max-h-96 object-contain rounded-lg"
            />
          </div>
          
          {/* Character Details */}
          <div className="space-y-4">
            <div>
              <Label className="text-sm font-medium text-muted-foreground">Name</Label>
              <p className="text-lg font-semibold">
                {name.trim() || 'Auto-generated name'}
              </p>
            </div>
            
            <div className="flex gap-4 flex-wrap">
              <div>
                <Label className="text-sm font-medium text-muted-foreground">Style</Label>
                <div className="mt-1">
                  <Badge variant="tag-style">{styleName}</Badge>
                </div>
              </div>

              <div>
                <Label className="text-sm font-medium text-muted-foreground">Age</Label>
                <div className="mt-1">
                  <Badge variant="tag-age">Age {age}</Badge>
                </div>
              </div>

              <div>
                <Label className="text-sm font-medium text-muted-foreground">Gender</Label>
                <div className="mt-1">
                  <Badge variant="tag-gender">{gender.charAt(0).toUpperCase() + gender.slice(1)}</Badge>
                </div>
              </div>
            </div>
          </div>

          {/* AI Disclaimer */}
          <div className="mt-4 p-3 bg-vanilla-light rounded-lg border border-vanilla/30">
            <p className="text-xs text-muted-foreground text-center">
              ⚠️ AI-generated characters are creative and unique each time. Results may vary and exact outcomes cannot be guaranteed. You can reject and regenerate if not satisfied.
            </p>
          </div>

        </CardContent>
      </Card>
    </div>
  );
};