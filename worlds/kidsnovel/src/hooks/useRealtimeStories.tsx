import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { firestore } from '@/integrations/firebase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

// sessionStorage key for the dedup set. Scoped per tab session: the same
// browser tab remembers which stories it already announced (even across
// /app/home remounts), but a fresh tab starts clean.
const ANNOUNCED_READY_KEY = 'kn-announced-ready-stories';

const loadAnnounced = (): Set<string> => {
  try {
    const raw = sessionStorage.getItem(ANNOUNCED_READY_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? new Set(arr) : new Set();
  } catch {
    return new Set();
  }
};

const persistAnnounced = (set: Set<string>) => {
  try {
    sessionStorage.setItem(ANNOUNCED_READY_KEY, JSON.stringify([...set]));
  } catch {
    // private mode / sandboxed iframe — dedup falls back to in-memory only
  }
};

export const useRealtimeStories = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  // Seed the dedup set from sessionStorage so it survives remounts of this
  // hook (e.g. user navigating away from /app/home and back). Without this,
  // every mount would see the initial Firestore snapshot and re-announce
  // every completed story that already existed.
  const announcedReady = useRef<Set<string>>(loadAnnounced());

  useEffect(() => {
    if (!user) return;

    // Subscribe to Firestore story_status collection for this user
    const q = query(
      collection(firestore, 'story_status'),
      where('userId', '==', user.uid)
    );

    const unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        const data = change.doc.data();
        const status = data.status;
        const storyId = change.doc.id;

        // Invalidate stories query so the home-page cards refetch. We do
        // this for BOTH added and modified events — the refetch itself is
        // cheap and just pulls the latest PG rows.
        queryClient.invalidateQueries({ queryKey: ['stories', user.uid] });

        // Notifications are a different beast. Firestore fires
        // change.type === 'added' for every existing doc on the INITIAL
        // snapshot — they look like new events to the listener but they're
        // just historical state. If we toast on 'added' we re-announce
        // every already-completed story every time /app/home mounts.
        //
        // Rule: only a 'modified' event is a real-time transition worth
        // toasting. The dedup set is a second line of defense against the
        // same story being modified more than once (re-auth, rules hiccup,
        // Firestore doing its own thing).
        if (change.type !== 'modified') return;

        const overallStatus = getOverallStatus(status);

        if (overallStatus === 'ready') {
          if (announcedReady.current.has(storyId)) return;
          announcedReady.current.add(storyId);
          persistAnnounced(announcedReady.current);
          showStatusNotification(storyId, overallStatus);
        } else {
          // concept_ready, failed — fire these on every transition. They
          // don't stack up the same way 'ready' does (a story only goes
          // ready once) so a dedup set isn't needed.
          showStatusNotification(storyId, overallStatus);
        }
      });
    }, (error) => {
      // Surface the error so a broken subscription is visible in dev tools.
      // The polling fallback in Home.tsx will keep the UI usable regardless.
      console.error('Realtime subscription error:', error);
    });

    return () => unsubscribe();
  }, [user, queryClient]);
};

/**
 * Ask the browser for permission to show native notifications. Call this
 * from a user gesture (button click) — browsers reject the request when
 * it's not tied to an interaction. Safe to call repeatedly; if the user
 * already granted or denied it's a no-op.
 */
export const requestNotificationPermission = async (): Promise<NotificationPermission> => {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted' || Notification.permission === 'denied') {
    return Notification.permission;
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
};

/**
 * Fire a native browser notification if the user has granted permission.
 * Silently no-ops otherwise — the toast is the always-available fallback.
 */
const fireNativeNotification = (title: string, body: string, storyId: string) => {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    const n = new Notification(title, {
      body,
      icon: '/kidsnovel-logo.png',
      badge: '/favicon-48.png',
      tag: `story-ready-${storyId}`, // replaces prior notifications for the same story
    });
    n.onclick = () => {
      window.focus();
      window.location.href = `/app/stories/${storyId}`;
      n.close();
    };
  } catch (err) {
    console.warn('Native notification failed:', err);
  }
};

const getOverallStatus = (storyStatus: string) => {
  switch (storyStatus) {
    case 'error':
      return 'failed';
    case 'completed':
      return 'ready';
    case 'content_ready':
    case 'awaiting_approval':
      return 'concept_ready';
    case 'content_generating':
    case 'characters_generating':
    case 'cover_generating':
    case 'pages_generating':
      return 'generating';
    default:
      return 'pending';
  }
};

// Sonner auto-dismisses plain toasts after ~4s, BUT toasts that carry an
// `action` button default to sticky-until-clicked in recent versions —
// which is why the "Your story is ready!" banner stayed pinned in the
// bottom-right forever. Passing an explicit `duration` forces auto-dismiss
// regardless of whether an action is present.
const TOAST_DURATION_MS = 5000;

const showStatusNotification = (storyId: string, status: string) => {
  switch (status) {
    case 'ready':
      toast.success('Your story is ready!', {
        description: 'Your story has been completed and is ready to read.',
        duration: TOAST_DURATION_MS,
        action: {
          label: 'Read',
          onClick: () => { window.location.href = `/app/stories/${storyId}`; },
        },
      });
      fireNativeNotification(
        'Your KidsNovel story is ready!',
        'Tap to start reading.',
        storyId,
      );
      break;
    case 'concept_ready':
      toast.info('Story concept ready', {
        description: 'Review and approve your story concept to continue.',
        duration: TOAST_DURATION_MS,
      });
      break;
    case 'failed':
      toast.error('Story generation failed', {
        description: 'There was an error generating your story. Please try again.',
        duration: TOAST_DURATION_MS,
      });
      break;
    case 'generating':
      // Suppress: this would fire every intermediate transition
      // (content_ready, pages_generating, ...) which gets spammy.
      break;
  }
};
