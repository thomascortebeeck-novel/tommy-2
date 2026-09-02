import { bootstrapService } from '@kidsnovel/shared';
import checkoutRoutes from './routes/checkout';
import webhookRoutes from './routes/webhooks';
import purchasesRoutes from './routes/purchases';

bootstrapService({
  serviceName: '05-payments',
  rawBodyPaths: ['/api/webhooks/stripe'],
  routes: (app) => {
    app.use('/api/checkout', checkoutRoutes);
    app.use('/api/webhooks', webhookRoutes);
    app.use('/api/purchases', purchasesRoutes);
  },
}).catch(console.error);
