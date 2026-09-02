import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { UploadDropzone } from '@/components/character/UploadDropzone';

interface UploadStepProps {
  sourceImageUrl: string;
  onFileUpload: (url: string) => void;
}

export const UploadStep: React.FC<UploadStepProps> = ({
  sourceImageUrl,
  onFileUpload
}) => {
  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-2xl font-bold text-foreground mb-2">Let's start with a photo! 📸</h2>
        <p className="text-muted-foreground">
          Upload a clear photo — we'll turn it into an illustrated character
        </p>
      </div>
      
      <Card className="max-w-2xl mx-auto bg-white">
        <CardHeader>
          <CardTitle>Character Photo</CardTitle>
        </CardHeader>
        <CardContent>
          <UploadDropzone
            onFileUpload={onFileUpload}
            uploadedImageUrl={sourceImageUrl}
          />
          <p className="text-sm text-muted-foreground mt-4">
            Upload a reference photo (max 10MB)
          </p>
        </CardContent>
      </Card>
    </div>
  );
};