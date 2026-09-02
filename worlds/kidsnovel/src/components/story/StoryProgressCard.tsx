import React, { useState } from 'react';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Book, AlertCircle, CheckCircle, Loader2, Play, Trash2, Download, Clock } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { useToast } from '@/hooks/use-toast';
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

interface Story {
  id: string;
  title: string;
  summary: string;
  cover_url: string | null;
  story_status: string;
  story_preview_status: string;
  pages_planned: number;
  with_video: boolean;
  created_at: string;
  updated_at: string;
  language: string;
  child_age: number;
  pdf_generation_status?: string;
  pdf_url?: string | null;
  theme?: string | null;
  interest?: string | null;
  custom_prompt?: string | null;
}

interface StoryPage {
  status: string;
}

interface StoryProgressCardProps {
  story: Story;
  onDelete?: () => void;
  onApprove?: (story: Story) => void;
}

/** Truncate text to maxLen on a word boundary, appending "..." */
function truncateAtWord(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const truncated = text.slice(0, maxLen);
  const lastSpace = truncated.lastIndexOf(' ');
  return (lastSpace > 0 ? truncated.slice(0, lastSpace) : truncated).replace(/[,.:;!?]+$/, '') + '...';
}

export const StoryProgressCard = ({ story, onDelete, onApprove }: StoryProgressCardProps) => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // Get story pages for progress tracking
  const { data: pages = [] } = useQuery({
    queryKey: ['story-pages', story.id],
    queryFn: async () => {
      const data = await api.get<StoryPage[]>(`/api/stories/${story.id}/pages`);
      return data || [];
    },
    refetchInterval: 5000,
  });

  const shouldShowCard = () => story.story_status !== 'pending';

  const getStoryStatus = () => {
    if (story.story_status === 'completed') return 'ready';
    if (story.story_status === 'error') return 'failed';
    if (story.story_status === 'approved' ||
        story.story_status === 'content_ready' ||
        story.story_status === 'pages_generating') return 'generating';
    if (story.story_preview_status === 'completed' && story.story_status === 'awaiting_approval') return 'concept_ready';
    if (story.story_status === 'awaiting_approval') return 'concept_ready';
    return 'generating';
  };

  const getSimpleStatusText = () => {
    switch (story.story_status) {
      case 'completed': return null;
      case 'awaiting_approval':
        return story.story_preview_status === 'completed' ? 'Waiting for approval' : 'Story ready for your approval';
      case 'approved': return 'Generating content...';
      case 'content_ready': return 'Content ready, generating images...';
      case 'pages_generating': return 'Creating story pages...';
      case 'error': return 'Error, reach out to support';
      default: return `Status: ${story.story_status}`;
    }
  };

  const handleDeleteClick = (event: React.MouseEvent) => {
    event.stopPropagation();
    setShowDeleteDialog(true);
  };

  const handleConfirmDelete = async () => {
    try {
      await api.delete(`/api/stories/${story.id}`);
      toast({ title: "Story deleted", description: "Your story has been successfully deleted." });
      setShowDeleteDialog(false);
      onDelete?.();
    } catch (error) {
      console.error('Error deleting story:', error);
      toast({ title: "Error", description: "Failed to delete story. Please try again.", variant: "destructive" });
    }
  };

  const handleDownloadPDF = async () => {
    setDownloading(true);
    try {
      toast({ title: 'Generating PDF', description: 'Please wait while we create your PDF...' });
      const response = await fetch(
        `${import.meta.env.VITE_API_URL || 'http://localhost:8080'}/api/stories/${story.id}/pdf`,
        { headers: { 'Authorization': `Bearer ${await (await import('@/integrations/firebase/client')).auth.currentUser?.getIdToken()}` } }
      );
      if (!response.ok) throw new Error('Failed to download PDF');
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `story-${story.id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      toast({ title: 'Download started' });
    } catch (error) {
      console.error('PDF download error:', error);
      toast({ title: 'Download failed', description: error instanceof Error ? error.message : 'Please try again.', variant: 'destructive' });
    } finally {
      setDownloading(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'ready': return 'bg-emerald-100/90 text-emerald-800 border-emerald-200/60';
      case 'concept_ready': return 'bg-blue-100/90 text-blue-800 border-blue-200/60';
      case 'generating': return 'bg-amber-100/90 text-amber-800 border-amber-200/60';
      case 'failed': return 'bg-red-100/90 text-red-800 border-red-200/60';
      default: return 'bg-gray-100/90 text-gray-800 border-gray-200/60';
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'ready': return <CheckCircle className="h-3 w-3" />;
      case 'concept_ready': return <Play className="h-3 w-3" />;
      case 'generating': return <Loader2 className="h-3 w-3 animate-spin" />;
      case 'failed': return <AlertCircle className="h-3 w-3" />;
      default: return <Clock className="h-3 w-3" />;
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'ready': return 'Story complete';
      case 'concept_ready': return 'Ready to approve';
      case 'generating': return 'Generating';
      case 'failed': return 'Generation failed';
      default: return status;
    }
  };

  const storyStatus = getStoryStatus();
  const simpleStatusText = getSimpleStatusText();

  if (!shouldShowCard()) return null;

  const isViewable = storyStatus === 'ready';
  const isReadyToApprove = storyStatus === 'concept_ready' && story.story_status === 'awaiting_approval';
  const isClickable = isViewable || isReadyToApprove;

  const handleCardClick = () => {
    if (isViewable) navigate(`/app/stories/${story.id}`);
    else if (isReadyToApprove) onApprove?.(story);
  };

  return (
    <Card
      className={`h-full flex flex-col transition-all duration-200 hover:shadow-lg bg-primary/15 border-primary/20 ${isClickable ? 'cursor-pointer' : ''}`}
      onClick={isClickable ? handleCardClick : undefined}
    >
      <CardHeader className="pb-3">
        {/* Cover image with status overlay + action buttons */}
        <div className="relative aspect-square w-full mb-3 overflow-hidden rounded-lg bg-muted">
          {story.cover_url ? (
            <img
              src={story.cover_url}
              alt={`Cover for ${story.title}`}
              className="w-full h-full object-cover"
              loading="lazy"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center">
              <Book className="h-12 w-12 text-muted-foreground" />
            </div>
          )}

          {/* Status badge — top-left overlay */}
          <div className="absolute top-2 left-2">
            <Badge
              variant="outline"
              className={`flex items-center gap-1 text-[11px] px-2 py-0.5 backdrop-blur-sm shadow-sm ${getStatusColor(storyStatus)}`}
            >
              {getStatusIcon(storyStatus)}
              {getStatusText(storyStatus)}
            </Badge>
          </div>

          {/* Action buttons — top-right */}
          <div className="absolute top-2 right-2 flex gap-1">
            {story.story_status === 'completed' && (
              <Button
                variant="secondary"
                size="sm"
                className="h-7 w-7 p-0 bg-white/90 hover:bg-white shadow-sm"
                onClick={(e) => { e.stopPropagation(); handleDownloadPDF(); }}
                disabled={downloading}
                aria-label="Download PDF"
              >
                {downloading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
              </Button>
            )}
            <Button
              variant="destructive"
              size="sm"
              className="h-7 w-7 p-0 shadow-sm"
              onClick={handleDeleteClick}
              aria-label="Delete story"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {/* Title */}
        <h3 className="font-semibold text-lg leading-tight line-clamp-2">
          {story.title || 'Untitled Story'}
        </h3>

        {/* Tags — directly below title */}
        {story.theme && story.interest ? (
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            <Badge variant="tag-theme" className="text-[10px] px-2 py-0">{story.theme}</Badge>
            <Badge variant="tag-interest" className="text-[10px] px-2 py-0">{story.interest}</Badge>
          </div>
        ) : story.custom_prompt ? (
          <div className="flex flex-wrap gap-1.5 mt-1.5">
            <Badge variant="tag-custom" className="text-[10px] px-2 py-0">Own written story</Badge>
          </div>
        ) : null}

        {/* Status message for non-completed stories */}
        {simpleStatusText && (
          <p className="text-sm text-muted-foreground mt-1.5">{simpleStatusText}</p>
        )}
      </CardHeader>

      <CardContent className="flex-1 pb-3">
        {/* Description — word-boundary truncation */}
        {story.summary && (
          <p className="text-sm text-muted-foreground mb-3">
            {truncateAtWord(story.summary, 120)}
          </p>
        )}

        {/* Metadata — compact: pages + age only */}
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-1">
            <Book className="h-2.5 w-2.5" />
            <span>{story.pages_planned} pages</span>
          </div>
          <div className="flex items-center gap-1">
            <span>Age {story.child_age}</span>
          </div>
          <div className="flex items-center gap-1">
            <span>{story.language?.toUpperCase()}</span>
          </div>
        </div>

        {/* Failed Generation Info */}
        {storyStatus === 'failed' && (
          <div className="mt-3 p-3 bg-red-50 border border-red-200 rounded-lg">
            <div className="flex items-center gap-2 text-red-800">
              <AlertCircle className="h-4 w-4" />
              <span className="text-sm font-medium">Generation failed</span>
            </div>
            <p className="text-xs text-red-600 mt-1">
              There was an error generating your story. Please try again.
            </p>
          </div>
        )}
      </CardContent>

      {/* CTA button — reduced top padding for compact feel */}
      <div className="px-4 pb-4 pt-1">
        {isViewable ? (
          <Button
            onClick={handleCardClick}
            className="w-full bg-blue-500 hover:bg-blue-600 text-white"
            size="sm"
          >
            Read Story
          </Button>
        ) : isReadyToApprove ? (
          <Button
            onClick={handleCardClick}
            className="w-full"
            size="sm"
            variant="vanilla"
          >
            Review & Approve
          </Button>
        ) : storyStatus === 'failed' ? (
          <Button
            variant="outline"
            className="w-full"
            size="sm"
            onClick={() => navigate('/app/stories/new')}
          >
            Try Again
          </Button>
        ) : null}
      </div>

      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Story</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "{story.title || 'Untitled Story'}"? This action cannot be undone.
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
    </Card>
  );
};
