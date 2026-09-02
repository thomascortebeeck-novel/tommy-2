// Utility functions for resizing images to 1:1 aspect ratio before uploading

export const resizeImageToSquare = (file: File, targetSize: number = 1024): Promise<File> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    if (!ctx) {
      reject(new Error('Could not get canvas context'));
      return;
    }

    img.onload = () => {
      // Set canvas to square dimensions
      canvas.width = targetSize;
      canvas.height = targetSize;

      // Calculate dimensions to fit entire image within square without cropping
      const { width: imgWidth, height: imgHeight } = img;
      
      // Scale image so the larger dimension fits within target size
      const scale = targetSize / Math.max(imgWidth, imgHeight);
      const scaledWidth = imgWidth * scale;
      const scaledHeight = imgHeight * scale;
      
      // Center the scaled image within the square
      const offsetX = (targetSize - scaledWidth) / 2;
      const offsetY = (targetSize - scaledHeight) / 2;

      // Fill with white background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetSize, targetSize);
      
      // Draw the image centered and scaled to fit
      ctx.drawImage(img, offsetX, offsetY, scaledWidth, scaledHeight);
      
      // Convert canvas to blob and then to file
      canvas.toBlob((blob) => {
        if (blob) {
          const resizedFile = new File([blob], file.name, {
            type: file.type,
            lastModified: Date.now()
          });
          resolve(resizedFile);
        } else {
          reject(new Error('Failed to create resized image'));
        }
      }, file.type, 0.9);
    };

    img.onerror = () => {
      reject(new Error('Failed to load image'));
    };

    img.src = URL.createObjectURL(file);
  });
};

export const isImageFile = (file: File): boolean => {
  return file.type.startsWith('image/');
};