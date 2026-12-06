import { createApiApp } from '../server/app.ts';

export const config = {
  api: {
    bodyParser: false,
  },
};

const app = createApiApp();

export default app;
