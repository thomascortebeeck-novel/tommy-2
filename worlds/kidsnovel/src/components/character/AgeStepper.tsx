import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Minus, Plus } from 'lucide-react';
interface AgeStepperProps {
  age: number;
  onAgeChange: (age: number) => void;
  min?: number;
  max?: number;
}
export const AgeStepper: React.FC<AgeStepperProps> = ({
  age,
  onAgeChange,
  min = 1,
  max = 99
}) => {
  const handleDecrement = () => {
    if (age > min) {
      onAgeChange(age - 1);
    }
  };
  const handleIncrement = () => {
    if (age < max) {
      onAgeChange(age + 1);
    }
  };
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = parseInt(e.target.value);
    if (!isNaN(value) && value >= min && value <= max) {
      onAgeChange(value);
    }
  };
  return <div className="space-y-2">
      
      <div className="flex items-center space-x-2">
        <Button type="button" variant="outline" size="icon" onClick={handleDecrement} disabled={age <= min}>
          <Minus className="h-4 w-4" />
        </Button>
        <Input id="age" type="number" value={age} onChange={handleInputChange} min={min} max={max} className="w-20 text-center" />
        <Button type="button" variant="outline" size="icon" onClick={handleIncrement} disabled={age >= max}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">Age: {min}-{max} years</p>
    </div>;
};