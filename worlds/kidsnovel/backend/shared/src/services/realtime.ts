import * as admin from 'firebase-admin';

let firestore: admin.firestore.Firestore;

export function initFirestore() {
  firestore = admin.firestore();
}

// Update story status in Firestore for realtime frontend updates
export async function updateStoryStatus(
  storyId: string,
  status: string,
  userId: string,
  extra?: Record<string, any>
): Promise<void> {
  try {
    await firestore.doc(`story_status/${storyId}`).set(
      {
        status,
        userId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
        ...extra,
      },
      { merge: true }
    );
    console.log(`[Realtime] Updated story_status/${storyId} → ${status}`);
  } catch (error) {
    console.error(`[Realtime] Failed to update story_status/${storyId}:`, error);
    // Don't throw — realtime is best-effort, should not break the pipeline
  }
}

// Update character status in Firestore
export async function updateCharacterStatus(
  characterId: string,
  status: string,
  userId: string
): Promise<void> {
  try {
    await firestore.doc(`character_status/${characterId}`).set(
      {
        status,
        userId,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    console.error(`[Realtime] Failed to update character_status/${characterId}:`, error);
  }
}

// Clean up status documents after completion
export async function deleteStoryStatus(storyId: string): Promise<void> {
  try {
    await firestore.doc(`story_status/${storyId}`).delete();
  } catch (error) {
    console.error(`[Realtime] Failed to delete story_status/${storyId}:`, error);
  }
}

// ── Social brief realtime mirror ──────────────────────────────────────
// Postgres is write-truth; these mirror display fields for the admin panel.
export async function mirrorBrief(
  briefId: string,
  data: Record<string, any>,
): Promise<void> {
  try {
    await firestore.doc(`social_briefs/${briefId}`).set(
      { ...data, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true },
    );
  } catch (error) {
    console.error(`[Realtime] Failed to mirror social_briefs/${briefId}:`, error);
  }
}

export async function mirrorBriefAsset(
  briefId: string,
  assetId: string,
  data: Record<string, any>,
): Promise<void> {
  try {
    await firestore.doc(`social_briefs/${briefId}/assets/${assetId}`).set(
      { ...data, updatedAt: admin.firestore.FieldValue.serverTimestamp() },
      { merge: true },
    );
  } catch (error) {
    console.error(`[Realtime] Failed to mirror social_briefs/${briefId}/assets/${assetId}:`, error);
  }
}
