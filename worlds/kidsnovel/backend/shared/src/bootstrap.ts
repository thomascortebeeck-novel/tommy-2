import express, { Express, Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import * as admin from 'firebase-admin';
import { loadEnvConfig } from './config/env';
import { initPool } from './services/db';
import { initStorage } from './services/storage';
import { initFirestore } from './services/realtime';
import { errorHandler } from './middleware/error-handler';

export interface BootstrapOptions {
  serviceName: string;
  routes: (app: Express) => void;
  rawBodyPaths?: string[];  // paths that need raw body (e.g., Stripe webhook)
  useDb?: boolean;
  useStorage?: boolean;
  useFirestore?: boolean;
  rateLimit?: { windowMs: number; max: number };
}

export async function bootstrapService(options: BootstrapOptions) {
  const config = loadEnvConfig();

  // Initialize Firebase Admin (idempotent)
  if (!admin.apps.length) {
    admin.initializeApp({ projectId: config.GOOGLE_CLOUD_PROJECT_ID });
  }

  // Initialize services as needed
  if (options.useDb !== false) initPool(config.DATABASE_URL);
  if (options.useStorage) initStorage(config.GOOGLE_CLOUD_PROJECT_ID, config.GCS_BUCKET_PREFIX);
  if (options.useFirestore) initFirestore();

  const app = express();
  app.set('trust proxy', true);
  app.use(helmet());

  // CORS
  const allowedOrigins = config.FRONTEND_URL.split(',').map(o => o.trim());
  app.use(cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    credentials: true,
  }));

  // Rate limiting
  if (options.rateLimit) {
    app.use(rateLimit({
      windowMs: options.rateLimit.windowMs,
      max: options.rateLimit.max,
      standardHeaders: true,
      legacyHeaders: false,
      message: { error: 'Too many requests' },
    }));
  }

  // Raw body for specific paths (before JSON parser)
  for (const path of options.rawBodyPaths || []) {
    app.use(path, express.raw({ type: 'application/json' }));
  }

  // JSON parser
  app.use(express.json({ limit: '5mb' }));
  // URL-encoded parser — needed for Gmail List-Unsubscribe one-click POSTs,
  // which send Content-Type: application/x-www-form-urlencoded.
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));

  // Health check
  app.get('/health', (_req, res) => {
    res.json({ service: options.serviceName, status: 'ok', timestamp: new Date().toISOString() });
  });

  // Mount routes
  options.routes(app);

  // Error handler
  app.use(errorHandler);

  // Start
  app.listen(config.PORT, () => {
    console.log(`[${options.serviceName}] running on port ${config.PORT}`);
  });
}
