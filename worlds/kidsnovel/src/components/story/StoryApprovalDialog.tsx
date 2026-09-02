import React, { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { TokenBadge } from '@/components/TokenBadge';
import { Book, Calculator, X } from 'lucide-react';
import goldenCoinIcon from '@/assets/golden-token-n.png';
import { api } from '@/integrations/api/client';
import { toast } from '@/hooks/use-toast';
import { useNavigate } from 'react-router-dom';
import { requestNotificationPermission } from '@/hooks/useRealtimeStories';
interface StoryApprovalDialogProps {
  open: boolean;
  story: any;
  currentBalance: number;
  onApprove: (pages: number, withVideo: boolean) => void;
  onReject: () => void;
  onBuyTokens?: () => void;
  initialPages?: number;
}
export const StoryApprovalDialog: React.FC<StoryApprovalDialogProps> = ({
  open,
  story,
  currentBalance,
  onApprove,
  onReject,
  onBuyTokens,
  initialPages = 5
}) => {
  const [pages, setPages] = useState(initialPages);
  const [withVideo, setWithVideo] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const navigate = useNavigate();

  // Reset dialog state when opened with new story or initialPages changes
  useEffect(() => {
    setPages(initialPages);
    setWithVideo(false);
    setIsProcessing(false);
  }, [open, initialPages, story?.id]);

  // Calculate total cost: 1 token per page
  const totalCost = pages;
  if (!story) return null;
  const handleApprove = async () => {
    if (currentBalance < totalCost) {
      // Handle insufficient balance - could open purchase modal
      return;
    }

    setIsProcessing(true);
    try {
      console.log('[StoryApprovalDialog] Starting story generation for story:', story.id);

      // Ask for native-notification permission while we're still inside a
      // user-gesture click handler. Browsers reject Notification.requestPermission
      // outside a gesture, so this is the right place. The user can deny
      // and nothing breaks — we fall back to the in-app toast.
      requestNotificationPermission().catch(() => {});

      // Approve story — onApprove calls PATCH /approve which debits tokens
      // and enqueues generation. Do NOT call /approve again here.
      await onApprove(pages, withVideo);

    } catch (error: any) {
      console.error('[StoryApprovalDialog] Story generation error:', error);

      toast({
        title: "Generation Failed",
        description: error.message || "Failed to start story generation",
        variant: "destructive"
      });
    } finally {
      setIsProcessing(false);
    }
  };
  return <Dialog open={open} onOpenChange={() => {}}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto scrollbar-hide" hideClose>
        <DialogHeader>
          <DialogTitle>Story Preview</DialogTitle>
          <DialogDescription>
            Do you want to keep this story?
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {/* Cover Image */}
          <div className="w-full">
            <div className="w-full rounded-lg overflow-hidden flex items-center justify-center bg-muted/30">
              {story.cover_url ? <img src={story.cover_url} alt={story.title || 'Story cover'} className="w-full h-auto rounded-lg" /> : <div className="text-center text-primary/60 h-80 flex flex-col items-center justify-center">
                  <Book className="h-12 w-12 mx-auto mb-2" />
                  <p className="text-sm font-medium">Story Cover</p>
                  <p className="text-xs">Coming Soon</p>
                </div>}
            </div>
          </div>

          {/* Story Details */}
          <Card>
            <CardContent className="pt-6 space-y-4">
              <div>
                <h3 className="text-xl font-semibold">{story.title}</h3>
                {story.summary && <p className="text-muted-foreground mt-2">{story.summary}</p>}
              </div>

              <div className="flex gap-2">
                <Badge variant="secondary">
                  Age: {story.child_age} years
                </Badge>
                <Badge variant="secondary">
                  Language: {story.language.toUpperCase()}
                </Badge>
              </div>
            </CardContent>
          </Card>

          {/* Story Configuration */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Calculator className="h-5 w-5" />
                Story Configuration
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-6">
                <div className="space-y-3">
                  <Label htmlFor="pages" className="flex items-center gap-2">
                    <Book className="h-4 w-4" />
                    Number of Pages
                  </Label>
                  <Input id="pages" type="number" min={5} max={20} value={pages} onChange={e => setPages(parseInt(e.target.value) || 10)} className="w-32" />
                  <p className="text-sm text-muted-foreground">
                    Choose between 5-20 pages
                  </p>
                </div>

                {/* Video and Audio toggles hidden — feature not shipped yet */}
              </div>



              {/* Cost Calculator */}
              <div className="space-y-3">

                {withVideo && <div className="flex items-center justify-between text-sm text-muted-foreground">
                    <span>Video narration</span>
                    <span>0 tokens (free)</span>
                  </div>}
                <Separator />
                <div className="flex items-center justify-between font-semibold">
                  <span>Total Cost:</span>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium">{totalCost} tokens</span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>Your Balance:</span>
                  <span className="text-sm font-medium">{currentBalance} tokens</span>
                </div>
                {currentBalance < totalCost && <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg space-y-3">
                    <p className="text-sm text-destructive">
                      Insufficient token balance. You need {totalCost - currentBalance} more tokens.
                    </p>
                    {onBuyTokens && <Button variant="outline" size="sm" onClick={onBuyTokens} className="w-full">
                        Buy Tokens
                      </Button>}
                  </div>}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* AI Disclaimer */}
        <div className="p-3 bg-vanilla-light rounded-lg border border-vanilla/30">
          <p className="text-xs text-muted-foreground text-center">
            ⚠️ AI-generated stories and illustrations are creative and unique each time. Exact outcomes cannot be guaranteed. Results may vary based on characters, style, and content.
          </p>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onReject} disabled={isProcessing}>
            Decline
          </Button>
          <Button onClick={handleApprove} disabled={isProcessing || currentBalance < totalCost}>
            {isProcessing ? 'Creating...' : <span className="flex items-center gap-2">
                Create your story {totalCost}
                <img src={goldenCoinIcon} alt="tokens" className="h-4 w-4 mix-blend-multiply" />
              </span>}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>;
};
