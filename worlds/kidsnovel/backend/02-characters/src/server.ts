import { bootstrapService } from '@kidsnovel/shared';
import characterRoutes from './routes/characters';

bootstrapService({
  serviceName: '02-characters',
  useStorage: true,
  useFirestore: true,
  routes: (app) => {
    app.use('/api/characters', characterRoutes);
  },
}).catch(console.error);
