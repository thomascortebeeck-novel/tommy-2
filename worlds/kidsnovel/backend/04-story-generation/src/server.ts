import { bootstrapService } from '@kidsnovel/shared';
import storyGenerationRoutes from './routes/stories-generation';
import storyJobsRoutes from './routes/story-jobs';

bootstrapService({
  serviceName: '04-story-generation',
  useStorage: true,
  useFirestore: true,
  routes: (app) => {
    // User-facing routes, behind Firebase ID token auth (via gateway).
    app.use('/api/stories', storyGenerationRoutes);

    // Worker routes, invoked by Cloud Tasks and authenticated via OIDC
    // token verification inside each handler. NOT fronted by the gateway —
    // Cloud Tasks hits the Cloud Run service URL directly.
    app.use('/jobs/story', storyJobsRoutes);
  },
}).catch(console.error);
