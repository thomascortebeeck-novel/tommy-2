import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { CheckCircle, XCircle } from 'lucide-react';

interface ApprovalDialogProps {
  open: boolean;
  imageUrl: string;
  characterName: string;
  onApprove: () => void;
  onReject: () => void;
  isProcessing?: boolean;
}

export const ApprovalDialog: React.FC<ApprovalDialogProps> = ({
  open,
  imageUrl,
  characterName,
  onApprove,
  onReject,
  isProcessing = false
}) => {
  return (
    <Dialog open={open} onOpenChange={() => !isProcessing && onReject()}>
      <DialogContent className="max-w-2xl w-full mx-auto px-4">
        <DialogHeader>
          <DialogTitle>Character Preview</DialogTitle>
          <DialogDescription>
            Here's your generated character. Do you want to keep it?
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg overflow-hidden border bg-muted/20">
            <img 
              src={imageUrl} 
              alt={`Generated character: ${characterName}`}
              className="w-full h-80 sm:h-96 object-contain bg-white"
            />
          </div>
          <div className="text-center">
            <h3 className="font-semibold text-lg">{characterName}</h3>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button 
            variant="outline" 
            onClick={onReject}
            disabled={isProcessing}
            className="flex items-center gap-2"
          >
            <XCircle className="h-4 w-4" />
            Reject
          </Button>
          <Button 
            onClick={onApprove}
            disabled={isProcessing}
            className="flex items-center gap-2"
          >
            <CheckCircle className="h-4 w-4" />
            {isProcessing ? "Saving..." : "Approve"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};