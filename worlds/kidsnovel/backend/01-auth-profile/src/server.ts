import { bootstrapService } from '@kidsnovel/shared';
import profileRoutes from './routes/profile';
import tokenRoutes from './routes/tokens';
import referralRoutes from './routes/referral';
import adminRoutes from './routes/admin';
import socialRoutes from './routes/social';
import socialOauthRoutes from './routes/social-oauth';
import socialBriefRoutes from './routes/social-briefs';

bootstrapService({
  serviceName: '01-auth-profile',
  routes: (app) => {
    app.use('/api/profile', profileRoutes);
    app.use('/api/tokens', tokenRoutes);
    app.use('/api/referral', referralRoutes);
    app.use('/api/admin', adminRoutes);
    // Social OAuth routes must mount BEFORE socialRoutes since they share
    // the same base path (/api/admin/social) and we want /connect/* +
    // /connections handled by social-oauth.ts
    app.use('/api/admin/social', socialOauthRoutes);
    app.use('/api/admin/social', socialRoutes);
    app.use('/api/admin/social', socialBriefRoutes);
  },
}).catch(console.error);
