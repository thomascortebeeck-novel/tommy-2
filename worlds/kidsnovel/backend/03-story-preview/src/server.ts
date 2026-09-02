import { bootstrapService } from '@kidsnovel/shared';
import storyPreviewRoutes from './routes/stories-preview';

bootstrapService({
  serviceName: '03-story-preview',
  useStorage: true,
  useFirestore: true,
  routes: (app) => {
    app.use('/api/stories', storyPreviewRoutes);
  },
}).catch(console.error);
