import { Storage } from '@google-cloud/storage';

let storage: Storage;
let bucketPrefix: string;
let firebaseBucket: string;

export function initStorage(projectId: string, prefix: string) {
  storage = new Storage({ projectId });
  bucketPrefix = prefix;
  firebaseBucket = `${projectId}.firebasestorage.app`;
}

function getBucketName(bucket: string): string {
  // Use Firebase Storage bucket for all uploads (publicly accessible via storage rules)
  return firebaseBucket;
}

function getStoragePath(bucket: string, path: string): string {
  // Prefix with the logical bucket name to organize files
  return `${bucket}/${path}`;
}

export async function uploadFile(
  bucket: string,
  path: string,
  data: Buffer | Uint8Array,
  contentType: string
): Promise<string> {
  const bucketName = getBucketName(bucket);
  const storagePath = getStoragePath(bucket, path);
  const file = storage.bucket(bucketName).file(storagePath);

  await file.save(Buffer.from(data), {
    metadata: { contentType },
    resumable: false,
  });

  return getPublicUrl(bucket, path);
}

export function getPublicUrl(bucket: string, path: string): string {
  const storagePath = getStoragePath(bucket, path);
  // Firebase Storage download URL format
  return `https://firebasestorage.googleapis.com/v0/b/${firebaseBucket}/o/${encodeURIComponent(storagePath)}?alt=media`;
}

export async function getSignedUrl(
  bucket: string,
  path: string,
  expiresInSeconds: number = 900
): Promise<string> {
  const bucketName = getBucketName(bucket);
  const storagePath = getStoragePath(bucket, path);
  const file = storage.bucket(bucketName).file(storagePath);

  const [url] = await file.getSignedUrl({
    action: 'read',
    expires: Date.now() + expiresInSeconds * 1000,
  });

  return url;
}

export async function deleteFile(bucket: string, path: string): Promise<void> {
  const bucketName = getBucketName(bucket);
  const storagePath = getStoragePath(bucket, path);
  try {
    await storage.bucket(bucketName).file(storagePath).delete();
  } catch (error: any) {
    if (error.code !== 404) throw error;
  }
}

export async function downloadFile(bucket: string, path: string): Promise<Buffer> {
  const bucketName = getBucketName(bucket);
  const storagePath = getStoragePath(bucket, path);
  const [data] = await storage.bucket(bucketName).file(storagePath).download();
  return data;
}
