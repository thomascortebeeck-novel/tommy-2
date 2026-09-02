import React, { useEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Sparkles, Plus, Pencil, Loader2, Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { updateCharacterName } from '@/utils/characters';
import { getStyleDisplayName } from '@/hooks/useCharacterStyles';
import { useAuth } from '@/contexts/AuthContext';

interface StartStoryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Accepts the whole character row as returned by GET /api/characters —
  // we read name, render_url, target_age, gender, created_at and the
  // nested character_styles.name for the detail view.
  character?: any;
}

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export const StartStoryDialog: React.FC<StartStoryDialogProps> = ({
  open,
  onOpenChange,
  character,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  // Local name state so we can show the edited value immediately while the
  // PATCH is in flight. Reset every time a different character is opened.
  const [editedName, setEditedName] = useState<string>('');
  const [isEditingName, setIsEditingName] = useState(false);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (character) {
      setEditedName(character.name ?? '');
      setIsEditingName(false);
      setSaveState('idle');
    }
  }, [character?.id, character?.name]);

  // Auto-focus the input when entering edit mode
  useEffect(() => {
    if (isEditingName) {
      // setTimeout so the input is mounted before we focus it
      const t = setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 0);
      return () => clearTimeout(t);
    }
  }, [isEditingName]);

  const handleStartStory = () => {
    if (character) {
      navigate(`/app/stories/new?characterId=${character.id}`);
    } else {
      navigate('/app/stories/new');
    }
    onOpenChange(false);
  };

  const commitName = async () => {
    if (!character) return;
    const trimmed = editedName.trim();
    setIsEditingName(false);

    // No-op if nothing changed
    if (trimmed === (character.name ?? '').trim()) {
      setEditedName(character.name ?? '');
      return;
    }

    // Client-side validation mirrors backend (1-100 chars)
    if (trimmed.length < 1 || trimmed.length > 100) {
      toast.error('Name must be between 1 and 100 characters');
      setEditedName(character.name ?? '');
      return;
    }

    setSaveState('saving');
    try {
      await updateCharacterName(character.id, trimmed);
      // Optimistic-ish: update the cached character list so the home rail
      // reflects the new name immediately, then invalidate as a safety net.
      queryClient.setQueryData<any[]>(['characters', user?.uid], (old) =>
        Array.isArray(old)
          ? old.map((c) => (c.id === character.id ? { ...c, name: trimmed } : c))
          : old,
      );
      queryClient.invalidateQueries({ queryKey: ['characters', user?.uid] });
      setSaveState('saved');
      // Drop the "saved" indicator after a short beat
      setTimeout(() => setSaveState('idle'), 1500);
    } catch (err: any) {
      console.error('Failed to update character name:', err);
      toast.error(err?.message || 'Failed to save name');
      setEditedName(character.name ?? '');
      setSaveState('error');
      setTimeout(() => setSaveState('idle'), 2000);
    }
  };

  const handleNameKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      (e.target as HTMLInputElement).blur(); // triggers commitName via onBlur
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setEditedName(character?.name ?? '');
      setIsEditingName(false);
    }
  };

  const styleLabel = character?.character_styles?.name
    ? getStyleDisplayName(character.character_styles.name)
    : character?.style_name
      ? getStyleDisplayName(character.style_name)
      : null;

  const createdAtLabel = character?.created_at
    ? new Date(character.created_at).toLocaleDateString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      })
    : null;

  const genderLabel = character?.gender
    ? character.gender.charAt(0).toUpperCase() + character.gender.slice(1)
    : null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader className="text-center space-y-2">
          <DialogTitle className="text-2xl">Create a New Story</DialogTitle>
          <DialogDescription className="text-base">
            {character
              ? 'Ready for a magical adventure?'
              : 'Start crafting an amazing story with your characters!'}
          </DialogDescription>
        </DialogHeader>

        {character && (
          <div className="flex flex-col items-center gap-4 py-2">
            {/* Large avatar */}
            <div className="w-44 h-44 rounded-2xl overflow-hidden bg-muted ring-1 ring-border shadow-sm">
              {character.render_url ? (
                <img
                  src={character.render_url}
                  alt={character.name || 'Character'}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Plus className="h-10 w-10 text-muted-foreground" />
                </div>
              )}
            </div>

            {/* Inline-editable name */}
            <div className="w-full flex flex-col items-center gap-1">
              {isEditingName ? (
                <div className="flex items-center gap-2 w-full max-w-xs">
                  <input
                    ref={inputRef}
                    type="text"
                    value={editedName}
                    onChange={(e) => setEditedName(e.target.value)}
                    onBlur={commitName}
                    onKeyDown={handleNameKeyDown}
                    maxLength={100}
                    className="flex-1 text-center text-2xl font-semibold bg-transparent border-b-2 border-primary outline-none px-2 py-1"
                  />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsEditingName(true)}
                  className={cn(
                    'group inline-flex items-center gap-2 text-2xl font-semibold px-2 py-1 rounded-md',
                    'hover:bg-muted transition-colors',
                  )}
                  title="Click to rename"
                >
                  <span>{editedName || 'Unnamed'}</span>
                  <Pencil className="h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100 transition-opacity" />
                </button>
              )}
              <div className="h-4 text-xs text-muted-foreground flex items-center gap-1">
                {saveState === 'saving' && (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin" />
                    Saving…
                  </>
                )}
                {saveState === 'saved' && (
                  <>
                    <Check className="h-3 w-3 text-green-600" />
                    Saved
                  </>
                )}
                {saveState === 'idle' && !isEditingName && (
                  <span className="opacity-60">Click the name to rename</span>
                )}
              </div>
            </div>

            {/* Tag row — same visual language as character cards */}
            <div className="w-full flex flex-wrap justify-center gap-2">
              {styleLabel && <Badge variant="tag-style">{styleLabel}</Badge>}
              {typeof character.target_age === 'number' && (
                <Badge variant="tag-age">Age {character.target_age}</Badge>
              )}
              {genderLabel && <Badge variant="tag-gender">{genderLabel}</Badge>}
            </div>
            {createdAtLabel && (
              <p className="text-xs text-muted-foreground">Created {createdAtLabel}</p>
            )}
          </div>
        )}

        <div className="flex flex-col gap-3 pt-2">
          <Button onClick={handleStartStory} className="w-full" variant="hero">
            <Sparkles className="h-4 w-4 mr-2" />
            Start Writing Story
          </Button>
          <Button
            onClick={() => onOpenChange(false)}
            variant="outline"
            className="w-full"
          >
            Maybe Later
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
