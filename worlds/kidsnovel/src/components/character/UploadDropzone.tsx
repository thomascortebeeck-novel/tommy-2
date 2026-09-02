
import React, { useCallback, useState } from 'react';
import { useDropzone } from 'react-dropzone';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { X, Image as ImageIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '@/integrations/firebase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { resizeImageToSquare, isImageFile } from '@/utils/imageResize';

interface UploadDropzoneProps {
  onFileUpload: (url: string) => void;
  uploadedImageUrl?: string;
  className?: string;
}

export const UploadDropzone: React.FC<UploadDropzoneProps> = ({
  onFileUpload,
  uploadedImageUrl,
  className
}) => {
  const { user } = useAuth();
  const [isUploading, setIsUploading] = useState(false);

  const uploadFile = useCallback(async (file: File) => {
    if (!user) {
      toast.error('You must be logged in to upload files');
      return;
    }

    setIsUploading(true);
    try {
      // Check if it's an image file
      if (!isImageFile(file)) {
        toast.error('Please upload an image file');
        return;
      }

      // Resize image to 1:1 square before uploading
      const resizedFile = await resizeImageToSquare(file, 1024);

      const fileExt = resizedFile.name.split('.').pop();
      const fileName = `${user.uid}/uploads/${crypto.randomUUID()}.${fileExt}`;

      const storageRef = ref(storage, `characters/${fileName}`);
      await uploadBytes(storageRef, resizedFile, {
        contentType: resizedFile.type,
        customMetadata: { cacheControl: '3600' }
      });

      const publicUrl = await getDownloadURL(storageRef);

      onFileUpload(publicUrl);
      toast.success('Image uploaded and resized to square format');
    } catch (error) {
      console.error('Upload error:', error);
      toast.error('Failed to upload image');
    } finally {
      setIsUploading(false);
    }
  }, [user, onFileUpload]);

  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (file) {
      // Basic size check (10MB)
      if (file.size > 10 * 1024 * 1024) {
        toast.error('File size must be less than 10MB');
        return;
      }
      uploadFile(file);
    }
  }, [uploadFile]);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg']
    },
    maxFiles: 1,
    disabled: isUploading
  });

  const handleRemove = () => {
    onFileUpload('');
  };

  if (uploadedImageUrl) {
    return (
      <Card className={cn("relative overflow-hidden bg-vanilla-light", className)}>
        <CardContent className="p-4">
          <div className="relative">
            <img
              src={uploadedImageUrl}
              alt="Uploaded character"
              className="w-full h-auto max-h-80 object-contain rounded-lg border border-border"
              onError={(e) => {
                console.error('Failed to load uploaded image:', uploadedImageUrl);
                e.currentTarget.src = '/placeholder.svg';
              }}
            />
            <Button
              variant="destructive"
              size="icon"
              className="absolute top-2 right-2 shadow-lg"
              onClick={handleRemove}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={cn("transition-colors bg-vanilla-light", className)}>
      <CardContent className="p-0">
        <div
          {...getRootProps()}
          className={cn(
            "min-h-48 border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors flex items-center justify-center",
            isDragActive ? "border-primary bg-primary/5" : "border-muted-foreground/25",
            isUploading && "opacity-50 cursor-not-allowed"
          )}
        >
          <input {...getInputProps()} />
          <div className="flex flex-col items-center justify-center space-y-4">
            {isUploading ? (
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
            ) : (
              <ImageIcon className="h-12 w-12 text-muted-foreground" />
            )}
            <div>
              <p className="text-lg font-medium">
                {isUploading ? 'Uploading...' : 'Upload Character Photo'}
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Drag & drop or click to select (max 10MB)
                <br />
                Images will be automatically resized to square format
              </p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
