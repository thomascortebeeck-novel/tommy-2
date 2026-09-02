// Environment variable configuration
// All API keys are optional at the shared level — each service only uses what it needs

export interface EnvConfig {
  PORT: number;
  DATABASE_URL: string;
  GOOGLE_CLOUD_PROJECT_ID: string;
  GCS_BUCKET_PREFIX: string;
  FAL_KEY: string;
  OPENROUTER_API_KEY: string;
  STRIPE_SECRET_KEY: string;
  STRIPE_WEBHOOK_SECRET: string;
  LINEAR_API_KEY: string;
  LINEAR_TEAM_ID?: string;
  FRONTEND_URL: string;
}

export function loadEnvConfig(): EnvConfig {
  return {
    PORT: parseInt(process.env.PORT || '8080', 10),
    DATABASE_URL: process.env.DATABASE_URL || '',
    GOOGLE_CLOUD_PROJECT_ID: process.env.GOOGLE_CLOUD_PROJECT_ID || '',
    GCS_BUCKET_PREFIX: process.env.GCS_BUCKET_PREFIX || 'kidsnovel',
    FAL_KEY: process.env.FAL_KEY || '',
    OPENROUTER_API_KEY: process.env.OPENROUTER_API_KEY || '',
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY || '',
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET || '',
    LINEAR_API_KEY: process.env.LINEAR_API_KEY || '',
    LINEAR_TEAM_ID: process.env.LINEAR_TEAM_ID,
    FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',
  };
}
