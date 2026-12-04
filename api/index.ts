import 'dotenv/config';
import { createDashboardApp } from '../server/app';

// Vercel Serverless Function Entry Point (exports Express app directly)
const app = createDashboardApp();
export default app;
