import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { createDashboardApp } from './app';
import { getDb } from './db/database';

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

async function startDevServer() {
  await getDb();
  const app = createDashboardApp();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`[Ghrab Dashboard] Listening on http://${HOST}:${PORT}`);
  });
}

startDevServer().catch((err) => {
  console.error('[Ghrab Dashboard] Startup error:', err);
  process.exit(1);
});
