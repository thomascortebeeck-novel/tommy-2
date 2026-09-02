import React, { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Trash2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface HorizontalRailProps {
  title: string;
  children: React.ReactNode;
  className?: string;
}

export const HorizontalRail: React.FC<HorizontalRailProps> = ({ 
  title, 
  children, 
  className 
}) => {
  return (
    <div className={cn("space-y-6", className)}>
      <h2 className="text-2xl font-bold text-ink">{title}</h2>
      <div className="overflow-x-auto scrollbar-hide" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
        <div className="flex gap-4 pb-2" style={{ paddingRight: 'calc(100vw - 100%)' }}>
          {children}
        </div>
      </div>
    </div>
  );
};

interface MediaCardProps {
  title: string;
  imageUrl?: string;
  description?: string;
  status?: string;
  href?: string;
  className?: string;
  onClick?: () => void;
  onDelete?: () => void;
  children?: React.ReactNode;
}

export const MediaCard: React.FC<MediaCardProps> = ({
  title,
  imageUrl,
  description,
  status,
  href,
  className,
  onClick,
  onDelete,
  children
}) => {
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const CardComponent = href ? 'a' : 'div';
  const cardProps = href ? { href } : { onClick };
  
  const handleDeleteClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setShowDeleteDialog(true);
  };

  const handleConfirmDelete = () => {
    onDelete?.();
    setShowDeleteDialog(false);
  };
  
  return (
    <>
      <Card 
        className={cn(
          "flex-shrink-0 w-56 sm:w-64 cursor-pointer transition-smooth hover:shadow-card hover:scale-105 h-full bg-vanilla/20 border-vanilla/30",
          className
        )}
        {...(href ? {} : { onClick })}
      >
        {href ? (
          <a href={href} className="block">
            <CardContent className="p-0">
              <div className="aspect-story bg-muted/20 rounded-t-2xl overflow-hidden">
                {imageUrl ? (
                  <img 
                    src={imageUrl} 
                    alt={title}
                    className="w-full h-full object-contain bg-white"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-vanilla-light">
                    <span className="text-muted-foreground">No image</span>
                  </div>
                )}
              </div>
             <div className="p-4 space-y-2">
               <div className="flex items-start justify-between">
                 <h3 className="font-semibold text-ink truncate flex-1">{title}</h3>
                 {onDelete && (
                   <Button
                     variant="ghost"
                     size="sm"
                     onClick={handleDeleteClick}
                     className="ml-2 h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                   >
                     <Trash2 className="h-3 w-3" />
                   </Button>
                 )}
               </div>
               {description && (
                 <p className="text-sm text-muted-foreground">{description}</p>
               )}
               {status && (
                 <p className="text-sm text-muted-foreground capitalize">{status}</p>
               )}
               {children}
             </div>
            </CardContent>
          </a>
        ) : (
          <CardContent className="p-0">
            <div className="aspect-story bg-muted/20 rounded-t-2xl overflow-hidden">
              {imageUrl ? (
                <img 
                  src={imageUrl} 
                  alt={title}
                  className="w-full h-full object-contain bg-white"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center bg-vanilla-light">
                  <span className="text-muted-foreground">No image</span>
                </div>
              )}
            </div>
           <div className="p-4 space-y-2">
             <div className="flex items-start justify-between">
               <h3 className="font-semibold text-ink truncate flex-1">{title}</h3>
               {onDelete && (
                 <Button
                   variant="ghost"
                   size="sm"
                   onClick={handleDeleteClick}
                   className="ml-2 h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                 >
                   <Trash2 className="h-3 w-3" />
                 </Button>
               )}
             </div>
             {description && (
               <p className="text-sm text-muted-foreground">{description}</p>
             )}
             {status && (
               <p className="text-sm text-muted-foreground capitalize">{status}</p>
             )}
             {children}
           </div>
          </CardContent>
        )}
      </Card>

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Character</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{title}"? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>No</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDelete}>
              Yes
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};