import { Router, Request, Response } from 'express';
import { requireAuth, getSignedUrl } from '@kidsnovel/shared';
import { Storage } from '@google-cloud/storage';

const router = Router();

const ALLOWED_UPLOAD_BUCKETS = ['characters', 'profile-images', 'ticket-images'];
const ALLOWED_DOWNLOAD_BUCKETS = ['characters', 'profile-images', 'ticket-images', 'story-images', 'story-covers', 'pdfs'];
const ALLOWED_CONTENT_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

// POST /api/storage/upload-url — generate a signed upload URL
router.post('/upload-url', requireAuth, async (req: Request, res: Response) => {
  try {
    const { bucket, path, contentType } = req.body;

    if (!ALLOWED_UPLOAD_BUCKETS.includes(bucket)) {
      res.status(400).json({ error: 'Invalid bucket' });
      return;
    }

    // SECURITY: Validate content type
    if (!ALLOWED_CONTENT_TYPES.includes(contentType)) {
      res.status(400).json({ error: 'Invalid content type. Only images are allowed.' });
      return;
    }

    // SECURITY: Validate path — must start with user's ID, no traversal
    if (!path || typeof path !== 'string' || path.includes('..') || !path.startsWith(`${req.userId}/`)) {
      res.status(400).json({ error: 'Invalid path. Must start with your user ID.' });
      return;
    }

    const bucketPrefix = process.env.GCS_BUCKET_PREFIX || 'kidsnovel';
    const storage = new Storage();
    const bucketName = `${bucketPrefix}-${bucket}`;
    const file = storage.bucket(bucketName).file(path);

    const [uploadUrl] = await file.getSignedUrl({
      action: 'write',
      expires: Date.now() + 15 * 60 * 1000,
      contentType,
    });

    const publicUrl = `https://storage.googleapis.com/${bucketName}/${path}`;
    res.json({ uploadUrl, publicUrl });
  } catch (error: any) {
    console.error('Error generating upload URL:', error);
    res.status(500).json({ error: 'Failed to generate upload URL' });
  }
});

// POST /api/storage/signed-url — generate a signed download URL
router.post('/signed-url', requireAuth, async (req: Request, res: Response) => {
  try {
    const { bucket, path } = req.body;

    if (!ALLOWED_DOWNLOAD_BUCKETS.includes(bucket)) {
      res.status(400).json({ error: 'Invalid bucket' });
      return;
    }

    if (!path || typeof path !== 'string' || path.includes('..')) {
      res.status(400).json({ error: 'Invalid path' });
      return;
    }

    const signedUrl = await getSignedUrl(bucket, path);
    res.json({ url: signedUrl });
  } catch (error: any) {
    console.error('Error generating signed URL:', error);
    res.status(500).json({ error: 'Failed to generate signed URL' });
  }
});

export default router;
