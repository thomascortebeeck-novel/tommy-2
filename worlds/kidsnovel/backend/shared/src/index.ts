// Shared exports for all KidsNovel services
export { bootstrapService } from './bootstrap';
export type { BootstrapOptions } from './bootstrap';
export { requireAuth, optionalAuth } from './middleware/auth';
export { errorHandler } from './middleware/error-handler';
export { initPool, getPool, query, queryOne, withTransaction } from './services/db';
export { initStorage, uploadFile, getPublicUrl, getSignedUrl, deleteFile, downloadFile } from './services/storage';
export { initFirestore, updateStoryStatus, updateCharacterStatus, deleteStoryStatus, mirrorBrief, mirrorBriefAsset } from './services/realtime';
export { loadEnvConfig } from './config/env';
export type { EnvConfig } from './config/env';
export { generateFluxImage, buildCharacterPrompt, buildPageImagePrompt, buildCoverPrompt, getStylePrompt, STYLE_PROMPTS } from './services/flux';
export { sendEmail, welcomeEmail, purchaseConfirmationEmail, referralRewardReferrerEmail, referralRewardRefereeEmail, storyCompleteEmail, customTemplateEmail, renderTemplate, signUnsubscribe, verifyUnsubscribe, buildUnsubscribeUrl } from './services/email';
export {
  ensureCostTables,
  getCostConfig,
  getCostValue,
  updateCostConfig,
  upsertSnapshot,
  sumSnapshots,
  refreshStripeDay,
  refreshOpenRouterBalance,
  refreshAllSnapshots,
} from './services/cost-tracking';
export type { CostConfigRow, RefreshResult } from './services/cost-tracking';
export { sendSlackAlert, alertError } from './services/slack';
export { buildSheetCaptionPrompt, condenseAppearanceSheet, generateAppearanceSheet } from './services/character-sheet';
export type { AlertSeverity, AlertOptions } from './services/slack';
