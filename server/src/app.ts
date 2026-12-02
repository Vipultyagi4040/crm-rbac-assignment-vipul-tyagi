import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { requireAuth } from './middleware/auth';
import { authRouter } from './routes/auth';
import { leadsRouter } from './routes/leads';
import { metaRouter } from './routes/meta';
import { teamsRouter } from './routes/teams';
import { templatesRouter } from './routes/templates';
import { usersRouter } from './routes/users';
import { errorHandler } from './utils/errors';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/api/auth', authRouter);

  // Everything below requires a valid session. The tenant (org) always comes from the
  // session, never from the URL or request body.
  app.use('/api', requireAuth);
  app.use('/api/meta', metaRouter);
  app.use('/api/leads', leadsRouter);
  app.use('/api/templates', templatesRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/teams', teamsRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // In production (`npm run build && npm start`) the API also serves the built React app.
  const clientDist = path.resolve(__dirname, '..', '..', 'client', 'dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
