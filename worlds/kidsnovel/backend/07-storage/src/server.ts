import { bootstrapService } from '@kidsnovel/shared';
import storageRoutes from './routes/storage';

bootstrapService({
  serviceName: '07-storage',
  useStorage: true,
  routes: (app) => {
    app.use('/api/storage', storageRoutes);
  },
}).catch(console.error);
