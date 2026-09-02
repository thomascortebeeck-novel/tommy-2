import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AgeStepper } from '@/components/character/AgeStepper';

interface DetailsStepProps {
  name: string;
  age: number;
  gender: 'male' | 'female' | '';
  onNameChange: (name: string) => void;
  onAgeChange: (age: number) => void;
  onGenderChange: (gender: 'male' | 'female' | '') => void;
}

export const DetailsStep: React.FC<DetailsStepProps> = ({
  name,
  age,
  gender,
  onNameChange,
  onAgeChange,
  onGenderChange
}) => {
  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-foreground mb-2">Tell us about them! ✏️</h2>
        <p className="text-muted-foreground">
          Give your character a name and age
        </p>
      </div>
      
      <Card className="max-w-2xl mx-auto bg-white">
        <CardHeader>
          <CardTitle>Character Information</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="name">Character Name (Optional)</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => onNameChange(e.target.value)}
              placeholder="Leave empty for auto-generated name"
            />
          </div>

          <AgeStepper
            age={age}
            onAgeChange={onAgeChange}
          />

          <div className="space-y-2">
            <Label htmlFor="gender">Gender</Label>
            <Select value={gender} onValueChange={(v) => onGenderChange(v as 'male' | 'female')}>
              <SelectTrigger>
                <SelectValue placeholder="Select gender" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="male">Male</SelectItem>
                <SelectItem value="female">Female</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};