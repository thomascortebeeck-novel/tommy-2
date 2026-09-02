import { bootstrapService } from '@kidsnovel/shared';
import ticketRoutes from './routes/tickets';

bootstrapService({
  serviceName: '06-support',
  routes: (app) => {
    app.use('/api/tickets', ticketRoutes);
  },
}).catch(console.error);
